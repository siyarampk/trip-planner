/**
 * Travel Request Parser (Enhanced NLP Parser)
 *
 * Uses Azure OpenAI GPT-4o to parse free-text travel requests into
 * structured parameters for both flight and hotel searches.
 *
 * Extends the original flight-only parser to handle full trip planning.
 */

const { callAzureOpenAIChatJson } = require('../utils/azureOpenAI');

function getTodayDateString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Airport code mappings for common Indian cities
const CITY_TO_AIRPORT = {
  'delhi': 'DEL', 'new delhi': 'DEL',
  'mumbai': 'BOM', 'bombay': 'BOM',
  'bangalore': 'BLR', 'bengaluru': 'BLR',
  'kolkata': 'CCU', 'calcutta': 'CCU',
  'hyderabad': 'HYD',
  'chennai': 'MAA', 'madras': 'MAA',
  'pune': 'PNQ',
  'ahmedabad': 'AMD',
  'jaipur': 'JAI',
  'goa': 'GOI',
  'kochi': 'COK', 'cochin': 'COK',
  'lucknow': 'LKO',
  'chandigarh': 'IXC',
  'varanasi': 'VNS',
  'amritsar': 'ATQ',
  'london': 'LHR',
  'new york': 'JFK',
  'dubai': 'DXB',
  'singapore': 'SIN',
  'bangkok': 'BKK',
  'tokyo': 'NRT',
  'paris': 'CDG',
  'hong kong': 'HKG',
  'san francisco': 'SFO',
  'los angeles': 'LAX'
};

const AIRPORT_TO_CITY = {};
for (const [city, code] of Object.entries(CITY_TO_AIRPORT)) {
  AIRPORT_TO_CITY[code] = city.charAt(0).toUpperCase() + city.slice(1);
}

const SYSTEM_PROMPT = `You are a travel planning assistant. Your job is to extract complete travel parameters from the user's message and return them as a JSON object.

Today's date is: {{TODAY_DATE}}

Rules:
1. Convert city names to 3-letter IATA airport codes (e.g., "Delhi" → "DEL", "Jaipur" → "JAI", "Mumbai" → "BOM", "London" → "LHR")
2. If the user mentions a return date or says "return"/"round trip", set tripType to "round_trip", otherwise "one_way"
3. Parse dates in any format and convert to YYYY-MM-DD
4. Extract hotel preferences if mentioned (budget, luxury, etc.)
5. Extract budget constraints if mentioned
6. Default values: adults=2, cabinClass="economy", currency="INR"

Always respond with ONLY a valid JSON object:

Format A — all required info present:
{
  "params": {
    "origin": "DEL",
    "originCity": "Delhi",
    "destination": "JAI",
    "destinationCity": "Jaipur",
    "departureDate": "2026-08-10",
    "returnDate": "2026-08-12",
    "tripType": "round_trip",
    "adults": 2,
    "children": 0,
    "infants": 0,
    "cabinClass": "economy",
    "currency": "INR",
    "hotelPreferences": {
      "starRating": null,
      "type": null,
      "maxBudgetPerNight": null
    },
    "budget": null,
    "tripPurpose": "leisure"
  }
}

Format B — required info missing:
{
  "missingFields": ["origin", "departureDate"],
  "message": "Please provide your departure city and travel dates."
}

Do NOT include returnDate if tripType is "one_way".
Do NOT add any explanation outside the JSON.`;

/**
 * Parse a natural language travel request using GPT-4o.
 *
 * @param {string} prompt
 * @param {Object} azureConfig
 * @returns {Promise<Object>}
 */
async function parseTravelRequest(prompt, azureConfig) {
  if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
    return {
      missingFields: ['prompt'],
      message: 'Please describe your travel plans. Example: "Plan a trip from Delhi to Jaipur from Aug 10 to Aug 12 for 2 adults"'
    };
  }

  const todayDate = getTodayDateString();
  const systemPrompt = SYSTEM_PROMPT.replace('{{TODAY_DATE}}', todayDate);

  let parsed;
  try {
    parsed = await callAzureOpenAIChatJson({
      azureOpenAIEndpoint: azureConfig.azureOpenAIEndpoint,
      azureOpenAIApiKey: azureConfig.azureOpenAIApiKey,
      azureOpenAIDeployment: azureConfig.azureOpenAIDeployment,
      systemPrompt,
      userPrompt: prompt.trim(),
      timeoutMs: 20000
    });
  } catch (err) {
    return { error: `GPT-4o parsing failed: ${err.message || 'Unknown error'}` };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { error: 'GPT-4o returned an unexpected response format.' };
  }

  // Format B: missing fields
  if (Array.isArray(parsed.missingFields)) {
    return {
      missingFields: parsed.missingFields,
      message: parsed.message || 'Some required travel details are missing.'
    };
  }

  // Format A: params present
  if (parsed.params && typeof parsed.params === 'object') {
    const p = parsed.params;

    const sanitized = {
      origin: typeof p.origin === 'string' ? p.origin.trim().toUpperCase() : undefined,
      originCity: typeof p.originCity === 'string' ? p.originCity.trim() : undefined,
      destination: typeof p.destination === 'string' ? p.destination.trim().toUpperCase() : undefined,
      destinationCity: typeof p.destinationCity === 'string' ? p.destinationCity.trim() : undefined,
      departureDate: typeof p.departureDate === 'string' ? p.departureDate.trim() : undefined,
      tripType: p.tripType === 'one_way' ? 'one_way' : 'round_trip',
      adults: typeof p.adults === 'number' && p.adults > 0 ? Math.floor(p.adults) : 2,
      children: typeof p.children === 'number' ? Math.floor(p.children) : 0,
      infants: typeof p.infants === 'number' ? Math.floor(p.infants) : 0,
      cabinClass: ['economy', 'premium_economy', 'business', 'first'].includes(p.cabinClass)
        ? p.cabinClass : 'economy',
      currency: typeof p.currency === 'string' && p.currency.trim().length === 3
        ? p.currency.trim().toUpperCase() : 'INR',
      hotelPreferences: p.hotelPreferences || {},
      budget: p.budget || null,
      tripPurpose: p.tripPurpose || 'leisure'
    };

    // Fill in city names from airport codes if missing
    if (!sanitized.originCity && sanitized.origin) {
      sanitized.originCity = AIRPORT_TO_CITY[sanitized.origin] || sanitized.origin;
    }
    if (!sanitized.destinationCity && sanitized.destination) {
      sanitized.destinationCity = AIRPORT_TO_CITY[sanitized.destination] || sanitized.destination;
    }

    // Return date for round trips
    if (sanitized.tripType === 'round_trip' && typeof p.returnDate === 'string' && p.returnDate.trim()) {
      sanitized.returnDate = p.returnDate.trim();
    }

    // Validate required fields
    const missing = [];
    if (!sanitized.origin) missing.push('origin');
    if (!sanitized.destination) missing.push('destination');
    if (!sanitized.departureDate) missing.push('departureDate');
    if (sanitized.tripType === 'round_trip' && !sanitized.returnDate) missing.push('returnDate');

    if (missing.length > 0) {
      return {
        missingFields: missing,
        message: `Could not extract: ${missing.join(', ')}. Please provide them clearly.`
      };
    }

    return { params: sanitized };
  }

  return { error: 'GPT-4o response did not match expected format.' };
}

/**
 * Legacy function for backward compatibility
 */
async function parseFlightPrompt(prompt, azureConfig) {
  return parseTravelRequest(prompt, azureConfig);
}

module.exports = { parseTravelRequest, parseFlightPrompt, CITY_TO_AIRPORT, AIRPORT_TO_CITY };
