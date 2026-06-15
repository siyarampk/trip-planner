'use strict';

/**
 * Flight Search Agent — Validation & Ranking Tests
 *
 * The agent talks to the Flight MCP server through MCPClient. We mock MCPClient
 * so the tests exercise the agent's validation + ranking logic deterministically
 * without spawning a child process or hitting the network.
 */

const { MCPClient } = require('../src/mcp/mcp-client');
const FlightSearchAgent = require('../src/agents/FlightSearchAgent');

jest.mock('../src/mcp/mcp-client');

describe('FlightSearchAgent — Input Validation', () => {
  let agent;

  beforeEach(() => {
    MCPClient.mockClear();
    agent = new FlightSearchAgent('test_api_key');
  });

  test('should return MISSING_REQUIRED_FIELDS when destination and departureDate are absent (one-way)', async () => {
    const result = await agent.search({ tripType: 'one_way', origin: 'DEL' });
    expect(result.status).toBe('MISSING_REQUIRED_FIELDS');
    expect(result.message).toMatch(/destination/);
    expect(result.message).toMatch(/departureDate/);
  });

  test('should return MISSING_REQUIRED_FIELDS when returnDate is absent (round-trip)', async () => {
    const result = await agent.search({
      tripType: 'round_trip',
      origin: 'DEL',
      destination: 'BOM',
      departureDate: '2026-07-15'
    });
    expect(result.status).toBe('MISSING_REQUIRED_FIELDS');
    expect(result.message).toMatch(/returnDate/);
  });

  test('should return INVALID_INPUT when departure date is in the past', async () => {
    const result = await agent.search({
      tripType: 'one_way',
      origin: 'DEL',
      destination: 'BOM',
      departureDate: '2020-01-01'
    });
    expect(result.status).toBe('INVALID_INPUT');
    expect(result.message).toMatch(/must be in the future/i);
  });

  test('should return INVALID_INPUT for non-3-letter airport code', async () => {
    const result = await agent.search({
      tripType: 'one_way',
      origin: 'DELHI',
      destination: 'BOM',
      departureDate: '2026-07-15'
    });
    expect(result.status).toBe('INVALID_INPUT');
    expect(result.message).toMatch(/Origin airport code/i);
  });

  test('should return INVALID_INPUT when origin and destination are identical', async () => {
    const result = await agent.search({
      tripType: 'one_way',
      origin: 'DEL',
      destination: 'del',
      departureDate: '2026-07-15'
    });
    expect(result.status).toBe('INVALID_INPUT');
    expect(result.message).toMatch(/cannot be identical/i);
  });
});

describe('FlightSearchAgent — Flight Ranking', () => {
  let agent;
  let callTool;

  // MCP server returns flights already mapped to the agent's expected shape.
  const mcpFlights = [
    { airline: 'Air India', flightNumber: 'AI101', departureAirport: 'DEL', arrivalAirport: 'BOM', departureTime: '05:30', arrivalTime: '07:40', duration: '2h 10m', durationMinutes: 130, stops: 0, price: 5200, currency: 'INR', bookingProvider: 'Google Flights' },
    { airline: 'IndiGo', flightNumber: '6E534', departureAirport: 'DEL', arrivalAirport: 'BOM', departureTime: '09:30', arrivalTime: '11:40', duration: '2h 10m', durationMinutes: 130, stops: 0, price: 5200, currency: 'INR', bookingProvider: 'Google Flights' },
    { airline: 'SpiceJet', flightNumber: 'SG201', departureAirport: 'DEL', arrivalAirport: 'BOM', departureTime: '10:30', arrivalTime: '13:00', duration: '2h 30m', durationMinutes: 150, stops: 0, price: 5200, currency: 'INR', bookingProvider: 'Google Flights' },
    { airline: 'Vistara', flightNumber: 'UK801', departureAirport: 'DEL', arrivalAirport: 'BOM', departureTime: '08:30', arrivalTime: '11:00', duration: '2h 30m', durationMinutes: 150, stops: 1, price: 5200, currency: 'INR', bookingProvider: 'Google Flights' },
    { airline: 'GoAir', flightNumber: 'G8303', departureAirport: 'DEL', arrivalAirport: 'BOM', departureTime: '12:30', arrivalTime: '14:40', duration: '2h 10m', durationMinutes: 130, stops: 0, price: 5800, currency: 'INR', bookingProvider: 'Google Flights' }
  ];

  beforeEach(() => {
    MCPClient.mockClear();
    callTool = jest.fn().mockResolvedValue({
      success: true,
      result: { flights: mcpFlights, totalResults: mcpFlights.length }
    });
    MCPClient.mockImplementation(() => ({ callTool }));
    agent = new FlightSearchAgent('test_api_key');
  });

  test('should select IndiGo as best flight (preferred window, direct, shortest)', async () => {
    const result = await agent.search({
      tripType: 'one_way',
      origin: 'DEL',
      destination: 'BOM',
      departureDate: '2026-07-15',
      currency: 'INR'
    });

    expect(result.tripType).toBe('one_way');
    expect(result.bestFlight).toBeDefined();
    expect(result.reason).toBeDefined();
    expect(Array.isArray(result.alternatives)).toBe(true);
    expect(result.bestFlight.airline).toBe('IndiGo');
    expect(result.bestFlight.flightNumber).toBe('6E534');
    expect(result.bestFlight.price).toBe('5200');
    expect(result.bestFlight.currency).toBe('INR');
  });

  test('should return NO_FLIGHTS_FOUND when MCP returns no flights', async () => {
    callTool.mockResolvedValue({ success: true, result: { flights: [] } });

    const result = await agent.search({
      tripType: 'one_way',
      origin: 'DEL',
      destination: 'BOM',
      departureDate: '2026-07-15',
      currency: 'INR'
    });

    expect(result.status).toBe('NO_FLIGHTS_FOUND');
    expect(result.message).toBe('No flights available for the requested route.');
  });
});
