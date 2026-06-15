/**
 * Integration test for the Express REST API Layer
 */

const request = require('supertest');
const server = require('../../src/server');

describe('REST API Layer Integration Tests', () => {
  // Gracefully close any server socket/pool if needed
  afterAll(async () => {
    // If server starts listening inside server.js, close it here
    if (server.close) {
      await new Promise(resolve => server.close(resolve));
    }
  });

  test('GET /api/health should return ok health status', async () => {
    const res = await request(server)
      .get('/api/health')
      .expect(200);

    expect(res.body.status).toBeDefined();
    expect(res.body.services).toBeDefined();
  });

  test('GET /api/agents should return agents registry summary', async () => {
    const res = await request(server)
      .get('/api/agents')
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.totalAgents).toBeDefined();
    expect(res.body.agents).toBeInstanceOf(Array);
  });

  test('GET /api/tasks should return task tracking list', async () => {
    const res = await request(server)
      .get('/api/tasks')
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.summary).toBeDefined();
    expect(res.body.tasks).toBeInstanceOf(Array);
  });

  test('POST /api/trips should reject empty/invalid prompts', async () => {
    await request(server)
      .post('/api/trips')
      .send({ prompt: ' ' })
      .expect(400);
  });

  test('POST /api/trips should accept a valid prompt and return 202', async () => {
    const res = await request(server)
      .post('/api/trips')
      .send({ prompt: 'Create an itinerary for my trip from Delhi to Jaipur from 10 August 2026 to 12 August 2026 for 2 adults.' })
      .expect(202);

    expect(res.body.success).toBe(true);
    expect(res.body.tripId).toBeDefined();
    expect(res.body.status).toBe('processing');
  });
});
