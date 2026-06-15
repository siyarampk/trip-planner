/**
 * End-to-End Test for the full Travel Planner workflow (SQLite version)
 */

// Mock the nlp parser and itinerary generator before server load
jest.mock('../../src/agents/nlpFlightParser', () => ({
  parseTravelRequest: jest.fn(),
  CITY_TO_AIRPORT: {},
  AIRPORT_TO_CITY: {}
}));

jest.mock('../../src/orchestration/itinerary-generator', () => ({
  generateItinerary: jest.fn()
}));

const request = require('supertest');
const express = require('express');
const http = require('http');
const server = require('../../src/server');
const {
  buildAgentCard,
  createExecutor,
  mountA2AAgent,
} = require('../../src/a2a/a2a-sdk-server');
const parser = require('../../src/agents/nlpFlightParser');
const generator = require('../../src/orchestration/itinerary-generator');

describe('End-to-End Travel Planner Workflow', () => {
  let flightMockServer;
  let hotelMockServer;

  beforeEach(() => {
    // Re-configure mocks before each test because Jest resetMocks clears them
    parser.parseTravelRequest.mockResolvedValue({
      params: {
        origin: 'DEL',
        destination: 'JAI',
        originCity: 'Delhi',
        destinationCity: 'Jaipur',
        departureDate: '2026-08-10',
        returnDate: '2026-08-12',
        adults: 2
      }
    });

    generator.generateItinerary.mockResolvedValue({
      itinerary: { tripSummary: 'E2E Trip Summary to Jaipur' },
      markdown: '# Trip to Jaipur\nDay 1: Attending Jaipur attractions.'
    });
  });

  beforeAll(async () => {
    // 1. Mock Flight agent as a spec-conformant A2A agent on port 3001
    const flightApp = express();
    flightApp.use(express.json());
    mountA2AAgent({
      app: flightApp,
      agentCard: buildAgentCard({
        name: 'Flight Specialist',
        description: 'Mock flight agent',
        url: 'http://localhost:3001/',
        skills: [{ id: 'search_flights', name: 'Search Flights', description: 'mock', tags: ['flights'] }],
      }),
      executor: createExecutor({
        summarize: (r) => `Best flight: ${r.bestFlight?.airline}`,
        runSearch: async (payload) => ({
          bestFlight: {
            airline: 'IndiGo',
            flightNumber: '6E534',
            origin: payload.origin,
            destination: payload.destination,
            departureTime: '09:30',
            arrivalTime: '11:40',
            duration: '2h 10m',
            stops: 0,
            price: '5200',
            currency: payload.currency || 'INR',
            bookingProvider: 'Google Flights',
          },
          alternatives: [],
          reason: 'Cheapest non-stop flight option',
        }),
      }),
    });
    flightMockServer = http.createServer(flightApp).listen(3001);

    // 2. Mock Hotel agent as a spec-conformant A2A agent on port 3002
    const hotelApp = express();
    hotelApp.use(express.json());
    mountA2AAgent({
      app: hotelApp,
      agentCard: buildAgentCard({
        name: 'Hotel Specialist',
        description: 'Mock hotel agent',
        url: 'http://localhost:3002/',
        skills: [{ id: 'search_hotels', name: 'Search Hotels', description: 'mock', tags: ['hotels'] }],
      }),
      executor: createExecutor({
        summarize: (r) => `Best hotel: ${r.bestHotel?.name}`,
        runSearch: async (payload) => ({
          bestHotel: {
            name: 'Taj Rambagh Palace',
            rating: 4.8,
            pricePerNight: '15000',
            currency: payload.currency || 'INR',
            address: 'Bhawani Singh Rd, Jaipur',
            amenities: ['Wifi', 'Pool', 'Spa', 'Bar'],
          },
          alternatives: [],
          reason: 'Highest rated exceptional property matching preferences',
        }),
      }),
    });
    hotelMockServer = http.createServer(hotelApp).listen(3002);

    // Give the A2A servers a moment to be ready for card resolution
    await new Promise((r) => setTimeout(r, 300));
  });

  afterAll(async () => {
    // Shutdown server
    if (server.close) {
      await new Promise(resolve => server.close(resolve));
    }
    // Shutdown mocks
    await new Promise(resolve => flightMockServer.close(resolve));
    await new Promise(resolve => hotelMockServer.close(resolve));
  });

  test('should create, run, poll and fetch completed trip details', async () => {
    // 1. Submit trip request
    const postRes = await request(server)
      .post('/api/trips')
      .send({ prompt: 'Delhi to Jaipur 10-12 August for 2 adults' })
      .expect(202);

    const tripId = postRes.body.tripId;
    expect(tripId).toBeDefined();

    // 2. Poll status until completed (timeout safety limit of 15 checks)
    let completed = false;
    let tripDetails = null;

    for (let i = 0; i < 25; i++) {
      await new Promise(r => setTimeout(r, 400));
      const getRes = await request(server)
        .get(`/api/trips/${tripId}`)
        .expect(200);

      tripDetails = getRes.body.trip;
      if (tripDetails && (tripDetails.status === 'completed' || tripDetails.status === 'failed')) {
        completed = true;
        break;
      }
    }

    expect(completed).toBe(true);
    expect(tripDetails.status).toBe('completed');
    expect(tripDetails.flightData.bestFlight.airline).toBe('IndiGo');
    expect(tripDetails.hotelData.bestHotel.name).toBe('Taj Rambagh Palace');
    expect(tripDetails.itineraryMarkdown).toContain('Trip to Jaipur');
  }, 20000);
});
