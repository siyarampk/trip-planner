/**
 * Hotel Search Agent
 *
 * A2A-compatible agent that handles hotel search requests.
 * Uses MCP Hotel Server for hotel data retrieval and ranking.
 */

const path = require('path');
const { MCPClient } = require('../mcp/mcp-client');

class HotelSearchAgent {
  /**
   * @param {Object} opts
   * @param {string} opts.serpApiKey
   * @param {Object} [opts.logger]
   */
  constructor({ serpApiKey, logger } = {}) {
    this.log = logger || console;

    // Connect to the real Hotel MCP server over stdio.
    this.mcpClient = new MCPClient({
      serverScript: path.join(__dirname, '..', 'mcp', 'hotel-mcp-server.js'),
      serverName: 'hotel-mcp',
      env: { SERPAPI_KEY: serpApiKey || '' },
      logger: this.log
    });
  }

  /**
   * Search hotels via MCP Hotel Server
   *
   * @param {Object} params
   * @param {string} params.destination - City name or airport code
   * @param {string} params.checkIn - Check-in date YYYY-MM-DD
   * @param {string} params.checkOut - Check-out date YYYY-MM-DD
   * @param {number} [params.guests] - Number of guests
   * @param {string} [params.currency] - Currency code
   * @param {number} [params.maxResults] - Max results
   * @returns {Promise<Object>}
   */
  async search(params) {
    try {
      this.log.info?.(`[HotelAgent] Searching hotels in ${params.destination} (${params.checkIn} → ${params.checkOut})`);

      // Call MCP Hotel Server
      const mcpResult = await this.mcpClient.callTool('search_hotels', {
        destination: params.destination,
        checkIn: params.checkIn,
        checkOut: params.checkOut,
        guests: params.guests || 2,
        currency: params.currency || 'INR',
        maxResults: params.maxResults || 10
      });

      if (!mcpResult.success) {
        return {
          status: 'ERROR',
          message: mcpResult.error || 'Hotel search failed'
        };
      }

      const { hotels, totalResults, searchMetadata } = mcpResult.result;

      if (!hotels || hotels.length === 0) {
        return {
          status: 'NO_HOTELS_FOUND',
          message: 'No hotels available for the requested destination and dates.'
        };
      }

      // Rank hotels
      const rankedHotels = this.rankHotels(hotels);

      // Select best hotel
      const bestHotel = rankedHotels[0];
      const alternatives = rankedHotels.slice(1, 5);

      return {
        status: 'SUCCESS',
        bestHotel,
        reason: this.generateReason(bestHotel),
        alternatives,
        totalResults,
        searchMetadata
      };

    } catch (err) {
      this.log.error?.(`[HotelAgent] Search error: ${err.message}`);
      return {
        status: 'ERROR',
        message: err.message || 'An error occurred during hotel search'
      };
    }
  }

  /**
   * Rank hotels by composite score:
   * 35% Price (lower is better)
   * 30% Rating (higher is better)
   * 15% Reviews (more is better)
   * 10% Amenities (more is better)
   * 10% Distance from center (closer is better)
   */
  rankHotels(hotels) {
    if (!hotels.length) return [];

    const prices = hotels.map(h => h.pricePerNight);
    const ratings = hotels.map(h => h.rating);
    const reviews = hotels.map(h => h.reviewCount || 0);
    const amenityCounts = hotels.map(h => (h.amenities || []).length);

    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    const minRating = Math.min(...ratings);
    const maxRating = Math.max(...ratings);
    const minReviews = Math.min(...reviews);
    const maxReviews = Math.max(...reviews);
    const minAmenities = Math.min(...amenityCounts);
    const maxAmenities = Math.max(...amenityCounts);

    const normalize = (val, min, max, invert = false) => {
      if (max === min) return 1;
      const t = (val - min) / (max - min);
      return invert ? 1 - t : t;
    };

    const parseDistance = (dist) => {
      if (typeof dist === 'number') return dist;
      if (typeof dist === 'string') {
        const m = dist.match(/([\d.]+)/);
        return m ? parseFloat(m[1]) : 5;
      }
      return 5;
    };

    const scored = hotels.map(hotel => {
      const priceScore = normalize(hotel.pricePerNight, minPrice, maxPrice, true); // lower = better
      const ratingScore = normalize(hotel.rating, minRating, maxRating); // higher = better
      const reviewScore = normalize(hotel.reviewCount || 0, minReviews, maxReviews); // more = better
      const amenityScore = normalize((hotel.amenities || []).length, minAmenities, maxAmenities);

      const dist = parseDistance(hotel.distanceFromCenter);
      const distScore = Math.max(0, 1 - dist / 20); // Closer to 0km = better

      const compositeScore =
        priceScore * 0.35 +
        ratingScore * 0.30 +
        reviewScore * 0.15 +
        amenityScore * 0.10 +
        distScore * 0.10;

      return {
        ...hotel,
        score: Math.round(compositeScore * 100) / 10 // 0-10 scale
      };
    });

    // Sort by score descending
    scored.sort((a, b) => b.score - a.score);
    return scored;
  }

  /**
   * Generate explanation for why a hotel was selected
   */
  generateReason(hotel) {
    const parts = [];

    if (hotel.rating >= 4.5) parts.push(`exceptional rating of ${hotel.rating}/5`);
    else if (hotel.rating >= 4.0) parts.push(`excellent rating of ${hotel.rating}/5`);
    else parts.push(`rating of ${hotel.rating}/5`);

    parts.push(`priced at ${hotel.currency} ${hotel.pricePerNight}/night`);

    if (hotel.reviewCount > 2000) parts.push(`backed by ${hotel.reviewCount}+ reviews`);

    if (hotel.amenities?.length > 4) parts.push(`${hotel.amenities.length} amenities including ${hotel.amenities.slice(0, 3).join(', ')}`);

    if (hotel.distanceFromCenter) parts.push(`${hotel.distanceFromCenter} from city center`);

    return `This hotel, ${hotel.name}, was recommended because it has ${parts.join(', ')}.`;
  }
}

module.exports = { HotelSearchAgent };
