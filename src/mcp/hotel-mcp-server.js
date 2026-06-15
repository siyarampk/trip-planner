/**
 * MCP Hotel Server
 *
 * Model Context Protocol server that exposes hotel search tools.
 * Uses SerpAPI Google Hotels when available, falls back to mock data.
 *
 * `HotelMCPServer` holds the business logic. `createMcpServer()` wraps it in a
 * real `@modelcontextprotocol/sdk` McpServer; when this file is executed
 * directly it serves those tools over a stdio transport (a real MCP process).
 */

const axios = require('axios');
const { z } = require('zod');

class HotelMCPServer {
  constructor({ serpApiKey, logger }) {
    this.serpApiKey = serpApiKey || process.env.SERPAPI_KEY;
    this.baseUrl =  process.env.SERPAPI_BASE_URL || 'https://serpapi.com/search';
    this.log = logger || console;
    this.tools = this._defineTools();
  }

  _defineTools() {
    return [
      {
        name: 'search_hotels',
        description: 'Search for hotels in a destination city for specific dates',
        inputSchema: {
          type: 'object',
          properties: {
            destination: { type: 'string', description: 'City name or location (e.g., Jaipur)' },
            checkIn: { type: 'string', description: 'Check-in date YYYY-MM-DD' },
            checkOut: { type: 'string', description: 'Check-out date YYYY-MM-DD' },
            guests: { type: 'number', description: 'Number of guests' },
            currency: { type: 'string', description: 'Currency code' },
            maxResults: { type: 'number', description: 'Max results to return' }
          },
          required: ['destination', 'checkIn', 'checkOut']
        }
      },
      {
        name: 'get_hotel_details',
        description: 'Get detailed information about a specific hotel',
        inputSchema: {
          type: 'object',
          properties: {
            hotelName: { type: 'string', description: 'Hotel name' },
            destination: { type: 'string', description: 'City where hotel is located' }
          },
          required: ['hotelName']
        }
      },
      {
        name: 'compare_hotels',
        description: 'Compare multiple hotels side by side',
        inputSchema: {
          type: 'object',
          properties: {
            hotels: { type: 'array', items: { type: 'object' }, description: 'Array of hotel objects' }
          },
          required: ['hotels']
        }
      },
      {
        name: 'get_hotel_reviews',
        description: 'Get review summary for a hotel',
        inputSchema: {
          type: 'object',
          properties: {
            hotelName: { type: 'string', description: 'Hotel name' },
            destination: { type: 'string', description: 'City' }
          },
          required: ['hotelName']
        }
      }
    ];
  }

  listTools() {
    return this.tools;
  }

  async callTool(toolName, args) {
    this.log.info?.(`[MCP:Hotel] Calling tool: ${toolName}`);

    switch (toolName) {
      case 'search_hotels':
        return this._searchHotels(args);
      case 'get_hotel_details':
        return this._getHotelDetails(args);
      case 'compare_hotels':
        return this._compareHotels(args);
      case 'get_hotel_reviews':
        return this._getHotelReviews(args);
      default:
        throw new Error(`Unknown tool: ${toolName}`);
    }
  }

  async _searchHotels(params) {
    // Try SerpAPI Google Hotels first
    try {
      const serpResult = await this._searchHotelsSerpAPI(params);
      if (serpResult.hotels.length > 0) return serpResult;
    } catch (err) {
      this.log.warn?.(`[MCP:Hotel] SerpAPI hotel search failed, using mock data: ${err.message}`);
    }

    // Fallback to mock data
    return this._searchHotelsMock(params);
  }

  async _searchHotelsSerpAPI(params) {
    const query = {
      engine: 'google_hotels',
      api_key: this.serpApiKey,
      q: `Hotels in ${params.destination}`,
      check_in_date: params.checkIn,
      check_out_date: params.checkOut,
      adults: params.guests || 2,
      currency: (params.currency || 'INR').toUpperCase(),
      hl: 'en',
      gl: 'in'
    };

    const response = await axios.get(this.baseUrl, { params: query, timeout: 15000 });

    if (!response?.data?.properties) {
      return { hotels: [], message: 'No hotels found via SerpAPI' };
    }

    const hotels = response.data.properties.slice(0, params.maxResults || 10).map((prop, idx) => ({
      id: `hotel-${idx + 1}`,
      name: prop.name || 'Unknown Hotel',
      rating: prop.overall_rating || prop.rating || 0,
      reviewCount: prop.reviews || 0,
      pricePerNight: prop.rate_per_night?.extracted_lowest || prop.price || 0,
      totalPrice: prop.total_rate?.extracted_lowest || 0,
      currency: (params.currency || 'INR').toUpperCase(),
      address: prop.location || prop.address || params.destination,
      type: prop.type || 'Hotel',
      amenities: prop.amenities || [],
      thumbnailUrl: prop.images?.[0]?.thumbnail || null,
      link: prop.link || null,
      distanceFromCenter: prop.nearby_places?.[0]?.distance || 'N/A',
      source: 'serpapi'
    }));

    return {
      hotels,
      totalResults: hotels.length,
      searchMetadata: { engine: 'google_hotels', destination: params.destination }
    };
  }

  _searchHotelsMock(params) {
    const cityHotels = {
      'Jaipur': [
        { name: 'Rambagh Palace', rating: 4.8, pricePerNight: 25000, type: 'Palace Hotel', amenities: ['Pool', 'Spa', 'Restaurant', 'Bar', 'Garden', 'Heritage Walk'], distanceFromCenter: '5 km', reviewCount: 4250, reviewHighlight: 'A royal experience with impeccable service' },
        { name: 'ITC Rajputana', rating: 4.5, pricePerNight: 8500, type: 'Luxury Hotel', amenities: ['Pool', 'Spa', 'Restaurant', 'Fitness Center', 'Business Center'], distanceFromCenter: '2 km', reviewCount: 3820, reviewHighlight: 'Excellent location and traditional Rajasthani hospitality' },
        { name: 'Taj Jai Mahal Palace', rating: 4.7, pricePerNight: 15000, type: 'Heritage Hotel', amenities: ['Pool', 'Spa', 'Restaurant', 'Bar', 'Garden', 'Tennis Court'], distanceFromCenter: '3 km', reviewCount: 3150, reviewHighlight: 'Beautiful heritage property with modern amenities' },
        { name: 'Holiday Inn Jaipur City Centre', rating: 4.1, pricePerNight: 4500, type: 'Business Hotel', amenities: ['Pool', 'Restaurant', 'Fitness Center', 'Free WiFi'], distanceFromCenter: '1 km', reviewCount: 2100, reviewHighlight: 'Great value for money in city center' },
        { name: 'Treebo Trend Royal Kesar', rating: 3.8, pricePerNight: 2200, type: 'Budget Hotel', amenities: ['Free WiFi', 'Restaurant', 'Room Service', 'AC'], distanceFromCenter: '3 km', reviewCount: 850, reviewHighlight: 'Clean rooms, good budget option' },
        { name: 'The Oberoi Rajvilas', rating: 4.9, pricePerNight: 35000, type: 'Luxury Resort', amenities: ['Pool', 'Spa', 'Restaurant', 'Bar', 'Garden', 'Yoga', 'Wildlife'], distanceFromCenter: '8 km', reviewCount: 2800, reviewHighlight: 'Unmatched luxury in a stunning setting' }
      ],
      'Delhi': [
        { name: 'The Imperial New Delhi', rating: 4.7, pricePerNight: 18000, type: 'Luxury Hotel', amenities: ['Pool', 'Spa', 'Restaurant', 'Bar', 'Art Gallery'], distanceFromCenter: '1 km', reviewCount: 5200, reviewHighlight: 'Iconic luxury hotel with museum-quality art' },
        { name: 'ITC Maurya', rating: 4.6, pricePerNight: 14000, type: 'Luxury Hotel', amenities: ['Pool', 'Spa', 'Bukhara Restaurant', 'Fitness Center'], distanceFromCenter: '7 km', reviewCount: 4800, reviewHighlight: 'Home to the legendary Bukhara restaurant' },
        { name: 'Lemon Tree Premier', rating: 4.0, pricePerNight: 5000, type: 'Business Hotel', amenities: ['Pool', 'Restaurant', 'Fitness Center', 'Free WiFi'], distanceFromCenter: '3 km', reviewCount: 3200, reviewHighlight: 'Reliable mid-range option with good service' },
        { name: 'Zostel Delhi', rating: 3.5, pricePerNight: 800, type: 'Hostel', amenities: ['Free WiFi', 'Common Kitchen', 'Lounge'], distanceFromCenter: '2 km', reviewCount: 1500, reviewHighlight: 'Best backpacker hostel in Delhi' }
      ],
      'Mumbai': [
        { name: 'Taj Mahal Palace', rating: 4.8, pricePerNight: 22000, type: 'Heritage Hotel', amenities: ['Pool', 'Spa', 'Restaurant', 'Bar', 'Butler Service'], distanceFromCenter: '0 km', reviewCount: 6800, reviewHighlight: 'Iconic Mumbai landmark with legendary service' },
        { name: 'The Oberoi Mumbai', rating: 4.7, pricePerNight: 16000, type: 'Luxury Hotel', amenities: ['Pool', 'Spa', 'Restaurant', 'Ocean View'], distanceFromCenter: '5 km', reviewCount: 4200, reviewHighlight: 'Stunning ocean views and world-class service' },
        { name: 'Trident Nariman Point', rating: 4.4, pricePerNight: 9000, type: 'Business Hotel', amenities: ['Pool', 'Spa', 'Restaurant', 'Sea View'], distanceFromCenter: '1 km', reviewCount: 3500, reviewHighlight: 'Great location with sea-facing rooms' }
      ]
    };

    // Default hotels for unlisted cities
    const defaultHotels = [
      { name: `Grand Hotel ${params.destination}`, rating: 4.2, pricePerNight: 6000, type: 'Hotel', amenities: ['Pool', 'Restaurant', 'Free WiFi', 'Fitness Center'], distanceFromCenter: '2 km', reviewCount: 1200, reviewHighlight: 'Comfortable stay with good amenities' },
      { name: `${params.destination} Inn & Suites`, rating: 3.8, pricePerNight: 3500, type: 'Hotel', amenities: ['Restaurant', 'Free WiFi', 'Room Service'], distanceFromCenter: '1 km', reviewCount: 800, reviewHighlight: 'Good value for money' },
      { name: `Taj ${params.destination}`, rating: 4.5, pricePerNight: 12000, type: 'Luxury Hotel', amenities: ['Pool', 'Spa', 'Restaurant', 'Bar', 'Fitness Center'], distanceFromCenter: '3 km', reviewCount: 2500, reviewHighlight: 'Premium luxury experience' },
      { name: `OYO Rooms ${params.destination}`, rating: 3.2, pricePerNight: 1500, type: 'Budget Hotel', amenities: ['Free WiFi', 'AC', 'TV'], distanceFromCenter: '2 km', reviewCount: 450, reviewHighlight: 'Affordable and clean' }
    ];

    // Find city name from destination (could be airport code or city name)
    const cityMapping = {
      'DEL': 'Delhi', 'BOM': 'Mumbai', 'JAI': 'Jaipur', 'BLR': 'Bangalore',
      'CCU': 'Kolkata', 'HYD': 'Hyderabad', 'MAA': 'Chennai', 'GOI': 'Goa'
    };

    const cityName = cityMapping[params.destination?.toUpperCase()] || params.destination;
    const hotelList = cityHotels[cityName] || defaultHotels;

    const checkIn = new Date(params.checkIn);
    const checkOut = new Date(params.checkOut);
    const nights = Math.max(1, Math.ceil((checkOut - checkIn) / (1000 * 60 * 60 * 24)));

    const hotels = hotelList.slice(0, params.maxResults || 10).map((h, idx) => ({
      id: `hotel-${idx + 1}`,
      name: h.name,
      rating: h.rating,
      reviewCount: h.reviewCount,
      pricePerNight: h.pricePerNight,
      totalPrice: h.pricePerNight * nights,
      currency: (params.currency || 'INR').toUpperCase(),
      address: `${cityName}, India`,
      type: h.type,
      amenities: h.amenities,
      distanceFromCenter: h.distanceFromCenter,
      reviewHighlight: h.reviewHighlight,
      nights,
      thumbnailUrl: null,
      link: null,
      source: 'mock'
    }));

    return {
      hotels,
      totalResults: hotels.length,
      searchMetadata: { engine: 'mock', destination: cityName, nights }
    };
  }

  async _getHotelDetails(params) {
    const result = await this._searchHotels({
      destination: params.destination || 'unknown',
      checkIn: new Date().toISOString().split('T')[0],
      checkOut: new Date(Date.now() + 86400000).toISOString().split('T')[0]
    });

    const hotel = result.hotels.find(
      h => h.name.toLowerCase().includes(params.hotelName.toLowerCase())
    );

    if (!hotel) {
      return { found: false, message: `Hotel '${params.hotelName}' not found` };
    }

    return { found: true, hotel };
  }

  async _compareHotels(params) {
    const hotels = params.hotels || [];
    if (hotels.length < 2) return { message: 'Need at least 2 hotels to compare' };

    const cheapest = hotels.reduce((a, b) => (a.pricePerNight || 0) < (b.pricePerNight || 0) ? a : b);
    const bestRated = hotels.reduce((a, b) => (a.rating || 0) > (b.rating || 0) ? a : b);

    return { hotels, cheapest, bestRated };
  }

  async _getHotelReviews(params) {
    const result = await this._getHotelDetails(params);
    if (!result.found) return result;

    return {
      hotelName: result.hotel.name,
      rating: result.hotel.rating,
      reviewCount: result.hotel.reviewCount,
      highlight: result.hotel.reviewHighlight,
      categories: {
        cleanliness: (result.hotel.rating * 0.95 + Math.random() * 0.3).toFixed(1),
        service: (result.hotel.rating * 0.9 + Math.random() * 0.5).toFixed(1),
        location: (result.hotel.rating * 0.85 + Math.random() * 0.7).toFixed(1),
        value: (result.hotel.rating * 0.8 + Math.random() * 0.6).toFixed(1)
      }
    };
  }
}

/**
 * Wrap the hotel business logic in a real MCP server.
 *
 * @param {Object} [opts]
 * @param {string} [opts.serpApiKey]
 * @param {Object} [opts.logger]
 * @returns {import('@modelcontextprotocol/sdk/server/mcp.js').McpServer}
 */
function createMcpServer(opts = {}) {
  const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
  const logic = new HotelMCPServer(opts);
  const server = new McpServer({ name: 'hotel-mcp-server', version: '2.0.0' });

  const ok = (data) => ({ content: [{ type: 'text', text: JSON.stringify(data) }] });

  server.registerTool(
    'search_hotels',
    {
      description: 'Search hotels in a destination for a date range',
      inputSchema: {
        destination: z.string().describe('City name or location'),
        checkIn: z.string().describe('YYYY-MM-DD'),
        checkOut: z.string().describe('YYYY-MM-DD'),
        guests: z.number().optional(),
        currency: z.string().optional(),
        maxResults: z.number().optional(),
      },
    },
    async (args) => ok(await logic.callTool('search_hotels', args))
  );

  server.registerTool(
    'get_hotel_details',
    {
      description: 'Get detailed information about a specific hotel',
      inputSchema: { hotelName: z.string(), destination: z.string().optional() },
    },
    async (args) => ok(await logic.callTool('get_hotel_details', args))
  );

  server.registerTool(
    'compare_hotels',
    {
      description: 'Compare multiple hotels side by side',
      inputSchema: { hotels: z.array(z.record(z.any())) },
    },
    async (args) => ok(await logic.callTool('compare_hotels', args))
  );

  server.registerTool(
    'get_hotel_reviews',
    {
      description: 'Get a review summary for a hotel',
      inputSchema: { hotelName: z.string(), destination: z.string().optional() },
    },
    async (args) => ok(await logic.callTool('get_hotel_reviews', args))
  );

  return server;
}

module.exports = { HotelMCPServer, createMcpServer };

// Run as a standalone MCP process over stdio when executed directly.
if (require.main === module) {
  require('dotenv').config();
  const { StdioServerTransport } = require('@modelcontextprotocol/sdk/server/stdio.js');
  const server = createMcpServer({ serpApiKey: process.env.SERPAPI_KEY });
  const transport = new StdioServerTransport();
  server.connect(transport).then(() => {
    process.stderr.write('[MCP:Hotel] stdio server connected\n');
  });
}
