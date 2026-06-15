/**
 * A2A Protocol - Agent Registry
 *
 * Manages agent registration, discovery, metadata, and health status.
 * Provides a centralized registry for all agents in the system.
 */

const { v4: uuidv4 } = require('uuid');

class AgentRegistry {
  constructor() {
    /** @type {Map<string, AgentMetadata>} */
    this.agents = new Map();
    /** @type {Map<string, number>} agentId -> last heartbeat timestamp */
    this.heartbeats = new Map();
    this.heartbeatIntervalMs = 30000; // 30s
  }

  /**
   * Register a new agent
   * @param {Object} agentInfo
   * @returns {AgentMetadata}
   */
  register({ agentId, name, description, capabilities, endpoint, version, tags, healthCheckUrl }) {
    if (!agentId || !name || !endpoint) {
      throw new Error('agentId, name, and endpoint are required for registration');
    }

    const metadata = {
      agentId,
      name,
      description: description || '',
      capabilities: capabilities || [],
      endpoint,
      version: version || '1.0.0',
      tags: tags || [],
      status: 'active',
      registeredAt: new Date().toISOString(),
      lastHeartbeat: new Date().toISOString(),
      healthCheckUrl: healthCheckUrl || `${endpoint}/health`
    };

    this.agents.set(agentId, metadata);
    this.heartbeats.set(agentId, Date.now());

    return metadata;
  }

  /**
   * Unregister an agent
   */
  unregister(agentId) {
    this.agents.delete(agentId);
    this.heartbeats.delete(agentId);
  }

  /**
   * Get agent metadata by ID
   */
  getAgent(agentId) {
    return this.agents.get(agentId) || null;
  }

  /**
   * Discover agents by capability
   */
  discoverByCapability(capability) {
    const result = [];
    for (const [, agent] of this.agents) {
      if (agent.status === 'active' && agent.capabilities.includes(capability)) {
        result.push(agent);
      }
    }
    return result;
  }

  /**
   * Discover agents by tag
   */
  discoverByTag(tag) {
    const result = [];
    for (const [, agent] of this.agents) {
      if (agent.status === 'active' && agent.tags.includes(tag)) {
        result.push(agent);
      }
    }
    return result;
  }

  /**
   * Get all registered agents
   */
  getAllAgents() {
    return Array.from(this.agents.values());
  }

  /**
   * Get all active agents
   */
  getActiveAgents() {
    return this.getAllAgents().filter(a => a.status === 'active');
  }

  /**
   * Update agent heartbeat
   */
  heartbeat(agentId) {
    const agent = this.agents.get(agentId);
    if (agent) {
      agent.lastHeartbeat = new Date().toISOString();
      agent.status = 'active';
      this.heartbeats.set(agentId, Date.now());
    }
  }

  /**
   * Mark stale agents as inactive
   */
  checkHealthAll() {
    const now = Date.now();
    for (const [agentId, lastBeat] of this.heartbeats) {
      if (now - lastBeat > this.heartbeatIntervalMs * 3) {
        const agent = this.agents.get(agentId);
        if (agent) {
          agent.status = 'inactive';
        }
      }
    }
  }

  /**
   * Update agent status
   */
  updateStatus(agentId, status) {
    const agent = this.agents.get(agentId);
    if (agent) {
      agent.status = status;
    }
  }

  /**
   * Get registry summary
   */
  getSummary() {
    const all = this.getAllAgents();
    return {
      totalAgents: all.length,
      activeAgents: all.filter(a => a.status === 'active').length,
      inactiveAgents: all.filter(a => a.status === 'inactive').length,
      agents: all.map(a => ({
        agentId: a.agentId,
        name: a.name,
        status: a.status,
        capabilities: a.capabilities,
        endpoint: a.endpoint
      }))
    };
  }
}

// Singleton registry
const globalRegistry = new AgentRegistry();

module.exports = { AgentRegistry, globalRegistry };
