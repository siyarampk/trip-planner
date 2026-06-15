/**
 * Repository for Trip CRUD operations using SQLite with in-memory fallback.
 */

const { query, run, get } = require('../connection');

// In-memory fallback stores
const memoryTrips = new Map();
const memoryFlights = new Map();
const memoryHotels = new Map();
const memoryItineraries = new Map();

let useMemory = false;

function setUseMemory(val) {
  useMemory = val;
}

async function createTrip({ tripId, userId, origin, destination, departureDate, returnDate, passengers, status }) {
  const trip = {
    id: tripId,
    user_id: userId || null,
    origin,
    destination,
    departure_date: departureDate,
    return_date: returnDate || null,
    passengers: passengers || 1,
    status: status || 'pending',
    created_at: new Date().toISOString()
  };

  memoryTrips.set(tripId, trip);

  if (!useMemory) {
    try {
      const sql = `
        INSERT OR REPLACE INTO trips (id, user_id, origin, destination, departure_date, return_date, passengers, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `;
      await run(sql, [
        tripId, 
        userId || null, 
        origin, 
        destination, 
        departureDate, 
        returnDate || null, 
        passengers || 1, 
        status || 'pending'
      ]);
    } catch (err) {
      console.warn('[TripRepo] SQLite save error, falling back to memory:', err.message);
      useMemory = true;
    }
  }
  return trip;
}

async function updateTripStatus(tripId, status) {
  const trip = memoryTrips.get(tripId);
  if (trip) {
    trip.status = status;
  }

  if (!useMemory) {
    try {
      const sql = 'UPDATE trips SET status = ? WHERE id = ?';
      await run(sql, [status, tripId]);
    } catch (err) {
      console.warn('[TripRepo] SQLite update error, falling back to memory:', err.message);
      useMemory = true;
    }
  }
  return trip || { id: tripId, status };
}

async function saveFlightResults(tripId, flightResults) {
  if (!flightResults || !flightResults.bestFlight) return;

  memoryFlights.set(tripId, flightResults);

  if (!useMemory) {
    try {
      const best = flightResults.bestFlight;
      // First clean old flights for this trip
      await run('DELETE FROM flights WHERE trip_id = ?', [tripId]);
      
      const sql = `
        INSERT INTO flights (trip_id, airline, flight_number, price, currency, departure_time, arrival_time, duration, stops, raw_data)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `;
      await run(sql, [
        tripId,
        best.airline,
        best.flightNumber,
        parseFloat(best.price),
        best.currency,
        best.departureTime,
        best.arrivalTime,
        best.duration,
        best.stops || 0,
        JSON.stringify(flightResults)
      ]);
    } catch (err) {
      console.warn('[TripRepo] SQLite save flights error:', err.message);
    }
  }
}

async function saveHotelResults(tripId, hotelResults) {
  if (!hotelResults || !hotelResults.bestHotel) return;

  memoryHotels.set(tripId, hotelResults);

  if (!useMemory) {
    try {
      const best = hotelResults.bestHotel;
      // Clean old hotels for this trip
      await run('DELETE FROM hotels WHERE trip_id = ?', [tripId]);

      const sql = `
        INSERT INTO hotels (trip_id, name, rating, price_per_night, currency, address, amenities, raw_data)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `;
      await run(sql, [
        tripId,
        best.name,
        best.rating ? parseFloat(best.rating) : null,
        parseFloat(best.pricePerNight),
        best.currency,
        best.address || null,
        JSON.stringify(best.amenities || []),
        JSON.stringify(hotelResults)
      ]);
    } catch (err) {
      console.warn('[TripRepo] SQLite save hotels error:', err.message);
    }
  }
}

async function saveItinerary(tripId, contentJson, contentMarkdown) {
  const itinerary = {
    trip_id: tripId,
    content_json: contentJson,
    content_markdown: contentMarkdown,
    generated_at: new Date().toISOString()
  };

  memoryItineraries.set(tripId, itinerary);

  if (!useMemory) {
    try {
      await run('DELETE FROM itineraries WHERE trip_id = ?', [tripId]);

      const sql = `
        INSERT INTO itineraries (trip_id, content_json, content_markdown)
        VALUES (?, ?, ?)
      `;
      await run(sql, [tripId, JSON.stringify(contentJson), contentMarkdown]);
    } catch (err) {
      console.warn('[TripRepo] SQLite save itinerary error:', err.message);
    }
  }
  return itinerary;
}

async function getTrip(tripId) {
  // Attempt SQLite read first
  if (!useMemory) {
    try {
      const trip = await get('SELECT * FROM trips WHERE id = ?', [tripId]);
      if (!trip) return null;

      const flight = await get('SELECT * FROM flights WHERE trip_id = ?', [tripId]);
      const hotel = await get('SELECT * FROM hotels WHERE trip_id = ?', [tripId]);
      const itin = await get('SELECT * FROM itineraries WHERE trip_id = ?', [tripId]);

      return {
        tripId: trip.id,
        id: trip.id,
        user_id: trip.user_id,
        origin: trip.origin,
        destination: trip.destination,
        departure_date: trip.departure_date,
        return_date: trip.return_date,
        passengers: trip.passengers,
        status: trip.status,
        created_at: trip.created_at,
        flightData: flight ? JSON.parse(flight.raw_data) : null,
        hotelData: hotel ? JSON.parse(hotel.raw_data) : null,
        itinerary: itin ? JSON.parse(itin.content_json) : null,
        itineraryMarkdown: itin ? itin.content_markdown : null
      };
    } catch (err) {
      console.warn('[TripRepo] SQLite read error, using memory stores:', err.message);
      useMemory = true;
    }
  }

  const trip = memoryTrips.get(tripId);
  if (!trip) return null;

  const flight = memoryFlights.get(tripId);
  const hotel = memoryHotels.get(tripId);
  const itinerary = memoryItineraries.get(tripId);

  return {
    tripId: trip.id,
    id: trip.id,
    user_id: trip.user_id,
    origin: trip.origin,
    destination: trip.destination,
    departure_date: trip.departure_date,
    return_date: trip.return_date,
    passengers: trip.passengers,
    status: trip.status,
    created_at: trip.created_at,
    flightData: flight || null,
    hotelData: hotel || null,
    itinerary: itinerary ? itinerary.content_json : null,
    itineraryMarkdown: itinerary ? itinerary.content_markdown : null
  };
}

async function listTrips(limit = 20) {
  if (!useMemory) {
    try {
      const res = await query('SELECT * FROM trips ORDER BY created_at DESC LIMIT ?', [limit]);
      return res.rows.map(trip => ({
        ...trip,
        tripId: trip.id
      }));
    } catch (err) {
      console.warn('[TripRepo] SQLite list error, using memory stores:', err.message);
      useMemory = true;
    }
  }

  return Array.from(memoryTrips.values())
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, limit)
    .map(trip => ({
      ...trip,
      tripId: trip.id
    }));
}

module.exports = {
  createTrip,
  updateTripStatus,
  saveFlightResults,
  saveHotelResults,
  saveItinerary,
  getTrip,
  listTrips,
  setUseMemory
};
