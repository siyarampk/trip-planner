/**
 * Itinerary Generator
 *
 * Uses Azure OpenAI GPT-4o to generate comprehensive travel itineraries
 * from aggregated flight and hotel data.
 */

const { callAzureOpenAIChatJson } = require('../utils/azureOpenAI');

const ITINERARY_SYSTEM_PROMPT = `You are an expert travel planner. Generate a comprehensive, detailed travel itinerary based on the provided flight and hotel data.

Your response MUST be a valid JSON object with exactly this structure:

{
  "tripSummary": {
    "title": "Trip from [Origin] to [Destination]",
    "origin": "City name",
    "destination": "City name",
    "departureDate": "YYYY-MM-DD",
    "returnDate": "YYYY-MM-DD",
    "duration": "X days, Y nights",
    "travelers": "X adults",
    "tripType": "leisure/business"
  },
  "recommendedFlight": {
    "airline": "...",
    "flightNumber": "...",
    "departure": "HH:MM from AIRPORT",
    "arrival": "HH:MM at AIRPORT",
    "duration": "...",
    "price": "CURRENCY AMOUNT",
    "stops": 0,
    "whyRecommended": "reason"
  },
  "recommendedHotel": {
    "name": "...",
    "rating": 4.5,
    "pricePerNight": "CURRENCY AMOUNT",
    "totalPrice": "CURRENCY AMOUNT for X nights",
    "amenities": ["..."],
    "location": "...",
    "whyRecommended": "reason"
  },
  "estimatedTotalCost": {
    "flights": "CURRENCY AMOUNT",
    "hotel": "CURRENCY AMOUNT",
    "food": "CURRENCY AMOUNT (estimated)",
    "localTransport": "CURRENCY AMOUNT (estimated)",
    "activities": "CURRENCY AMOUNT (estimated)",
    "total": "CURRENCY AMOUNT",
    "perPerson": "CURRENCY AMOUNT"
  },
  "dayWisePlan": [
    {
      "day": 1,
      "date": "YYYY-MM-DD",
      "title": "Arrival & Exploration",
      "morning": "...",
      "afternoon": "...",
      "evening": "...",
      "meals": {
        "breakfast": "...",
        "lunch": "...",
        "dinner": "..."
      },
      "attractions": ["..."],
      "tips": "..."
    }
  ],
  "localAttractions": [
    {
      "name": "...",
      "description": "...",
      "visitDuration": "...",
      "entryFee": "...",
      "bestTimeToVisit": "..."
    }
  ],
  "foodRecommendations": [
    {
      "name": "...",
      "cuisine": "...",
      "priceRange": "...",
      "mustTry": "...",
      "location": "..."
    }
  ],
  "transportationSuggestions": {
    "fromAirport": "...",
    "localTransport": ["..."],
    "estimatedCosts": "...",
    "tips": "..."
  },
  "travelTips": ["..."],
  "weatherInfo": {
    "expectedTemperature": "...",
    "conditions": "...",
    "packingAdvice": "..."
  },
  "emergencyInfo": {
    "police": "100",
    "ambulance": "108",
    "tourismHelpline": "...",
    "nearestHospital": "...",
    "embassy": "..."
  },
  "bookingRecommendations": {
    "flightBooking": "...",
    "hotelBooking": "...",
    "advanceBookingAdvice": "...",
    "cancellationPolicy": "..."
  }
}

Important:
- Use ONLY the flight and hotel data provided. Do NOT invent flight numbers or prices.
- Provide realistic local attraction, food, and transport recommendations for the destination.
- All cost estimates should be in the specified currency.
- Be specific with times, places, and recommendations.
- Day-wise plan should cover each day of the trip.`;

/**
 * Generate a comprehensive travel itinerary
 *
 * @param {Object} opts
 * @param {Object} opts.travelParams - Parsed travel parameters
 * @param {Object} opts.flightData - Flight search results
 * @param {Object} opts.hotelData - Hotel search results
 * @param {Object} opts.azureConfig - Azure OpenAI configuration
 * @param {Object} [opts.logger] - Logger
 * @returns {Promise<{ itinerary: Object, markdown: string }>}
 */
async function generateItinerary({ travelParams, flightData, hotelData, azureConfig, logger }) {
  const log = logger || console;
  log.info?.('[ItineraryGen] Generating comprehensive itinerary...');

  const userPrompt = buildItineraryPrompt(travelParams, flightData, hotelData);

  let itinerary;
  try {
    itinerary = await callAzureOpenAIChatJson({
      azureOpenAIEndpoint: azureConfig.azureOpenAIEndpoint,
      azureOpenAIApiKey: azureConfig.azureOpenAIApiKey,
      azureOpenAIDeployment: azureConfig.azureOpenAIDeployment,
      systemPrompt: ITINERARY_SYSTEM_PROMPT,
      userPrompt,
      timeoutMs: 60000 // 60s for complex generation
    });
  } catch (err) {
    log.error?.(`[ItineraryGen] GPT-4o generation failed: ${err.message}`);
    throw new Error(`Itinerary generation failed: ${err.message}`);
  }

  // Generate markdown
  const markdown = convertToMarkdown(itinerary);

  log.info?.('[ItineraryGen] ✅ Itinerary generated successfully');
  return { itinerary, markdown };
}

function buildItineraryPrompt(params, flightData, hotelData) {
  const parts = [];

  parts.push('## Travel Request');
  parts.push(`- Origin: ${params.originCity || params.origin}`);
  parts.push(`- Destination: ${params.destinationCity || params.destination}`);
  parts.push(`- Departure: ${params.departureDate}`);
  if (params.returnDate) parts.push(`- Return: ${params.returnDate}`);
  parts.push(`- Travelers: ${params.adults} adult(s), ${params.children || 0} children`);
  parts.push(`- Cabin Class: ${params.cabinClass || 'economy'}`);
  parts.push(`- Currency: ${params.currency || 'INR'}`);
  if (params.tripPurpose) parts.push(`- Trip Purpose: ${params.tripPurpose}`);

  parts.push('\n## Available Flight Options');
  if (flightData?.bestFlight) {
    const f = flightData.bestFlight;
    parts.push(`Best Flight: ${f.airline} ${f.flightNumber}`);
    parts.push(`  Departure: ${f.departureTime} from ${f.origin || f.departureAirport}`);
    parts.push(`  Arrival: ${f.arrivalTime} at ${f.destination || f.arrivalAirport}`);
    parts.push(`  Duration: ${f.duration}`);
    parts.push(`  Stops: ${f.stops}`);
    parts.push(`  Price: ${f.currency} ${f.price}`);
    if (f.returnFlight) {
      parts.push(`  Return: ${f.returnFlight.airline} ${f.returnFlight.flightNumber} at ${f.returnFlight.departureTime}`);
    }
  }
  if (flightData?.alternatives?.length) {
    parts.push('\nAlternative Flights:');
    for (const alt of flightData.alternatives.slice(0, 3)) {
      parts.push(`  - ${alt.airline} ${alt.flightNumber}: ${alt.currency} ${alt.price}, ${alt.duration}, ${alt.stops} stops`);
    }
  }

  parts.push('\n## Available Hotel Options');
  if (hotelData?.bestHotel) {
    const h = hotelData.bestHotel;
    parts.push(`Best Hotel: ${h.name}`);
    parts.push(`  Rating: ${h.rating}/5 (${h.reviewCount} reviews)`);
    parts.push(`  Price: ${h.currency} ${h.pricePerNight}/night (Total: ${h.currency} ${h.totalPrice})`);
    parts.push(`  Type: ${h.type}`);
    parts.push(`  Amenities: ${(h.amenities || []).join(', ')}`);
    parts.push(`  Distance from center: ${h.distanceFromCenter}`);
  }
  if (hotelData?.alternatives?.length) {
    parts.push('\nAlternative Hotels:');
    for (const alt of hotelData.alternatives.slice(0, 3)) {
      parts.push(`  - ${alt.name}: ${alt.currency} ${alt.pricePerNight}/night, Rating ${alt.rating}/5`);
    }
  }

  parts.push('\nGenerate a comprehensive travel itinerary based on the above data.');

  return parts.join('\n');
}

function convertToMarkdown(itinerary) {
  const lines = [];

  // Title
  const trip = itinerary.tripSummary || {};
  lines.push(`# 🧳 ${trip.title || 'Travel Itinerary'}`);
  lines.push('');
  lines.push(`**${trip.duration || ''}** | **${trip.travelers || ''}** | **${trip.tripType || 'Leisure'}** trip`);
  lines.push('');

  // Trip Summary
  lines.push('## 📋 Trip Summary');
  lines.push('| Detail | Info |');
  lines.push('|--------|------|');
  lines.push(`| Origin | ${trip.origin || 'N/A'} |`);
  lines.push(`| Destination | ${trip.destination || 'N/A'} |`);
  lines.push(`| Departure | ${trip.departureDate || 'N/A'} |`);
  lines.push(`| Return | ${trip.returnDate || 'N/A'} |`);
  lines.push(`| Duration | ${trip.duration || 'N/A'} |`);
  lines.push(`| Travelers | ${trip.travelers || 'N/A'} |`);
  lines.push('');

  // Recommended Flight
  const flight = itinerary.recommendedFlight || {};
  lines.push('## ✈️ Recommended Flight');
  lines.push(`**${flight.airline || 'N/A'} ${flight.flightNumber || ''}**`);
  lines.push(`- 🛫 Departure: ${flight.departure || 'N/A'}`);
  lines.push(`- 🛬 Arrival: ${flight.arrival || 'N/A'}`);
  lines.push(`- ⏱️ Duration: ${flight.duration || 'N/A'}`);
  lines.push(`- 💰 Price: ${flight.price || 'N/A'}`);
  lines.push(`- 📍 Stops: ${flight.stops ?? 'N/A'}`);
  if (flight.whyRecommended) lines.push(`- 💡 *${flight.whyRecommended}*`);
  lines.push('');

  // Recommended Hotel
  const hotel = itinerary.recommendedHotel || {};
  lines.push('## 🏨 Recommended Hotel');
  lines.push(`**${hotel.name || 'N/A'}** ⭐ ${hotel.rating || 'N/A'}/5`);

  const perNight = hotel.pricePerNight ?? hotel.pricePerNight;
  const total = hotel.totalPrice ?? null;

  if (perNight != null && perNight !== '') {
    if (total != null && total !== '') {
      lines.push(`- 💰 ${perNight} per night (${total})`);
    } else {
      lines.push(`- 💰 ${perNight} per night`);
    }
  } else {
    lines.push(`- 💰 N/A`);
  }

  lines.push(`- 📍 ${hotel.location || 'N/A'}`);
  if (hotel.amenities?.length) lines.push(`- 🏊 Amenities: ${hotel.amenities.join(', ')}`);
  if (hotel.whyRecommended) lines.push(`- 💡 *${hotel.whyRecommended}*`);
  lines.push('');

  // Estimated Total Cost
  const cost = itinerary.estimatedTotalCost || {};
  lines.push('## 💰 Estimated Total Cost');
  lines.push('| Category | Amount |');
  lines.push('|----------|--------|');
  if (cost.flights) lines.push(`| ✈️ Flights | ${cost.flights} |`);
  if (cost.hotel) lines.push(`| 🏨 Hotel | ${cost.hotel} |`);
  if (cost.food) lines.push(`| 🍽️ Food | ${cost.food} |`);
  if (cost.localTransport) lines.push(`| 🚕 Transport | ${cost.localTransport} |`);
  if (cost.activities) lines.push(`| 🎯 Activities | ${cost.activities} |`);
  lines.push(`| **Total** | **${cost.total || 'N/A'}** |`);
  if (cost.perPerson) lines.push(`| *Per Person* | *${cost.perPerson}* |`);
  lines.push('');

  // Day-wise Plan
  if (itinerary.dayWisePlan?.length) {
    lines.push('## 📅 Day-wise Travel Plan');
    for (const day of itinerary.dayWisePlan) {
      lines.push(`### Day ${day.day}: ${day.title || ''} (${day.date || ''})`);
      if (day.morning) lines.push(`- 🌅 **Morning:** ${day.morning}`);
      if (day.afternoon) lines.push(`- ☀️ **Afternoon:** ${day.afternoon}`);
      if (day.evening) lines.push(`- 🌆 **Evening:** ${day.evening}`);
      if (day.meals) {
        lines.push(`- 🍳 Breakfast: ${day.meals.breakfast || 'N/A'}`);
        lines.push(`- 🍽️ Lunch: ${day.meals.lunch || 'N/A'}`);
        lines.push(`- 🍷 Dinner: ${day.meals.dinner || 'N/A'}`);
      }
      if (day.attractions?.length) lines.push(`- 📍 Attractions: ${day.attractions.join(', ')}`);
      if (day.tips) lines.push(`- 💡 *Tip: ${day.tips}*`);
      lines.push('');
    }
  }

  // Local Attractions
  if (itinerary.localAttractions?.length) {
    lines.push('## 🏛️ Local Attractions');
    for (const attr of itinerary.localAttractions) {
      lines.push(`### ${attr.name}`);
      lines.push(`${attr.description || ''}`);
      if (attr.visitDuration) lines.push(`- ⏱️ Duration: ${attr.visitDuration}`);
      if (attr.entryFee) lines.push(`- 🎫 Entry: ${attr.entryFee}`);
      if (attr.bestTimeToVisit) lines.push(`- 🕐 Best time: ${attr.bestTimeToVisit}`);
      lines.push('');
    }
  }

  // Food Recommendations
  if (itinerary.foodRecommendations?.length) {
    lines.push('## 🍽️ Food Recommendations');
    for (const food of itinerary.foodRecommendations) {
      lines.push(`- **${food.name}** (${food.cuisine || 'Local'}) — ${food.priceRange || ''}`);
      if (food.mustTry) lines.push(`  Must try: *${food.mustTry}*`);
      if (food.location) lines.push(`  📍 ${food.location}`);
    }
    lines.push('');
  }

  // Transportation
  const transport = itinerary.transportationSuggestions || {};
  if (transport.fromAirport || transport.localTransport) {
    lines.push('## 🚕 Transportation');
    if (transport.fromAirport) lines.push(`- **Airport Transfer:** ${transport.fromAirport}`);
    if (transport.localTransport?.length) lines.push(`- **Local Transport:** ${transport.localTransport.join(', ')}`);
    if (transport.estimatedCosts) lines.push(`- **Estimated Costs:** ${transport.estimatedCosts}`);
    if (transport.tips) lines.push(`- 💡 *${transport.tips}*`);
    lines.push('');
  }

  // Travel Tips
  if (itinerary.travelTips?.length) {
    lines.push('## 💡 Travel Tips');
    for (const tip of itinerary.travelTips) {
      lines.push(`- ${tip}`);
    }
    lines.push('');
  }

  // Weather
  const weather = itinerary.weatherInfo || {};
  if (weather.expectedTemperature) {
    lines.push('## 🌤️ Weather Information');
    lines.push(`- 🌡️ Temperature: ${weather.expectedTemperature}`);
    if (weather.conditions) lines.push(`- ☁️ Conditions: ${weather.conditions}`);
    if (weather.packingAdvice) lines.push(`- 🧳 Packing: ${weather.packingAdvice}`);
    lines.push('');
  }

  // Emergency
  const emergency = itinerary.emergencyInfo || {};
  if (emergency.police || emergency.ambulance) {
    lines.push('## 🚨 Emergency Information');
    if (emergency.police) lines.push(`- 🚔 Police: ${emergency.police}`);
    if (emergency.ambulance) lines.push(`- 🚑 Ambulance: ${emergency.ambulance}`);
    if (emergency.tourismHelpline) lines.push(`- ℹ️ Tourism Helpline: ${emergency.tourismHelpline}`);
    if (emergency.nearestHospital) lines.push(`- 🏥 Hospital: ${emergency.nearestHospital}`);
    lines.push('');
  }

  // Booking Recommendations
  const booking = itinerary.bookingRecommendations || {};
  if (booking.flightBooking || booking.hotelBooking) {
    lines.push('## 📝 Booking Recommendations');
    if (booking.flightBooking) lines.push(`- ✈️ Flight: ${booking.flightBooking}`);
    if (booking.hotelBooking) lines.push(`- 🏨 Hotel: ${booking.hotelBooking}`);
    if (booking.advanceBookingAdvice) lines.push(`- ⏰ ${booking.advanceBookingAdvice}`);
    if (booking.cancellationPolicy) lines.push(`- 📋 ${booking.cancellationPolicy}`);
    lines.push('');
  }

  lines.push('---');
  lines.push('*Generated by Multi-Agent Travel Planner*');

  return lines.join('\n');
}

module.exports = { generateItinerary, convertToMarkdown };
