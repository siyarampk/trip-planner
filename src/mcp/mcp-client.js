/**
 * MCP Client
 *
 * Real Model Context Protocol client (`@modelcontextprotocol/sdk`). Spawns an
 * MCP server as a child process over stdio and invokes its tools.
 *
 * The public `callTool(name, args)` interface returns
 * `{ success, toolName, result, durationMs }` so agents are transport-agnostic.
 * The connection is established lazily on first use and reused thereafter.
 */

'use strict';

const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StdioClientTransport } = require('@modelcontextprotocol/sdk/client/stdio.js');

class MCPClient {
  /**
   * @param {Object} opts
   * @param {string} opts.serverScript - Absolute path to the MCP server script to spawn
   * @param {string} opts.serverName - Human-readable server name
   * @param {Object} [opts.env] - Extra env vars for the spawned server (e.g. SERPAPI_KEY)
   * @param {Object} [opts.logger]
   */
  constructor({ serverScript, serverName, env, logger }) {
    this.serverScript = serverScript;
    this.serverName = serverName || 'mcp';
    this.env = env || {};
    this.log = logger || console;

    this._client = null;
    this._connecting = null;
  }

  /** Establish (or reuse) the stdio connection to the MCP server process. */
  async _connect() {
    if (this._client) return this._client;
    if (this._connecting) return this._connecting;

    this._connecting = (async () => {
      const transport = new StdioClientTransport({
        command: process.execPath, // node
        args: [this.serverScript],
        env: { ...process.env, ...this.env },
      });

      const client = new Client(
        { name: `${this.serverName}-client`, version: '2.0.0' },
        { capabilities: {} }
      );

      await client.connect(transport);
      this._client = client;
      this.log.info?.(`[MCPClient:${this.serverName}] Connected via stdio`);
      return client;
    })();

    try {
      return await this._connecting;
    } finally {
      this._connecting = null;
    }
  }

  /** List available tools from the MCP server. */
  async listTools() {
    const client = await this._connect();
    const { tools } = await client.listTools();
    return tools;
  }

  /**
   * Invoke a tool on the MCP server.
   *
   * @param {string} toolName
   * @param {Object} [args]
   * @returns {Promise<{success, toolName, result?, error?, durationMs}>}
   */
  async callTool(toolName, args = {}) {
    const startTime = Date.now();
    this.log.info?.(`[MCPClient:${this.serverName}] Invoking tool: ${toolName}`);

    try {
      const client = await this._connect();
      const response = await client.callTool({ name: toolName, arguments: args });
      const durationMs = Date.now() - startTime;

      if (response.isError) {
        const text = response.content?.[0]?.text || 'MCP tool returned an error';
        throw new Error(text);
      }

      // Tools serialize their JSON result into a single text content block.
      const textBlock = (response.content || []).find((c) => c.type === 'text');
      const result = textBlock ? JSON.parse(textBlock.text) : null;

      this.log.info?.(`[MCPClient:${this.serverName}] ✅ ${toolName} in ${durationMs}ms`);
      return { success: true, toolName, result, durationMs };
    } catch (err) {
      const durationMs = Date.now() - startTime;
      this.log.error?.(`[MCPClient:${this.serverName}] ❌ ${toolName} failed in ${durationMs}ms: ${err.message}`);
      // Drop the connection so the next call re-spawns cleanly.
      await this.close().catch(() => {});
      return { success: false, toolName, error: err.message, durationMs };
    }
  }

  /** Close the connection and terminate the server process. */
  async close() {
    if (this._client) {
      const client = this._client;
      this._client = null;
      await client.close();
    }
  }
}

module.exports = { MCPClient };
