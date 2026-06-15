/**
 * MCP Flight Server
 *
 * Model Context Protocol server that exposes flight search tools.
 * Connects to SerpAPI Google Flights for real data.
 *
 * `FlightMCPServer` holds the business logic. `createMcpServer()` wraps it in a
 * real `@modelcontextprotocol/sdk` McpServer; when this file is executed
 * directly it serves those tools over a stdio transport (a real MCP process).
 */

const axios = require('axios');
const { z } = require('zod');

class FlightMCPServer {
  constructor({ serpApiKey, logger }) {
    this.serpApiKey = serpApiKey || process.env.SERPAPI_KEY;
    this.baseUrl =  process.env.SERPAPI_BASE_URL || 'https://serpapi.com/search';
    this.log = logger || console;
    this.tools = this._defineTools();
  }

  _defineTools() {
    return [
      {
        name: 'search_flights',
        description: 'Search for flights between two airports on specific dates using Google Flights',
        inputSchema: {
          type: 'object',
          properties: {
            origin: { type: 'string', description: 'IATA airport code for departure (e.g., DEL)' },
            destination: { type: 'string', description: 'IATA airport code for arrival (e.g., JAI)' },
            departureDate: { type: 'string', description: 'Departure date in YYYY-MM-DD format' },
            returnDate: { type: 'string', description: 'Return date in YYYY-MM-DD format (optional for one-way)' },
            tripType: { type: 'string', enum: ['round_trip', 'one_way'], description: 'Trip type' },
            adults: { type: 'number', description: 'Number of adult passengers' },
            cabinClass: { type: 'string', enum: ['economy', 'premium_economy', 'business', 'first'] },
            currency: { type: 'string', description: '3-letter currency code (e.g., INR, USD)' }
          },
          required: ['origin', 'destination', 'departureDate']
        }
      },
      {
        name: 'get_airline_details',
        description: 'Get details about a specific airline',
        inputSchema: {
          type: 'object',
          properties: {
            airlineName: { type: 'string', description: 'Airline name (e.g., IndiGo, Air India)' }
          },
          required: ['airlineName']
        }
      },
      {
        name: 'get_flight_prices',
        description: 'Get price comparison for a specific route',
        inputSchema: {
          type: 'object',
          properties: {
            origin: { type: 'string' },
            destination: { type: 'string' },
            departureDate: { type: 'string' },
            currency: { type: 'string' }
          },
          required: ['origin', 'destination', 'departureDate']
        }
      },
      {
        name: 'compare_flights',
        description: 'Compare multiple flights side by side',
        inputSchema: {
          type: 'object',
          properties: {
            flights: { type: 'array', items: { type: 'object' }, description: 'Array of flight objects to compare' }
          },
          required: ['flights']
        }
      }
    ];
  }

  /**
   * List available tools
   */
  listTools() {
    return this.tools;
  }

  /**
   * Call a tool by name
   */
  async callTool(toolName, args) {
    this.log.info?.(`[MCP:Flight] Calling tool: ${toolName}`);

    switch (toolName) {
      case 'search_flights':
        return this._searchFlights(args);
      case 'get_airline_details':
        return this._getAirlineDetails(args);
      case 'get_flight_prices':
        return this._getFlightPrices(args);
      case 'compare_flights':
        return this._compareFlights(args);
      default:
        throw new Error(`Unknown tool: ${toolName}`);
    }
  }

  async _searchFlights(params) {
    const cabinClassMapping = { economy: '1', premium_economy: '2', business: '3', first: '4' };

    const query = {
      engine: 'google_flights',
      api_key: this.serpApiKey,
      hl: 'en',
      departure_id: (params.origin || '').toUpperCase(),
      arrival_id: (params.destination || '').toUpperCase(),
      outbound_date: params.departureDate,
      travel_class: cabinClassMapping[params.cabinClass || 'economy'] || '1',
      currency: (params.currency || 'INR').toUpperCase(),
      type: params.tripType === 'one_way' ? '2' : '1'
    };

    if (params.tripType !== 'one_way' && params.returnDate) {
      query.return_date = params.returnDate;
    }

    if (params.adults && params.adults > 1) {
      query.adults = String(params.adults);
    }

    let response;
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        response = await axios.get(this.baseUrl, { params: query, timeout: 15000 });
        break;
      } catch (err) {
        if (attempt === maxAttempts) throw err;
        const backoff = Math.min(1000 * Math.pow(2, attempt - 1), 8000);
        await new Promise(r => setTimeout(r, backoff));
      }
    }

    if (!response?.data) {
      return { flights: [], message: 'No data from flight search provider' };
    }

    const flights = [];
    const collectFlights = (container) => {
      if (!Array.isArray(container)) return;
      for (const option of container) {
        if (!option?.flights?.[0]) continue;
        const seg = option.flights[0];
        const price = option.price;
        if (price == null) continue;

        const flight = {
          airline: seg.airline || 'Unknown',
          flightNumber: (seg.flight_number || 'N/A').replace(/\s+/g, ''),
          departureAirport: seg.departure_airport?.id || params.origin,
          arrivalAirport: seg.arrival_airport?.id || params.destination,
          departureTime: this._extractTime(seg.departure_airport?.time),
          arrivalTime: this._extractTime(seg.arrival_airport?.time),
          duration: this._formatDuration(seg.duration),
          durationMinutes: typeof seg.duration === 'number' ? seg.duration : this._parseDuration(seg.duration),
          stops: seg.stops ?? 0,
          price: Number(price),
          currency: (option.currency || params.currency || 'INR').toUpperCase(),
          bookingProvider: 'Google Flights'
        };

        // Return flight info for round trips
        if (params.tripType !== 'one_way' && option.flights.length > 1) {
          const ret = option.flights[1];
          flight.returnFlight = {
            airline: ret.airline || 'Unknown',
            flightNumber: (ret.flight_number || 'N/A').replace(/\s+/g, ''),
            departureAirport: ret.departure_airport?.id || params.destination,
            arrivalAirport: ret.arrival_airport?.id || params.origin,
            departureTime: this._extractTime(ret.departure_airport?.time),
            arrivalTime: this._extractTime(ret.arrival_airport?.time),
            duration: this._formatDuration(ret.duration),
            stops: ret.stops ?? 0
          };
        }

        flights.push(flight);
      }
    };

    collectFlights(response.data.best_flights);
    collectFlights(response.data.other_flights);

    return {
      flights,
      totalResults: flights.length,
      searchMetadata: {
        engine: 'google_flights',
        origin: params.origin,
        destination: params.destination,
        date: params.departureDate
      }
    };
  }

  async _getAirlineDetails(params) {
    const airlines = {
      'Air India': { code: 'AI', country: 'India', alliance: 'Star Alliance', rating: 3.5, type: 'Full Service' },
      'IndiGo': { code: '6E', country: 'India', alliance: 'None', rating: 3.8, type: 'Low Cost' },
      'Vistara': { code: 'UK', country: 'India', alliance: 'Star Alliance', rating: 4.2, type: 'Full Service' },
      'SpiceJet': { code: 'SG', country: 'India', alliance: 'None', rating: 3.2, type: 'Low Cost' },
      'Emirates': { code: 'EK', country: 'UAE', alliance: 'None', rating: 4.7, type: 'Full Service' },
      'British Airways': { code: 'BA', country: 'UK', alliance: 'Oneworld', rating: 4.0, type: 'Full Service' }
    };

    const details = airlines[params.airlineName];
    if (!details) {
      return { found: false, message: `Airline '${params.airlineName}' not found in database` };
    }
    return { found: true, airline: { name: params.airlineName, ...details } };
  }

  async _getFlightPrices(params) {
    // Leverage search_flights to get price data
    const result = await this._searchFlights({
      origin: params.origin,
      destination: params.destination,
      departureDate: params.departureDate,
      tripType: 'one_way',
      currency: params.currency || 'INR',
      cabinClass: 'economy'
    });

    if (!result.flights.length) {
      return { prices: [], message: 'No price data available' };
    }

    const prices = result.flights
      .map(f => ({ airline: f.airline, flightNumber: f.flightNumber, price: f.price, currency: f.currency }))
      .sort((a, b) => a.price - b.price);

    return {
      route: `${params.origin} → ${params.destination}`,
      date: params.departureDate,
      cheapest: prices[0],
      mostExpensive: prices[prices.length - 1],
      average: Math.round(prices.reduce((s, p) => s + p.price, 0) / prices.length),
      allPrices: prices
    };
  }

  async _compareFlights(params) {
    const flights = params.flights || [];
    if (flights.length < 2) return { message: 'Need at least 2 flights to compare' };

    const compared = flights.map(f => ({
      airline: f.airline,
      flightNumber: f.flightNumber,
      price: f.price,
      duration: f.duration,
      stops: f.stops,
      departureTime: f.departureTime
    }));

    const cheapest = compared.reduce((a, b) => (a.price || 0) < (b.price || 0) ? a : b);
    const fastest = compared.reduce((a, b) => {
      const dA = this._parseDuration(a.duration);
      const dB = this._parseDuration(b.duration);
      return dA < dB ? a : b;
    });

    return { flights: compared, cheapest, fastest };
  }

  _extractTime(timeStr) {
    if (!timeStr || typeof timeStr !== 'string') return '';
    const match = timeStr.match(/(?:T|\s)(\d{2}):(\d{2})/);
    return match ? `${match[1]}:${match[2]}` : '';
  }

  _formatDuration(mins) {
    if (typeof mins === 'number') return `${Math.floor(mins / 60)}h ${mins % 60}m`;
    if (typeof mins === 'string') return mins;
    return '';
  }

  _parseDuration(val) {
    if (typeof val === 'number') return val;
    if (typeof val === 'string') {
      const m = val.match(/(\d+)h\s*(\d+)m/) || val.match(/(\d+)h/);
      if (m) return parseInt(m[1], 10) * 60 + (m[2] ? parseInt(m[2], 10) : 0);
    }
    return 0;
  }
}

/**
 * Wrap the flight business logic in a real MCP server.
 * Tools return MCP `content` blocks (JSON serialized in a text part).
 *
 * @param {Object} [opts]
 * @param {string} [opts.serpApiKey]
 * @param {Object} [opts.logger]
 * @returns {import('@modelcontextprotocol/sdk/server/mcp.js').McpServer}
 */
function createMcpServer(opts = {}) {
  const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
  const logic = new FlightMCPServer(opts);
  const server = new McpServer({ name: 'flight-mcp-server', version: '2.0.0' });

  const ok = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data) }] });

  server.registerTool(
    'search_flights',
    {
      description: 'Search flights between two airports on specific dates via Google Flights',
      inputSchema: {
        origin: z.string().describe('IATA departure code, e.g. DEL'),
        destination: z.string().describe('IATA arrival code, e.g. JAI'),
        departureDate: z.string().describe('YYYY-MM-DD'),
        returnDate: z.string().optional(),
        tripType: z.enum(['round_trip', 'one_way']).optional(),
        adults: z.number().optional(),
        cabinClass: z.enum(['economy', 'premium_economy', 'business', 'first']).optional(),
        currency: z.string().optional(),
      },
    },
    async (args) => ok(await logic.callTool('search_flights', args))
  );

  server.registerTool(
    'get_airline_details',
    {
      description: 'Get details about a specific airline',
      inputSchema: { airlineName: z.string() },
    },
    async (args) => ok(await logic.callTool('get_airline_details', args))
  );

  server.registerTool(
    'get_flight_prices',
    {
      description: 'Get price comparison for a route',
      inputSchema: {
        origin: z.string(),
        destination: z.string(),
        departureDate: z.string(),
        currency: z.string().optional(),
      },
    },
    async (args) => ok(await logic.callTool('get_flight_prices', args))
  );

  server.registerTool(
    'compare_flights',
    {
      description: 'Compare multiple flights side by side',
      inputSchema: { flights: z.array(z.record(z.any())) },
    },
    async (args) => ok(await logic.callTool('compare_flights', args))
  );

  return server;
}

module.exports = { FlightMCPServer, createMcpServer };

// Run as a standalone MCP process over stdio when executed directly.
if (require.main === module) {
  require('dotenv').config();
  const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
  const server = createMcpServer({ serpApiKey: process.env.SERPAPI_KEY });
  const transport = new StdioServerTransport();
  server.connect(transport).then(() => {
    // stderr only — stdout is reserved for the MCP protocol stream.
    process.stderr.write('[MCP:Flight] stdio server connected\n');
  });
}
