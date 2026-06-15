/**
 * A2A Protocol - Client (Google A2A compatible)
 *
 * Inter-agent client that speaks the real A2A protocol via `@a2a-js/sdk`.
 * It discovers each target agent through its Agent Card
 * (`/.well-known/agent-card.json`) and calls it with `message/send`.
 *
 * The public `sendMessage()` interface is preserved so existing callers
 * (e.g. TravelGraph) are unchanged: they pass { targetAgentId, targetEndpoint,
 * action, payload, correlationId } and receive { status, result, ... }.
 *
 * The structured `payload` is sent as an A2A DataPart; the agent's structured
 * result is read back from the returned Task's artifact DataPart.
 */

const { v4: uuidv4 } = require('uuid');
const { A2AClient: SdkA2AClient } = require('@a2a-js/sdk/client');
const { A2A_STATUS } = require('./message-schema');

class A2AClient {
  /**
   * @param {Object} opts
   * @param {string} opts.sourceAgentId
   * @param {number} [opts.timeoutMs]
   * @param {number} [opts.maxRetries]
   * @param {Object} [opts.logger]
   */
  constructor({ sourceAgentId, timeoutMs = 30000, maxRetries = 3, logger }) {
    this.sourceAgentId = sourceAgentId;
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
    this.log = logger || console;

    /** @type {Map<string, import('@a2a-js/sdk/client').A2AClient>} endpoint -> SDK client */
    this._clients = new Map();
  }

  async _clientFor(endpoint) {
    const base = endpoint.replace(/\/+$/, '');
    if (this._clients.has(base)) return this._clients.get(base);

    const cardUrl = `${base}/.well-known/agent-card.json`;
    const client = await SdkA2AClient.fromCardUrl(cardUrl);
    this._clients.set(base, client);
    return client;
  }

  /**
   * Send an A2A message to a target agent and await its result.
   *
   * @param {Object} opts
   * @param {string} opts.targetAgentId
   * @param {string} opts.targetEndpoint
   * @param {string} opts.action
   * @param {Object} opts.payload
   * @param {string} [opts.correlationId]
   * @returns {Promise<{messageId, correlationId, status, result, durationMs}>}
   */
  async sendMessage({ targetAgentId, targetEndpoint, action, payload, correlationId }) {
    const corrId = correlationId || uuidv4();
    const messageId = uuidv4();
    const maxAttempts = this.maxRetries + 1;
    let lastError;

    this.log.info?.(`[A2A] ➡️  ${this.sourceAgentId} → ${targetAgentId} | action=${action} | corrId=${corrId}`);

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const startTime = Date.now();
      try {
        const client = await this._clientFor(targetEndpoint);

        const message = {
          kind: 'message',
          messageId,
          role: 'user',
          parts: [
            // Structured payload as a DataPart (agents read this directly)
            { kind: 'data', data: { action, ...payload } },
          ],
          metadata: { action, correlationId: corrId, sourceAgent: this.sourceAgentId },
        };

        const rawResponse = await client.sendMessage({ message });
        const durationMs = Date.now() - startTime;

        // The SDK returns a JSON-RPC envelope { id, jsonrpc, result|error }.
        if (rawResponse?.error) {
          const err = new Error(rawResponse.error.message || 'A2A RPC error');
          err.code = rawResponse.error.code;
          throw err;
        }
        const response = rawResponse?.result ?? rawResponse;

        const { result, taskState } = this._extractResult(response);

        if (taskState === 'failed') {
          const err = new Error(this._extractErrorText(response) || 'Agent task failed');
          err.retryable = false;
          throw err;
        }

        this.log.info?.(`[A2A] ✅ ${targetAgentId} → ${this.sourceAgentId} | state=${taskState} | ${durationMs}ms`);

        return {
          messageId,
          correlationId: corrId,
          status: A2A_STATUS.COMPLETED,
          result,
          durationMs,
        };
      } catch (err) {
        lastError = err;
        const retriable =
          err.code === 'ECONNREFUSED' ||
          err.code === 'ENOTFOUND' ||
          err.code === 'ETIMEDOUT' ||
          err.code === 'ECONNRESET' ||
          err.retryable;

        if (retriable && attempt < maxAttempts) {
          const backoffMs = Math.min(1000 * Math.pow(2, attempt - 1), 8000);
          this.log.warn?.(`[A2A] ⚠️  ${err.code || err.message} from ${targetAgentId}, attempt ${attempt}/${maxAttempts}, backing off ${backoffMs}ms`);
          // Drop any cached client so we re-resolve the card on retry
          this._clients.delete(targetEndpoint.replace(/\/+$/, ''));
          await this._sleep(backoffMs);
          continue;
        }

        this.log.error?.(`[A2A] ❌ Failed to reach ${targetAgentId} after ${attempt} attempt(s): ${err.message}`);
        break;
      }
    }

    throw lastError || new Error(`Failed to communicate with agent ${targetAgentId}`);
  }

  /**
   * Pull the structured result + terminal state out of an A2A send response.
   * The response may be a Message or a Task; we look for a DataPart in the
   * Task's artifacts (preferred) and the final TaskStatus state.
   */
  _extractResult(response) {
    // Direct Message reply (rare for our agents)
    if (response?.kind === 'message') {
      const dataPart = (response.parts || []).find((p) => p.kind === 'data');
      return { result: dataPart?.data ?? null, taskState: 'completed' };
    }

    // Task reply (our agents return Tasks)
    const task = response;
    const taskState = task?.status?.state || 'completed';

    let result = null;
    const artifacts = task?.artifacts || [];
    for (const art of artifacts) {
      const dataPart = (art.parts || []).find((p) => p.kind === 'data');
      if (dataPart) {
        result = dataPart.data;
        break;
      }
    }

    return { result, taskState };
  }

  _extractErrorText(response) {
    const msg = response?.status?.message;
    const textPart = (msg?.parts || []).find((p) => p.kind === 'text');
    return textPart?.text;
  }

  /** Send to multiple agents in parallel. */
  async sendParallel(messages) {
    return Promise.allSettled(messages.map((msg) => this.sendMessage(msg)));
  }

  _sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

module.exports = { A2AClient };
