/**
 * Flight Search Agent — A2A Microservice Server (Google A2A compatible)
 *
 * Starts a standalone Express server on FLIGHT_AGENT_PORT (default 3001) that
 * speaks the real A2A protocol via `@a2a-js/sdk`. External A2A tooling can:
 *   - Discover it:  GET  http://localhost:3001/.well-known/agent-card.json
 *   - Call it:      POST http://localhost:3001/   (JSON-RPC message/send)
 *
 * Internally the executor delegates to the existing FlightSearchAgent.search().
 */

'use strict';

require('dotenv').config();

const express = require('express');
const FlightSearchAgent = require('./FlightSearchAgent');
const { globalRegistry } = require('../a2a/agent-registry');
const { parseTravelRequest } = require('./nlpFlightParser');
const { validateEnv } = require('../config/validate-env');
const {
  buildAgentCard,
  createExecutor,
  mountA2AAgent,
} = require('../a2a/a2a-sdk-server');

const PORT = Number(process.env.FLIGHT_AGENT_PORT || 3001);
const PUBLIC_URL =
  process.env.FLIGHT_AGENT_ENDPOINT || `http://localhost:${PORT}`;
const AGENT_ID = 'flight-agent';
const AGENT_NAME = 'Flight Search Agent';

/** Human-readable one-line summary of a flight search result. */
function summarizeFlights(result) {
  if (!result || result.status === 'ERROR') {
    return `Flight search failed: ${result?.message || 'unknown error'}`;
  }
  if (result.status === 'NO_FLIGHTS_FOUND') {
    return 'No flights found for the requested route.';
  }
  const b = result.bestFlight;
  if (!b) return 'Flight search completed.';
  const alt = result.alternatives?.length || 0;
  return `Best flight: ${b.airline} ${b.flightNumber || ''} — ${b.price} ${b.currency} (${b.stops === 0 ? 'non-stop' : b.stops + ' stop(s)'}). ${alt} alternative(s).`;
}

function buildFlightAgentCard(url) {
  return buildAgentCard({
    name: AGENT_NAME,
    description:
      'Searches, validates, ranks, and compares flights via SerpAPI Google Flights. Accepts a natural-language trip request or a structured flight-search payload.',
    url: url.endsWith('/') ? url : `${url}/`,
    skills: [
      {
        id: 'search_flights',
        name: 'Search Flights',
        description:
          'Find and rank flights for a route and dates. Returns the best option plus alternatives.',
        tags: ['flights', 'travel', 'search'],
        examples: [
          'Find flights from Delhi to Jaipur on 10 August 2026 for 2 adults',
          'Cheapest non-stop DEL to BOM next Monday',
        ],
        inputModes: ['text', 'application/json'],
        outputModes: ['text', 'application/json'],
      },
    ],
  });
}

async function startFlightAgentServer(log = console) {
  validateEnv('flight');
  const app = express();
  app.use(express.json());

  const flightAgent = new FlightSearchAgent(process.env.SERPAPI_KEY, log);

  const executor = createExecutor({
    logger: log,
    summarize: summarizeFlights,
    // Natural-language A2A input → structured flight params
    parsePrompt: async (text) => {
      const parsed = await parseTravelRequest(text, {
        endpoint: process.env.AZURE_OPENAI_ENDPOINT,
        apiKey: process.env.AZURE_OPENAI_API_KEY,
        deployment: process.env.AZURE_OPENAI_DEPLOYMENT,
        apiVersion: process.env.AZURE_OPENAI_API_VERSION,
      });
      if (parsed.error || parsed.missingFields) {
        throw new Error(parsed.message || parsed.error || 'Could not parse flight request');
      }
      const p = parsed.params;
      return {
        origin: p.origin,
        destination: p.destination,
        departureDate: p.departureDate,
        returnDate: p.returnDate,
        tripType: p.tripType,
        adults: p.adults,
        cabinClass: p.cabinClass,
        currency: p.currency,
      };
    },
    runSearch: async (payload) => {
      log.info?.(`[FlightAgent] A2A searchFlights | ${payload.origin} → ${payload.destination}`);
      return flightAgent.search({
        origin: payload.origin,
        destination: payload.destination,
        departureDate: payload.departureDate,
        returnDate: payload.returnDate,
        tripType: payload.tripType || (payload.returnDate ? 'round_trip' : 'one_way'),
        adults: payload.adults || 2,
        cabinClass: payload.cabinClass || 'economy',
        currency: payload.currency || 'INR',
      });
    },
  });

  mountA2AAgent({ app, agentCard: buildFlightAgentCard(PUBLIC_URL), executor });

  // Simple root health (A2A card lives at /.well-known/agent-card.json)
  app.get('/health', (req, res) => {
    res.json({ agentId: AGENT_ID, status: 'active', port: PORT });
  });

  return new Promise((resolve) => {
    const server = app.listen(PORT, () => {
      log.info?.(`[FlightAgent] ✈️  A2A server on ${PUBLIC_URL}`);
      log.info?.(`[FlightAgent] 🪪  Agent Card: ${PUBLIC_URL}/.well-known/agent-card.json`);

      globalRegistry.register({
        agentId: AGENT_ID,
        name: AGENT_NAME,
        capabilities: ['searchFlights'],
        endpoint: PUBLIC_URL,
        healthCheckUrl: `${PUBLIC_URL}/health`,
        status: 'active',
      });

      resolve(server);
    });
  });
}

module.exports = { startFlightAgentServer, buildFlightAgentCard };

if (require.main === module) {
  startFlightAgentServer().catch((err) => {
    console.error('[FlightAgent] Failed to start:', err);
    process.exit(1);
  });
}
