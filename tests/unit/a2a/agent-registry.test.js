/**
 * Unit test for Agent Registry discovery and status updates
 */

const { AgentRegistry } = require('../../../src/a2a/agent-registry');

describe('Agent Registry Unit Tests', () => {
  let registry;

  beforeEach(() => {
    registry = new AgentRegistry();
  });

  test('should register and discover agents', () => {
    registry.register({
      agentId: 'test-agent-1',
      name: 'Test Agent One',
      capabilities: ['searchStuff'],
      endpoint: 'http://localhost:9999'
    });

    const agent = registry.getAgent('test-agent-1');
    expect(agent).not.toBeNull();
    expect(agent.name).toBe('Test Agent One');

    const discovered = registry.discoverByCapability('searchStuff');
    expect(discovered.length).toBe(1);
    expect(discovered[0].agentId).toBe('test-agent-1');
  });

  test('should update agent status and heartbeats', () => {
    registry.register({
      agentId: 'test-agent-2',
      name: 'Test Agent Two',
      capabilities: ['searchStuff'],
      endpoint: 'http://localhost:9998'
    });

    registry.updateStatus('test-agent-2', 'inactive');
    expect(registry.getAgent('test-agent-2').status).toBe('inactive');

    registry.heartbeat('test-agent-2');
    expect(registry.getAgent('test-agent-2').status).toBe('active');
  });
});
