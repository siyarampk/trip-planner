/**
 * Travel Planner Agent (Host Agent)
 *
 * Central orchestrator that coordinates all specialized agents.
 * - Receives user travel requests
 * - Delegates to Flight/Hotel agents via A2A protocol
 * - Generates comprehensive itineraries via LangGraph
 * - Never calls external APIs directly
 */

const { TravelGraph } = require('../orchestration/travel-graph');
const { globalRegistry } = require('../a2a/agent-registry');
const { globalTaskTracker } = require('../a2a/task-tracker');
const { v4: uuidv4 } = require('uuid');
const tripRepo = require('../db/repositories/trip-repository');

class TravelPlannerAgent {
  /**
   * @param {Object} opts
   * @param {Object} opts.azureConfig - Azure OpenAI configuration
   * @param {Object} opts.agentEndpoints - { flightAgent, hotelAgent }
   * @param {Object} [opts.logger]
   */
  constructor({ azureConfig, agentEndpoints, logger }) {
    this.agentId = 'planner-agent';
    this.agentName = 'Travel Planner Agent';
    this.log = logger || console;
    this.azureConfig = azureConfig;
    this.agentEndpoints = agentEndpoints;

    // In-memory trip store (PostgreSQL integration will be added in Phase 5)
    this.trips = new Map();

    // Initialize LangGraph
    this.graph = new TravelGraph({
      azureConfig,
      agentEndpoints,
      hostAgentId: this.agentId,
      logger: this.log
    });

    // Register in global registry
    globalRegistry.register({
      agentId: this.agentId,
      name: this.agentName,
      description: 'Central orchestrator for travel planning. Coordinates flight and hotel agents.',
      capabilities: ['planTrip', 'getTrip', 'listTrips'],
      endpoint: `http://localhost:${process.env.HOST_AGENT_PORT || 3000}`,
      tags: ['host', 'orchestrator', 'planner']
    });
  }

  /**
   * Plan a complete trip
   *
   * @param {string} prompt - Natural language travel request
   * @param {string} [pregeneratedTripId] - Optional pre-generated trip ID
   * @returns {Promise<Object>} Trip result with itinerary
   */
  async planTrip(prompt, pregeneratedTripId) {
    const tripId = pregeneratedTripId || uuidv4();
    const startTime = Date.now();

    this.log.info?.(`[PlannerAgent] Starting trip planning | tripId=${tripId}`);
    this.log.info?.(`[PlannerAgent] Prompt: "${prompt}"`);

    // Store trip
    const trip = {
      tripId,
      prompt,
      status: 'processing',
      createdAt: new Date().toISOString(),
      completedAt: null,
      itinerary: null,
      itineraryMarkdown: null,
      travelParams: null,
      flightData: null,
      hotelData: null,
      errors: [],
      durationMs: null
    };
    this.trips.set(tripId, trip);

    // Initial DB record creation
    try {
      // Extract origin/dest placeholders for DB insertion initially (will update with parsed info)
      await tripRepo.createTrip({
        tripId,
        origin: 'PENDING',
        destination: 'PENDING',
        departureDate: new Date().toISOString().split('T')[0],
        status: 'processing'
      });
    } catch (dbErr) {
      this.log.warn?.(`[PlannerAgent] DB initial save warning: ${dbErr.message}`);
    }

    try {
      // Execute LangGraph workflow
      const state = await this.graph.execute(prompt, tripId);

      // Update trip from final state
      trip.status = state.status;
      trip.travelParams = state.travelParams;
      trip.flightData = state.flightResults;
      trip.hotelData = state.hotelResults;
      trip.itinerary = state.itinerary;
      trip.itineraryMarkdown = state.itineraryMarkdown;
      trip.errors = state.errors || [];
      trip.completedAt = new Date().toISOString();
      trip.durationMs = Date.now() - startTime;
      trip.stepTimings = state.stepTimings;

      this.log.info?.(`[PlannerAgent] Trip ${trip.status} | tripId=${tripId} | ${trip.durationMs}ms`);

      // Save results to DB
      if (trip.status === 'completed') {
        try {
          // Re-create/update the trip details in DB with parsed values
          await tripRepo.createTrip({
            tripId,
            origin: trip.travelParams?.origin || 'DEL',
            destination: trip.travelParams?.destination || 'JAI',
            departureDate: trip.travelParams?.departureDate || new Date().toISOString().split('T')[0],
            returnDate: trip.travelParams?.returnDate,
            passengers: trip.travelParams?.adults || 1,
            status: 'completed'
          });

          if (trip.flightData) {
            await tripRepo.saveFlightResults(tripId, trip.flightData);
          }
          if (trip.hotelData) {
            await tripRepo.saveHotelResults(tripId, trip.hotelData);
          }
          if (trip.itinerary) {
            await tripRepo.saveItinerary(tripId, trip.itinerary, trip.itineraryMarkdown);
          }
          await tripRepo.updateTripStatus(tripId, 'completed');
        } catch (dbErr) {
          this.log.error?.(`[PlannerAgent] DB save results error: ${dbErr.message}`);
        }
      } else {
        try {
          await tripRepo.updateTripStatus(tripId, 'failed');
        } catch (dbErr) {
          // Ignore
        }
      }

      return this._formatTripResponse(trip);

    } catch (err) {
      trip.status = 'failed';
      trip.errors.push({ message: err.message });
      trip.completedAt = new Date().toISOString();
      trip.durationMs = Date.now() - startTime;

      this.log.error?.(`[PlannerAgent] Trip failed | tripId=${tripId} | ${err.message}`);

      try {
        await tripRepo.updateTripStatus(tripId, 'failed');
      } catch (dbErr) {
        // Ignore
      }

      return {
        success: false,
        tripId,
        status: 'failed',
        error: err.message,
        durationMs: trip.durationMs
      };
    }
  }

  /**
   * Get trip by ID
   */
  async getTrip(tripId) {
    // Attempt DB read first
    try {
      const dbTrip = await tripRepo.getTrip(tripId);
      if (dbTrip) {
        // Map database fields to response structure
        return {
          success: dbTrip.status === 'completed',
          tripId: dbTrip.id || dbTrip.tripId,
          status: dbTrip.status,
          prompt: dbTrip.prompt || this.trips.get(tripId)?.prompt || '',
          travelParams: dbTrip.travelParams || {
            origin: dbTrip.origin,
            destination: dbTrip.destination,
            departureDate: dbTrip.departure_date,
            returnDate: dbTrip.return_date,
            adults: dbTrip.passengers
          },
          flightData: dbTrip.flightData,
          hotelData: dbTrip.hotelData,
          itinerary: dbTrip.itinerary,
          itineraryMarkdown: dbTrip.itineraryMarkdown,
          errors: dbTrip.errors || [],
          createdAt: dbTrip.created_at || dbTrip.createdAt,
          completedAt: dbTrip.completedAt,
          durationMs: dbTrip.durationMs
        };
      }
    } catch (dbErr) {
      this.log.warn?.(`[PlannerAgent] DB getTrip failed: ${dbErr.message}`);
    }

    const trip = this.trips.get(tripId);
    if (!trip) return null;
    return this._formatTripResponse(trip);
  }

  /**
   * List all trips
   */
  async listTrips(limit = 20) {
    try {
      const dbList = await tripRepo.listTrips(limit);
      if (dbList && dbList.length > 0) {
        return {
          trips: dbList.map(t => ({
            tripId: t.id,
            prompt: t.prompt || this.trips.get(t.id)?.prompt || `Trip to ${t.destination}`,
            status: t.status,
            createdAt: t.created_at,
            destination: t.destination
          })),
          total: dbList.length
        };
      }
    } catch (dbErr) {
      this.log.warn?.(`[PlannerAgent] DB listTrips failed: ${dbErr.message}`);
    }

    const trips = Array.from(this.trips.values())
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, limit)
      .map(t => ({
        tripId: t.tripId,
        prompt: t.prompt,
        status: t.status,
        createdAt: t.createdAt,
        durationMs: t.durationMs,
        destination: t.travelParams?.destinationCity || t.travelParams?.destination
      }));

    return { trips, total: this.trips.size };
  }

  _formatTripResponse(trip) {
    return {
      success: trip.status === 'completed',
      tripId: trip.tripId,
      status: trip.status,
      prompt: trip.prompt,
      travelParams: trip.travelParams,
      flightData: trip.flightData ? {
        bestFlight: trip.flightData.bestFlight,
        reason: trip.flightData.reason,
        alternativeCount: trip.flightData.alternatives?.length || 0
      } : null,
      hotelData: trip.hotelData ? {
        bestHotel: trip.hotelData.bestHotel,
        reason: trip.hotelData.reason,
        alternativeCount: trip.hotelData.alternatives?.length || 0
      } : null,
      itinerary: trip.itinerary,
      itineraryMarkdown: trip.itineraryMarkdown,
      errors: trip.errors,
      createdAt: trip.createdAt,
      completedAt: trip.completedAt,
      durationMs: trip.durationMs,
      stepTimings: trip.stepTimings
    };
  }
}

module.exports = { TravelPlannerAgent };
