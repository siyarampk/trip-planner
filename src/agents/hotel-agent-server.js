/**
 * Hotel Search Agent — A2A Microservice Server (Google A2A compatible)
 *
 * Starts a standalone Express server on HOTEL_AGENT_PORT (default 3002) that
 * speaks the real A2A protocol via `@a2a-js/sdk`. External A2A tooling can:
 *   - Discover it:  GET  http://localhost:3002/.well-known/agent-card.json
 *   - Call it:      POST http://localhost:3002/   (JSON-RPC message/send)
 *
 * Internally the executor delegates to the existing HotelSearchAgent.search().
 */

'use strict';

require('dotenv').config();

const express = require('express');
const { HotelSearchAgent } = require('./HotelSearchAgent');
const { globalRegistry } = require('../a2a/agent-registry');
const { parseTravelRequest } = require('./nlpFlightParser');
const { validateEnv } = require('../config/validate-env');
const {
  buildAgentCard,
  createExecutor,
  mountA2AAgent,
} = require('../a2a/a2a-sdk-server');

const PORT = Number(process.env.HOTEL_AGENT_PORT || 3002);
const PUBLIC_URL =
  process.env.HOTEL_AGENT_ENDPOINT || `http://localhost:${PORT}`;
const AGENT_ID = 'hotel-agent';
const AGENT_NAME = 'Hotel Search Agent';

/** Human-readable one-line summary of a hotel search result. */
function summarizeHotels(result) {
  if (!result || result.status === 'ERROR') {
    return `Hotel search failed: ${result?.message || 'unknown error'}`;
  }
  if (result.status === 'NO_HOTELS_FOUND') {
    return 'No hotels found for the requested destination and dates.';
  }
  const b = result.bestHotel;
  if (!b) return 'Hotel search completed.';
  const alt = result.alternatives?.length || 0;
  return `Best hotel: ${b.name} — ${b.pricePerNight} ${b.currency || ''}/night, rating ${b.rating}. ${alt} alternative(s).`;
}

function buildHotelAgentCard(url) {
  return buildAgentCard({
    name: AGENT_NAME,
    description:
      'Searches, validates, ranks, and compares hotels via SerpAPI Google Hotels (with mock fallback). Accepts a natural-language trip request or a structured hotel-search payload.',
    url: url.endsWith('/') ? url : `${url}/`,
    skills: [
      {
        id: 'search_hotels',
        name: 'Search Hotels',
        description:
          'Find and rank hotels for a destination and date range. Returns the best option plus alternatives.',
        tags: ['hotels', 'travel', 'search'],
        examples: [
          'Hotels in Jaipur from 10 to 12 August 2026 for 2 guests',
          'Best rated hotel near Bombay city center next weekend',
        ],
        inputModes: ['text', 'application/json'],
        outputModes: ['text', 'application/json'],
      },
    ],
  });
}

async function startHotelAgentServer(log = console) {
  validateEnv('hotel');
  const app = express();
  app.use(express.json());

  const hotelAgent = new HotelSearchAgent({
    serpApiKey: process.env.SERPAPI_KEY,
    logger: log,
  });

  const executor = createExecutor({
    logger: log,
    summarize: summarizeHotels,
    // Natural-language A2A input → structured hotel params
    parsePrompt: async (text) => {
      const parsed = await parseTravelRequest(text, {
        endpoint: process.env.AZURE_OPENAI_ENDPOINT,
        apiKey: process.env.AZURE_OPENAI_API_KEY,
        deployment: process.env.AZURE_OPENAI_DEPLOYMENT,
        apiVersion: process.env.AZURE_OPENAI_API_VERSION,
      });
      if (parsed.error || parsed.missingFields) {
        throw new Error(parsed.message || parsed.error || 'Could not parse hotel request');
      }
      const p = parsed.params;
      const checkIn = p.departureDate;
      const checkOut =
        p.returnDate ||
        (() => {
          const d = new Date(p.departureDate);
          d.setDate(d.getDate() + 1);
          return d.toISOString().split('T')[0];
        })();
      return {
        destination: p.destinationCity || p.destination,
        checkIn,
        checkOut,
        guests: p.adults,
        currency: p.currency,
      };
    },
    runSearch: async (payload) => {
      log.info?.(`[HotelAgent] A2A searchHotels | destination=${payload.destination}`);
      return hotelAgent.search({
        destination: payload.destination,
        checkIn: payload.checkIn,
        checkOut: payload.checkOut,
        guests: payload.guests || 2,
        currency: payload.currency || 'INR',
        maxResults: payload.maxResults || 10,
      });
    },
  });

  mountA2AAgent({ app, agentCard: buildHotelAgentCard(PUBLIC_URL), executor });

  app.get('/health', (req, res) => {
    res.json({ agentId: AGENT_ID, status: 'active', port: PORT });
  });

  return new Promise((resolve) => {
    const server = app.listen(PORT, () => {
      log.info?.(`[HotelAgent] 🏨 A2A server on ${PUBLIC_URL}`);
      log.info?.(`[HotelAgent] 🪪  Agent Card: ${PUBLIC_URL}/.well-known/agent-card.json`);

      globalRegistry.register({
        agentId: AGENT_ID,
        name: AGENT_NAME,
        capabilities: ['searchHotels'],
        endpoint: PUBLIC_URL,
        healthCheckUrl: `${PUBLIC_URL}/health`,
        status: 'active',
      });

      resolve(server);
    });
  });
}

module.exports = { startHotelAgentServer, buildHotelAgentCard };

if (require.main === module) {
  startHotelAgentServer().catch((err) => {
    console.error('[HotelAgent] Failed to start:', err);
    process.exit(1);
  });
}
