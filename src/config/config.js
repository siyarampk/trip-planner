/**
 * Flight Search Agent Configuration
 * 
 * This file contains configuration constants and settings for the Flight Search Agent.
 * Modify these values to customize agent behavior.
 */

module.exports = {
  // SerpAPI Configuration
  API: {
    SERP_API_BASE_URL: 'https://serpapi.com/search',
    ENGINE: 'google_flights',
    DEFAULT_LANGUAGE: 'en'
  },

  // Validation Configuration
  VALIDATION: {
    MIN_PASSENGERS: 1,
    MAX_PASSENGERS: 9,
    DAYS_IN_ADVANCE_MIN: 1,
    DAYS_IN_ADVANCE_MAX: 365,
    VALID_TRIP_TYPES: ['round_trip', 'one_way'],
    VALID_CABIN_CLASSES: ['economy', 'premium_economy', 'business', 'first'],
    DATE_FORMAT: 'YYYY-MM-DD'
  },

  // Default Values
  DEFAULTS: {
    TRIP_TYPE: 'round_trip',
    ADULTS: 1,
    CHILDREN: 0,
    INFANTS: 0,
    CABIN_CLASS: 'economy',
    CURRENCY: 'USD',
    MAX_RESULTS: 10,
    LANGUAGE: 'en'
  },

  // Sorting Configuration
  SORTING: {
    VALID_SORT_BY: ['price', 'duration', 'stops'],
    DEFAULT_SORT_BY: 'price',
    PRIORITY_ORDER: [
      'preferredAirline',  // Rank preferred airlines first
      'sortBy'             // Then apply primary sort
    ]
  },

  // Filtering Configuration
  FILTERING: {
    DIRECT_FLIGHT_STOPS: 0,
    MAX_STOPS_UNLIMITED: 999
  },

  // Preferences Configuration
  PREFERENCES: {
    DIRECT_FLIGHTS_ONLY: false,
    PREFERRED_AIRLINES: [],
    MAX_STOPS: 999,
    SORT_BY: 'price'
  },

  // Cabin Classes Mapping to SerpAPI Values
  CABIN_CLASS_MAPPING: {
    'economy': '1',
    'premium_economy': '2',
    'business': '3',
    'first': '4'
  },

  // Popular Currencies
  CURRENCIES: {
    INR: 'Indian Rupee',
    USD: 'US Dollar',
    EUR: 'Euro',
    GBP: 'British Pound',
    AED: 'UAE Dirham',
    SGD: 'Singapore Dollar',
    THB: 'Thai Baht',
    JPY: 'Japanese Yen',
    CNY: 'Chinese Yuan',
    AUD: 'Australian Dollar'
  },

  // Popular Airlines
  AIRLINES: {
    INDIA: {
      'Air India': 'AI',
      'IndiGo': '6E',
      'Vistara': 'UK',
      'SpiceJet': 'SG',
      'GoAir': 'G8',
      'Air Asia India': 'I5'
    },
    INTERNATIONAL: {
      'United Airlines': 'UA',
      'American Airlines': 'AA',
      'Delta Airlines': 'DL',
      'Southwest Airlines': 'WN',
      'British Airways': 'BA',
      'Lufthansa': 'LH',
      'Air France': 'AF',
      'Emirates': 'EK',
      'Qatar Airways': 'QR',
      'Singapore Airlines': 'SQ'
    }
  },

  // Airport Codes
  AIRPORTS: {
    INDIA: {
      'DEL': { name: 'Delhi', fullName: 'Indira Gandhi International Airport', city: 'New Delhi' },
      'BOM': { name: 'Mumbai', fullName: 'Bombay / Bombay', city: 'Mumbai' },
      'BLR': { name: 'Bangalore', fullName: 'Kempegowda International Airport', city: 'Bangalore' },
      'CCU': { name: 'Kolkata', fullName: 'Netaji Subhas Chandra Bose International Airport', city: 'Kolkata' },
      'HYD': { name: 'Hyderabad', fullName: 'Rajiv Gandhi International Airport', city: 'Hyderabad' },
      'MAA': { name: 'Chennai', fullName: 'Chennai International Airport', city: 'Chennai' },
      'PNQ': { name: 'Pune', fullName: 'Pune Airport', city: 'Pune' },
      'AMD': { name: 'Ahmedabad', fullName: 'Sardar Vallabhbhai Patel International Airport', city: 'Ahmedabad' },
      'COK': { name: 'Kochi', fullName: 'Cochin International Airport', city: 'Kochi' },
      'JAI': { name: 'Jaipur', fullName: 'Jaipur International Airport', city: 'Jaipur' }
    },
    INTERNATIONAL: {
      'LDN': { name: 'London', fullName: 'London (All Airports)', city: 'London' },
      'NYC': { name: 'New York', fullName: 'New York (All Airports)', city: 'New York' },
      'LAX': { name: 'Los Angeles', fullName: 'Los Angeles International Airport', city: 'Los Angeles' },
      'DXB': { name: 'Dubai', fullName: 'Dubai International Airport', city: 'Dubai' },
      'SFO': { name: 'San Francisco', fullName: 'San Francisco International Airport', city: 'San Francisco' },
      'HND': { name: 'Tokyo (Haneda)', fullName: 'Haneda Airport', city: 'Tokyo' },
      'SIN': { name: 'Singapore', fullName: 'Singapore Changi Airport', city: 'Singapore' },
      'BKK': { name: 'Bangkok', fullName: 'Suvarnabhumi Airport', city: 'Bangkok' },
      'HKG': { name: 'Hong Kong', fullName: 'Hong Kong International Airport', city: 'Hong Kong' },
      'CDG': { name: 'Paris', fullName: 'Paris Charles de Gaulle Airport', city: 'Paris' },
      'FRA': { name: 'Frankfurt', fullName: 'Frankfurt am Main Airport', city: 'Frankfurt' }
    }
  },

  // Error Messages
  ERROR_MESSAGES: {
    ORIGIN_REQUIRED: 'Origin is mandatory',
    DESTINATION_REQUIRED: 'Destination is mandatory',
    DEPARTURE_DATE_REQUIRED: 'Departure date is mandatory',
    SAME_ORIGIN_DESTINATION: 'Origin and destination cannot be identical',
    INVALID_DEPARTURE_DATE: 'Departure date must be a valid date',
    PAST_DEPARTURE_DATE: 'Departure date must be a future date',
    INVALID_RETURN_DATE: 'Return date must be a valid date',
    RETURN_BEFORE_DEPARTURE: 'Return date must be after departure date',
    INVALID_TRIP_TYPE: "Trip type must be 'round_trip' or 'one_way'",
    ZERO_PASSENGERS: 'Total passenger count must be greater than zero',
    INVALID_CABIN_CLASS: 'Cabin class must be one of: economy, premium_economy, business, first',
    INVALID_API_KEY: 'Invalid API key. Please check your SerpAPI credentials.',
    NETWORK_ERROR: 'Network error. Flight search provider is unreachable.',
    API_UNAVAILABLE: 'Flight search provider unavailable',
    NO_RESPONSE: 'No response from flight search provider'
  },

  // Success Messages
  SUCCESS_MESSAGES: {
    NO_FLIGHTS_FOUND: 'No flights found for the requested criteria'
  },

  // Response Configuration
  RESPONSE: {
    REMOVE_DUPLICATES: true,
    INCLUDE_RETURN_FLIGHT_INFO: true,
    INCLUDE_SEARCH_SUMMARY: true,
    INCLUDE_TOTAL_RESULTS: true
  },

  // API Rate Limiting (optional)
  RATE_LIMITING: {
    ENABLED: false,
    REQUESTS_PER_MINUTE: 60,
    TIMEOUT_MS: 30000
  },

  // Caching Configuration (optional)
  CACHING: {
    ENABLED: false,
    TTL_SECONDS: 300,  // 5 minutes
    MAX_ENTRIES: 100
  },

  // Logging Configuration
  LOGGING: {
    ENABLED: true,
    LOG_LEVEL: process.env.LOG_LEVEL || 'info',
    LOG_REQUESTS: true,
    LOG_RESPONSES: true
  },

  // Database Configuration
  DATABASE: {
    FILE_PATH: process.env.DB_FILE_PATH || './src/db/travel_planner.db'
  },

  // Redis Configuration
  REDIS: {
    URL: process.env.REDIS_URL || 'redis://localhost:6379',
    HOST: process.env.REDIS_HOST || 'localhost',
    PORT: Number(process.env.REDIS_PORT || 6379)
  },

  // Agent System Configurations
  AGENTS: {
    PLANNER_PORT: Number(process.env.HOST_AGENT_PORT || 3000),
    FLIGHT_PORT: Number(process.env.FLIGHT_AGENT_PORT || 3001),
    HOTEL_PORT: Number(process.env.HOTEL_AGENT_PORT || 3002),
    MCP_FLIGHT_PORT: Number(process.env.MCP_FLIGHT_PORT || 3011),
    MCP_HOTEL_PORT: Number(process.env.MCP_HOTEL_PORT || 3012)
  }
};
