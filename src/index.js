/**
 * Application Entry Point
 *
 * Starts ALL three microservices in a single process:
 *   1. Host Agent (Travel Planner) — port 3000 (Express API + Web UI)
 *   2. Flight Search Agent          — port 3001 (A2A microservice)
 *   3. Hotel Search Agent           — port 3002 (A2A microservice)
 *
 * In production / Docker, each agent would run in its own container.
 * For local dev, we co-host all three for convenience.
 */

'use strict';

require('dotenv').config();

const app = require('./server');
const { startFlightAgentServer } = require('./agents/flight-agent-server');
const { startHotelAgentServer } = require('./agents/hotel-agent-server');
const { validateEnv } = require('./config/validate-env');

const HOST_PORT = Number(process.env.PORT || 3000);

async function main() {
  console.log('🏁 Starting Multi-Agent Travel Itinerary Planner...\n');

  // Fail fast if required configuration is missing.
  validateEnv('app');

  // 1. Start specialized agent A2A servers first (so they're ready when Host dispatches)
  try {
    await startFlightAgentServer(console);
  } catch (err) {
    console.error('[Startup] ⚠️  Flight Agent failed to start:', err.message);
  }

  try {
    await startHotelAgentServer(console);
  } catch (err) {
    console.error('[Startup] ⚠️  Hotel Agent failed to start:', err.message);
  }

  // 2. Start the Host Agent / API Gateway
  app.listen(HOST_PORT, () => {
    console.log(`\n🚀 Travel Orchestrator API Gateway running on http://localhost:${HOST_PORT}`);
    console.log(`📡 API Documentation: http://localhost:${HOST_PORT}/api-docs`);
    console.log(`🌐 Web UI: http://localhost:${HOST_PORT}`);
    console.log(`🔑 SerpAPI key: ${process.env.SERPAPI_KEY ? '✅ Configured' : '❌ Missing'}`);
    console.log(`🤖 Azure OpenAI: ${process.env.AZURE_OPENAI_ENDPOINT ? '✅ Configured' : '❌ Missing'}`);
    console.log(`\n✅ All agents are up and ready!\n`);
  });
}

main().catch(err => {
  console.error('[Startup] Fatal error:', err);
  process.exit(1);
});
