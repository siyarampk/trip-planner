/**
 * Unit test for LangGraph Travel Orchestration Workflow
 */

// Mock the nlp parser before importing travel-graph
jest.mock('../../../src/agents/nlpFlightParser', () => ({
  parseTravelRequest: jest.fn(),
  CITY_TO_AIRPORT: {},
  AIRPORT_TO_CITY: {}
}));

// Mock the itinerary generator
jest.mock('../../../src/orchestration/itinerary-generator', () => ({
  generateItinerary: jest.fn()
}));

const { TravelGraph } = require('../../../src/orchestration/travel-graph');
const parser = require('../../../src/agents/nlpFlightParser');
const generator = require('../../../src/orchestration/itinerary-generator');

describe('Travel LangGraph Workflow Unit Tests', () => {
  let graph;

  beforeEach(() => {
    jest.clearAllMocks();

    graph = new TravelGraph({
      azureConfig: {
        azureOpenAIEndpoint: 'http://test-endpoint',
        azureOpenAIApiKey: 'test-key',
        azureOpenAIDeployment: 'gpt-4o'
      },
      agentEndpoints: {
        flightAgent: 'http://flight-agent',
        hotelAgent: 'http://hotel-agent'
      },
      hostAgentId: 'test-host',
      logger: { info: jest.fn(), error: jest.fn(), warn: jest.fn() }
    });

    // Mock search methods inside graph
    graph._searchFlights = jest.fn().mockResolvedValue({
      bestFlight: { airline: 'Air India', price: '5000', currency: 'INR' },
      alternatives: []
    });
    
    graph._searchHotels = jest.fn().mockResolvedValue({
      bestHotel: { name: 'Hotel Taj', pricePerNight: 8000, currency: 'INR' },
      alternatives: []
    });
  });

  test('should handle validation stage for empty prompts', async () => {
    const result = await graph.execute('');
    expect(result.status).toBe('failed');
    expect(result.errors[0].message).toContain('Empty or invalid');
  });

  test('should run full workflow successfully on mock parser returns', async () => {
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
      itinerary: { tripSummary: 'Jaipur trip summary' },
      markdown: '# Trip to Jaipur'
    });

    const finalState = await graph.execute('Plan a trip DEL to JAI on Aug 10 for 2 adults');
    
    expect(finalState.status).toBe('completed');
    expect(finalState.flightResults.bestFlight.airline).toBe('Air India');
    expect(finalState.hotelResults.bestHotel.name).toBe('Hotel Taj');
    expect(finalState.itineraryMarkdown).toBe('# Trip to Jaipur');
  });
});
