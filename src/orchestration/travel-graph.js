/**
 * LangGraph — Travel Planning Workflow
 *
 * Orchestrates the multi-agent pipeline as a real LangGraph `StateGraph`:
 *
 *   START → intentParsing → ┬→ flightSearch ┐
 *                           └→ hotelSearch  ┴→ aggregation → itinerary → END
 *
 * `flightSearch` and `hotelSearch` are parallel branches (fan-out from
 * intentParsing, fan-in to aggregation). Each search node delegates to a
 * specialized agent over the A2A protocol. The workflow degrades gracefully:
 * if one search fails the itinerary is still generated from the other.
 */

'use strict';

const { v4: uuidv4 } = require('uuid');
const { StateGraph, START, END } = require('@langchain/langgraph');
const { TravelState } = require('./graph-state');
const { generateItinerary } = require('./itinerary-generator');
const { parseTravelRequest } = require('../agents/nlpFlightParser');
const { A2AClient } = require('../a2a/a2a-client');
const { globalTaskTracker } = require('../a2a/task-tracker');

class TravelGraph {
  /**
   * @param {Object} opts
   * @param {Object} opts.azureConfig - Azure OpenAI config
   * @param {Object} opts.agentEndpoints - { flightAgent, hotelAgent }
   * @param {string} [opts.hostAgentId]
   * @param {Object} [opts.logger]
   */
  constructor({ azureConfig, agentEndpoints, hostAgentId = 'planner-agent', logger }) {
    this.azureConfig = azureConfig;
    this.agentEndpoints = agentEndpoints;
    this.hostAgentId = hostAgentId;
    this.log = logger || console;

    this.a2aClient = new A2AClient({ sourceAgentId: hostAgentId, logger: this.log });

    this.compiled = this._buildGraph();
  }

  _buildGraph() {
    const graph = new StateGraph(TravelState)
      .addNode('intentParsing', this._nodeIntentParsing.bind(this))

      // No `{ ends: [...] }` here; we will wire reachability via explicit edges below.
      .addNode('flightSearch', this._nodeFlightSearch.bind(this))
      .addNode('hotelSearch', this._nodeHotelSearch.bind(this))

      .addNode('aggregation', this._nodeAggregation.bind(this))
      .addNode('buildItinerary', this._nodeItinerary.bind(this))

      .addEdge(START, 'intentParsing')

      // Route:
      // - if parsing failed => go directly to aggregation
      // - if parsing succeeded => start flightSearch, then chain into hotelSearch, then aggregation
      .addConditionalEdges(
        'intentParsing',
        this._afterParsing.bind(this),
        {
          search: 'flightSearch',
          end: 'aggregation',
        }
      )

      .addEdge('flightSearch', 'hotelSearch')
      .addEdge('hotelSearch', 'aggregation')

      .addEdge('aggregation', 'buildItinerary')
      .addEdge('buildItinerary', END);



    return graph.compile();
  }

  /**
   * Execute the full workflow.
   * @param {string} userPrompt
   * @param {string} [requestId]
   * @returns {Promise<Object>} final state
   */
  async execute(userPrompt, requestId) {
    const reqId = requestId || uuidv4();

    if (!userPrompt || typeof userPrompt !== 'string' || !userPrompt.trim()) {
      return {
        status: 'failed',
        requestId: reqId,
        errors: [{ node: 'userInput', message: 'Empty or invalid user prompt' }],
        flightResults: null,
        hotelResults: null,
        itinerary: null,
        itineraryMarkdown: null,
        stepTimings: {}
      };
    }

    this.log.info?.(`[TravelGraph] Starting workflow | requestId=${reqId}`);
    const startedAt = Date.now();

    const finalState = await this.compiled.invoke({
      userPrompt,
      requestId: reqId
    });

    const totalMs = Date.now() - startedAt;
    this.log.info?.(`[TravelGraph] Workflow ${finalState.status} | Total: ${totalMs}ms`);

    return finalState;
  }

  // ─── Routing ──────────────────────────────

  _afterParsing(state) {
    return state.status === 'failed' ? 'end' : 'search';
  }

  // ─── Nodes ────────────────────────────────

  async _nodeIntentParsing(state) {
    const start = Date.now();
    const result = await parseTravelRequest(state.userPrompt, this.azureConfig);

    if (result.error || result.missingFields) {
      const message = result.message || result.error || 'Failed to parse request';
      return {
        status: 'failed',
        errors: [{ node: 'intentParsing', message, missingFields: result.missingFields }],
        stepTimings: { intentParsing: Date.now() - start }
      };
    }

    this.log.info?.(`[TravelGraph] Parsed: ${result.params.originCity} → ${result.params.destinationCity}`);
    return {
      travelParams: result.params,
      status: 'searching',
      stepTimings: { intentParsing: Date.now() - start }
    };
  }

  async _nodeFlightSearch(state) {
    const start = Date.now();
    const correlationId = uuidv4();
    const task = globalTaskTracker.createTask({
      correlationId,
      agentId: 'flight-agent',
      action: 'searchFlights',
      payload: { origin: state.travelParams.origin, destination: state.travelParams.destination }
    });
    globalTaskTracker.startTask(task.taskId);

    try {
      const flightResults = await this._searchFlights(state.travelParams, correlationId);
      globalTaskTracker.completeTask(task.taskId, flightResults);
      return { flightResults, stepTimings: { flightSearch: Date.now() - start } };
    } catch (err) {
      globalTaskTracker.failTask(task.taskId, err.message);
      this.log.error?.(`[TravelGraph] Flight search failed: ${err.message}`);
      return { flightError: err.message, stepTimings: { flightSearch: Date.now() - start } };
    }
  }

  async _nodeHotelSearch(state) {
    const start = Date.now();
    const correlationId = uuidv4();
    const task = globalTaskTracker.createTask({
      correlationId,
      agentId: 'hotel-agent',
      action: 'searchHotels',
      payload: { destination: state.travelParams.destinationCity || state.travelParams.destination }
    });
    globalTaskTracker.startTask(task.taskId);

    try {
      const hotelResults = await this._searchHotels(state.travelParams, correlationId);
      globalTaskTracker.completeTask(task.taskId, hotelResults);
      return { hotelResults, stepTimings: { hotelSearch: Date.now() - start } };
    } catch (err) {
      globalTaskTracker.failTask(task.taskId, err.message);
      this.log.error?.(`[TravelGraph] Hotel search failed: ${err.message}`);
      return { hotelError: err.message, stepTimings: { hotelSearch: Date.now() - start } };
    }
  }

  async _nodeAggregation(state) {
    const warnings = [];
    if (!state.flightResults?.bestFlight) warnings.push('No flight data — itinerary uses hotel data only');
    if (!state.hotelResults?.bestHotel) warnings.push('No hotel data — itinerary uses flight data only');

    if (!state.flightResults && !state.hotelResults) {
      return {
        status: 'failed',
        errors: [{ node: 'aggregation', message: 'Both flight and hotel searches failed' }]
      };
    }

    return {
      aggregatedData: {
        travelParams: state.travelParams,
        flights: state.flightResults,
        hotels: state.hotelResults,
        warnings
      },
      status: 'aggregated'
    };
  }

  async _nodeItinerary(state) {
    const start = Date.now();
    if (state.status === 'failed') {
      return { stepTimings: { itinerary: Date.now() - start } };
    }

    try {
      const { itinerary, markdown } = await generateItinerary({
        travelParams: state.travelParams,
        flightData: state.flightResults,
        hotelData: state.hotelResults,
        azureConfig: this.azureConfig,
        logger: this.log
      });
      return {
        itinerary,
        itineraryMarkdown: markdown,
        status: 'completed',
        stepTimings: { itinerary: Date.now() - start }
      };
    } catch (err) {
      return {
        status: 'failed',
        errors: [{ node: 'itinerary', message: err.message }],
        stepTimings: { itinerary: Date.now() - start }
      };
    }
  }

  // ─── A2A dispatch (overridable in tests) ──

  async _searchFlights(params, correlationId) {
    const response = await this.a2aClient.sendMessage({
      targetAgentId: 'flight-agent',
      targetEndpoint: this.agentEndpoints.flightAgent,
      action: 'searchFlights',
      payload: {
        origin: params.origin,
        destination: params.destination,
        departureDate: params.departureDate,
        returnDate: params.returnDate,
        tripType: params.tripType,
        adults: params.adults,
        cabinClass: params.cabinClass,
        currency: params.currency
      },
      correlationId
    });
    return response.result;
  }

  async _searchHotels(params, correlationId) {
    const checkIn = params.departureDate;
    const checkOut = params.returnDate || (() => {
      const d = new Date(params.departureDate);
      d.setDate(d.getDate() + 1);
      return d.toISOString().split('T')[0];
    })();

    const response = await this.a2aClient.sendMessage({
      targetAgentId: 'hotel-agent',
      targetEndpoint: this.agentEndpoints.hotelAgent,
      action: 'searchHotels',
      payload: {
        destination: params.destinationCity || params.destination,
        checkIn,
        checkOut,
        guests: params.adults,
        currency: params.currency
      },
      correlationId
    });
    return response.result;
  }
}

module.exports = { TravelGraph };
