const path = require('path');
const config = require('../config/config');
const { TTLCache } = require('../utils/cache');
const { MCPClient } = require('../mcp/mcp-client');

class FlightSearchAgent {
  constructor(apiKey, logger) {
    this.apiKey = apiKey || process.env.SERPAPI_KEY;
    this.log = logger || console;

    // 30 minutes TTL cache for identical searches
    this.cache = new TTLCache({
      ttlMs: 30 * 60 * 1000,
      maxEntries: config?.CACHING?.MAX_ENTRIES || 500
    });

    // Connect to the real Flight MCP server over stdio.
    this.mcpClient = new MCPClient({
      serverScript: path.join(__dirname, '..', 'mcp', 'flight-mcp-server.js'),
      serverName: 'flight-mcp',
      env: { SERPAPI_KEY: this.apiKey || '' },
      logger: this.log
    });
  }

  /** Parse a duration ("2h 10m" or minutes) into minutes. */
  _parseDuration(val) {
    if (typeof val === 'number') return val;
    if (typeof val === 'string') {
      const m = val.match(/(\d+)h\s*(\d+)m/) || val.match(/(\d+)h/);
      if (m) return parseInt(m[1], 10) * 60 + (m[2] ? parseInt(m[2], 10) : 0);
    }
    return 0;
  }

  /**
   * Helper to verify if a departure time is in the preferred window (6 AM to 10 PM)
   * @param {string} timeStr - time in "HH:MM" format
   */
  isDepartureTimePreferred(timeStr) {
    if (!timeStr || typeof timeStr !== 'string') return false;
    const parts = timeStr.split(':');
    const hour = parseInt(parts[0], 10);
    const minute = parseInt(parts[1], 10);
    if (isNaN(hour) || isNaN(minute)) return false;

    // Between 6:00 AM (inclusive) and 10:00 PM (inclusive)
    // 6 AM is 6:00, 10 PM is 22:00
    if (hour > 6 || (hour === 6 && minute >= 0)) {
      if (hour < 22 || (hour === 22 && minute === 0)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Validate user flight search request
   */
  validateRequest(request) {
    if (!request || typeof request !== 'object') {
      return {
        valid: false,
        status: 'INVALID_INPUT',
        message: 'Invalid request. Request must be a JSON object.'
      };
    }

    const tripType = request.tripType || 'round_trip';
    const missing = [];
    if (!request.origin) missing.push('origin');
    if (!request.destination) missing.push('destination');
    if (!request.departureDate) missing.push('departureDate');

    if (tripType === 'round_trip' && !request.returnDate) {
      missing.push('returnDate');
    }

    if (missing.length > 0) {
      return {
        valid: false,
        status: 'MISSING_REQUIRED_FIELDS',
        message: `Missing required fields: ${missing.join(', ')}. Please provide all required fields.`
      };
    }

    // Check airport codes (3 letters case-insensitive)
    const iataRegex = /^[A-Za-z]{3}$/;
    if (!iataRegex.test(request.origin)) {
      return {
        valid: false,
        status: 'INVALID_INPUT',
        message: `Origin airport code '${request.origin}' is invalid. It must be a 3-letter IATA code.`
      };
    }
    if (!iataRegex.test(request.destination)) {
      return {
        valid: false,
        status: 'INVALID_INPUT',
        message: `Destination airport code '${request.destination}' is invalid. It must be a 3-letter IATA code.`
      };
    }
    if (request.origin.toUpperCase() === request.destination.toUpperCase()) {
      return {
        valid: false,
        status: 'INVALID_INPUT',
        message: 'Origin and destination airports cannot be identical.'
      };
    }

    // Validate dates
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
    if (!dateRegex.test(request.departureDate)) {
      return {
        valid: false,
        status: 'INVALID_INPUT',
        message: `Departure date '${request.departureDate}' is invalid. Format must be YYYY-MM-DD.`
      };
    }
    const departureDateObj = new Date(request.departureDate);
    if (isNaN(departureDateObj.getTime())) {
      return {
        valid: false,
        status: 'INVALID_INPUT',
        message: `Departure date '${request.departureDate}' is not a valid date.`
      };
    }

    // Departure date must be today or in the future
    // Baseline today is set to 2026-06-14 from current local time metadata
    const today = new Date('2026-06-14');
    const departureTime = departureDateObj.getTime();
    const todayTime = today.getTime();
    if (departureTime < todayTime) {
      return {
        valid: false,
        status: 'INVALID_INPUT',
        message: `Departure date '${request.departureDate}' must be in the future (today is 2026-06-14).`
      };
    }

    if (tripType === 'round_trip' && request.returnDate) {
      if (!dateRegex.test(request.returnDate)) {
        return {
          valid: false,
          status: 'INVALID_INPUT',
          message: `Return date '${request.returnDate}' is invalid. Format must be YYYY-MM-DD.`
        };
      }
      const returnDateObj = new Date(request.returnDate);
      if (isNaN(returnDateObj.getTime())) {
        return {
          valid: false,
          status: 'INVALID_INPUT',
          message: `Return date '${request.returnDate}' is not a valid date.`
        };
      }
      if (returnDateObj.getTime() < departureTime) {
        return {
          valid: false,
          status: 'INVALID_INPUT',
          message: `Return date '${request.returnDate}' must be on or after departure date '${request.departureDate}'.`
        };
      }
    }

    return { valid: true };
  }

  /**
   * Build SerpAPI Google Flights query parameters
   */
  buildSerpApiQuery(request) {
    const origin = request.origin.toUpperCase();
    const destination = request.destination.toUpperCase();
    const departureDate = request.departureDate;
    const returnDate = request.returnDate;
    const tripType = request.tripType || 'round_trip';
    const cabinClass = request.cabinClass || 'economy';
    const currency = request.currency || 'USD';

    const cabinClassMapping = {
      economy: '1',
      premium_economy: '2',
      business: '3',
      first: '4'
    };

    const query = {
      engine: 'google_flights',
      api_key: this.apiKey,
      hl: 'en',
      departure_id: origin,
      arrival_id: destination,
      outbound_date: departureDate,
      travel_class: cabinClassMapping[cabinClass] || '1',
      currency: currency.toUpperCase(),
      type: tripType === 'one_way' ? '2' : '1'
    };

    if (tripType === 'round_trip' && returnDate) {
      query.return_date = returnDate;
    }

    // Pass direct flights preference if set
    if (request.preferences?.directFlightsOnly) {
      query.stops = '0';
    } else if (request.preferences?.maxStops !== undefined) {
      query.stops = String(request.preferences.maxStops);
    }

    const adults = request.adults || 1;
    if (adults !== 1) {
      query.adults = String(adults);
    }

    return query;
  }

  /**
   * Parse flight data from SerpAPI response
   */
  parseFlights(serpApiResponse, request) {
    const flights = [];
    const requestedCurrency = (request.currency || 'USD').toUpperCase();

    const formatTime = (timeStr) => {
      if (!timeStr || typeof timeStr !== 'string') return '';
      const match = timeStr.match(/(?:T|\s)(\d{2}):(\d{2})/);
      if (match) {
        return `${match[1]}:${match[2]}`;
      }
      return '';
    };

    const formatDuration = (mins) => {
      if (typeof mins === 'number') {
        const h = Math.floor(mins / 60);
        const m = mins % 60;
        return `${h}h ${m}m`;
      }
      if (typeof mins === 'string') {
        return mins;
      }
      return '';
    };

    const parseDurationToMinutes = (durationVal) => {
      if (typeof durationVal === 'number') return durationVal;
      if (typeof durationVal === 'string') {
        const match = durationVal.match(/(\d+)h\s*(\d+)m/) || durationVal.match(/(\d+)h/) || durationVal.match(/(\d+)m/);
        if (match) {
          const h = durationVal.includes('h') ? parseInt(match[1], 10) : 0;
          const m = durationVal.includes('m') ? (durationVal.includes('h') ? parseInt(match[2] || '0', 10) : parseInt(match[1], 10)) : 0;
          return h * 60 + m;
        }
      }
      return 0;
    };

    const collectFromContainer = (container) => {
      if (!Array.isArray(container)) return;
      for (const option of container) {
        if (!option || !Array.isArray(option.flights) || option.flights.length === 0) continue;

        const outboundSegment = option.flights[0];
        if (!outboundSegment) continue;

        const priceAmount = option.price;
        const currency = (option.currency || requestedCurrency).toUpperCase();

        if (priceAmount === undefined || priceAmount === null) continue;

        const airline = outboundSegment.airline || 'Unknown';
        const flightNumber = outboundSegment.flight_number || 'N/A';
        const origin = outboundSegment.departure_airport?.id || request.origin.toUpperCase();
        const destination = outboundSegment.arrival_airport?.id || request.destination.toUpperCase();
        const departureTimeRaw = outboundSegment.departure_airport?.time;
        const arrivalTimeRaw = outboundSegment.arrival_airport?.time;
        const durationRaw = outboundSegment.duration;
        const stops = outboundSegment.stops ?? 0;

        const departureTime = formatTime(departureTimeRaw);
        const arrivalTime = formatTime(arrivalTimeRaw);
        const durationMinutes = parseDurationToMinutes(durationRaw);
        const duration = formatDuration(durationMinutes || durationRaw);

        const flightObj = {
          airline,
          flightNumber: flightNumber.replace(/\s+/g, ''),
          origin,
          destination,
          departureTime,
          arrivalTime,
          duration,
          stops,
          price: String(priceAmount),
          currency,
          bookingProvider: 'Google Flights',
          // Internal fields used for sorting
          _priceAmount: Number(priceAmount),
          _durationMinutes: durationMinutes
        };

        // If round trip, parse return flight info
        const tripType = request.tripType || 'round_trip';
        if (tripType === 'round_trip' && option.flights.length > 1) {
          const returnSegment = option.flights[1];
          const returnAirline = returnSegment.airline || 'Unknown';
          const returnFlightNumber = returnSegment.flight_number || 'N/A';
          const returnOrigin = returnSegment.departure_airport?.id || request.destination.toUpperCase();
          const returnDestination = returnSegment.arrival_airport?.id || request.origin.toUpperCase();
          const returnDepartureTimeRaw = returnSegment.departure_airport?.time;
          const returnArrivalTimeRaw = returnSegment.arrival_airport?.time;
          const returnDurationRaw = returnSegment.duration;
          const returnStops = returnSegment.stops ?? 0;

          const returnDurationMinutes = parseDurationToMinutes(returnDurationRaw);

          flightObj.returnFlight = {
            airline: returnAirline,
            flightNumber: returnFlightNumber.replace(/\s+/g, ''),
            origin: returnOrigin,
            destination: returnDestination,
            departureTime: formatTime(returnDepartureTimeRaw),
            arrivalTime: formatTime(returnArrivalTimeRaw),
            duration: formatDuration(returnDurationMinutes || returnDurationRaw),
            stops: returnStops,
            _durationMinutes: returnDurationMinutes
          };
        }

        flights.push(flightObj);
      }
    };

    collectFromContainer(serpApiResponse?.best_flights);
    collectFromContainer(serpApiResponse?.other_flights);

    return flights;
  }

  /**
   * Sort flights according to the priority rules
   */
  sortFlights(flights) {
    return flights.sort((a, b) => {
      // Priority 1: Lowest total price
      const priceA = a._priceAmount;
      const priceB = b._priceAmount;
      if (priceA !== priceB) {
        return priceA - priceB;
      }

      // Priority 2: Fewest stops
      const stopsA = a.stops + (a.returnFlight ? a.returnFlight.stops : 0);
      const stopsB = b.stops + (b.returnFlight ? b.returnFlight.stops : 0);
      if (stopsA !== stopsB) {
        return stopsA - stopsB;
      }

      // Priority 3: Shortest duration
      const durationA = a._durationMinutes + (a.returnFlight ? a.returnFlight._durationMinutes : 0);
      const durationB = b._durationMinutes + (b.returnFlight ? b.returnFlight._durationMinutes : 0);
      if (durationA !== durationB) {
        return durationA - durationB;
      }

      // Priority 4: Preferred departure time between 6 AM and 10 PM
      const isPreferredA = this.isDepartureTimePreferred(a.departureTime);
      const isPreferredB = this.isDepartureTimePreferred(b.departureTime);
      if (isPreferredA !== isPreferredB) {
        return isPreferredA ? -1 : 1;
      }

      return 0;
    });
  }

  /**
   * Format flight object to external representation
   */
  formatResponseFlight(flight) {
    const response = {
      airline: flight.airline,
      flightNumber: flight.flightNumber,
      origin: flight.origin,
      destination: flight.destination,
      departureTime: flight.departureTime,
      arrivalTime: flight.arrivalTime,
      duration: flight.duration,
      stops: flight.stops,
      price: flight.price,
      currency: flight.currency,
      bookingProvider: flight.bookingProvider
    };

    if (flight.returnFlight) {
      response.returnFlight = {
        airline: flight.returnFlight.airline,
        flightNumber: flight.returnFlight.flightNumber,
        origin: flight.returnFlight.origin,
        destination: flight.returnFlight.destination,
        departureTime: flight.returnFlight.departureTime,
        arrivalTime: flight.returnFlight.arrivalTime,
        duration: flight.returnFlight.duration,
        stops: flight.returnFlight.stops
      };
    }

    return response;
  }

  /**
   * Generate explanation for why the flight was selected
   */
  generateReason(bestFlight) {
    const isPreferred = this.isDepartureTimePreferred(bestFlight.departureTime);
    const timeText = isPreferred 
      ? `departs at ${bestFlight.departureTime} (which is within the preferred 6 AM to 10 PM window)`
      : `departs at ${bestFlight.departureTime}`;
    
    const priceText = `${bestFlight.price} ${bestFlight.currency}`;
    const stopsText = bestFlight.stops === 0 ? 'non-stop' : `${bestFlight.stops} stop(s)`;
    const durationText = bestFlight.duration;

    let reason = `This flight was chosen because it has the lowest total price of ${priceText}, has the fewest stops (${stopsText}), has the shortest duration (${durationText}), and ${timeText}.`;

    if (bestFlight.returnFlight) {
      const returnStopsText = bestFlight.returnFlight.stops === 0 ? 'non-stop' : `${bestFlight.returnFlight.stops} stop(s)`;
      reason = `This round-trip flight was chosen because it offers the lowest combined price of ${priceText}. The outbound flight is ${stopsText} with a duration of ${durationText} and ${timeText}. The return flight is ${returnStopsText} with a duration of ${bestFlight.returnFlight.duration} departing at ${bestFlight.returnFlight.departureTime}.`;
    }

    return reason;
  }

  /**
   * Remove duplicate flight IDs (deduplicate identical flights)
   */
  removeDuplicates(flights) {
    const seen = new Set();
    return flights.filter((flight) => {
      const key = `${flight.airline}-${flight.flightNumber}-${flight.departureTime}-${flight.origin}-${flight.destination}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  /**
   * Main search method
   */
  _buildCacheKey(request) {
    const relevant = {
      origin: request?.origin?.toUpperCase(),
      destination: request?.destination?.toUpperCase(),
      departureDate: request?.departureDate,
      returnDate: request?.returnDate || null,
      tripType: request?.tripType || 'round_trip',
      currency: request?.currency?.toUpperCase() || 'USD',
      adults: request?.adults || 1
    };
    return JSON.stringify(relevant);
  }

  async search(request, meta = {}) {
    try {
      this.log.info?.(`[FlightAgent] Searching flights from ${request?.origin} to ${request?.destination}`);

      // Validate request
      const validation = this.validateRequest(request);
      if (!validation.valid) {
        return {
          status: validation.status,
          message: validation.message
        };
      }

      // Check Cache (30 minutes) for identical searches
      const cacheKey = this._buildCacheKey(request);
      const cached = this.cache.get(cacheKey);
      if (cached) return cached;

      // Call MCP Flight Server
      const mcpResult = await this.mcpClient.callTool('search_flights', {
        origin: request.origin,
        destination: request.destination,
        departureDate: request.departureDate,
        returnDate: request.returnDate,
        tripType: request.tripType || 'round_trip',
        adults: request.adults || 1,
        cabinClass: request.cabinClass || 'economy',
        currency: request.currency || 'USD'
      });

      if (!mcpResult.success) {
        return {
          status: 'ERROR',
          message: mcpResult.error || 'Flight search failed'
        };
      }

      const mcpData = mcpResult.result;
      if (!mcpData || !mcpData.flights || mcpData.flights.length === 0) {
        const noFlightsResult = {
          status: 'NO_FLIGHTS_FOUND',
          message: 'No flights available for the requested route.'
        };
        this.cache.set(cacheKey, noFlightsResult);
        return noFlightsResult;
      }

      // Map MCP flight objects to expected agent format
      let flights = mcpData.flights.map(f => {
        const mapped = {
          airline: f.airline,
          flightNumber: f.flightNumber,
          origin: f.departureAirport,
          destination: f.arrivalAirport,
          departureTime: f.departureTime,
          arrivalTime: f.arrivalTime,
          duration: f.duration,
          stops: f.stops,
          price: String(f.price),
          currency: f.currency,
          bookingProvider: f.bookingProvider,
          _priceAmount: Number(f.price),
          _durationMinutes: f.durationMinutes || 0
        };

        if (f.returnFlight) {
          mapped.returnFlight = {
            airline: f.returnFlight.airline,
            flightNumber: f.returnFlight.flightNumber,
            origin: f.returnFlight.departureAirport,
            destination: f.returnFlight.arrivalAirport,
            departureTime: f.returnFlight.departureTime,
            arrivalTime: f.returnFlight.arrivalTime,
            duration: f.returnFlight.duration,
            stops: f.returnFlight.stops,
            _durationMinutes: typeof f.returnFlight.duration === 'number'
              ? f.returnFlight.duration
              : this._parseDuration(f.returnFlight.duration)
          };
        }

        return mapped;
      });

      // Remove duplicates
      flights = this.removeDuplicates(flights);

      // Sort flights deterministically based on priority rules
      flights = this.sortFlights(flights);

      if (flights.length === 0) {
        const noFlightsResult = {
          status: 'NO_FLIGHTS_FOUND',
          message: 'No flights available for the requested route.'
        };
        this.cache.set(cacheKey, noFlightsResult);
        return noFlightsResult;
      }

      // Select the best flight
      const best = flights[0];
      const bestFlight = this.formatResponseFlight(best);

      // Select alternatives (all remaining flights up to 5 options for display)
      const alternatives = flights.slice(1, 6).map(f => this.formatResponseFlight(f));

      const finalResponse = {
        tripType: request.tripType || 'round_trip',
        bestFlight,
        reason: this.generateReason(bestFlight),
        alternatives
      };

      this.cache.set(cacheKey, finalResponse);
      return finalResponse;

    } catch (error) {
      this.log.error?.(`[FlightAgent] Search error: ${error.message}`);
      return {
        status: 'ERROR',
        message: error?.message || 'An unhandled error occurred during search.'
      };
    }
  }
}

module.exports = FlightSearchAgent;
