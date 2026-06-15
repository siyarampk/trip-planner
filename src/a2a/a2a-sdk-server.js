/**
 * A2A Protocol — Spec-Conformant Server (Google A2A compatible)
 *
 * Wraps a specialized agent's `search()` method as a real A2A agent using
 * `@a2a-js/sdk`. This exposes the standard A2A surface that external A2A
 * tooling (e.g. Google's A2A Inspector / a2a clients) can discover and call:
 *
 *   GET  /.well-known/agent-card.json   → Agent Card (discovery)
 *   POST /                              → JSON-RPC (message/send, tasks/get, ...)
 *   POST /v1/message:send              → REST binding
 *
 * The agent receives a free-text or structured A2A Message, runs its existing
 * `search()` logic, and returns the result as a Task with a DataPart artifact
 * (machine-readable JSON) plus a TextPart summary (human-readable).
 */

'use strict';

const { v4: uuidv4 } = require('uuid');
const {
  InMemoryTaskStore,
  DefaultRequestHandler,
} = require('@a2a-js/sdk/server');
const { A2AExpressApp } = require('@a2a-js/sdk/server/express');

/**
 * Build a spec-conformant AgentCard.
 *
 * @param {Object} o
 * @param {string} o.name
 * @param {string} o.description
 * @param {string} o.url              - Public base URL of this agent (e.g. http://localhost:3001/)
 * @param {Array}  o.skills           - A2A AgentSkill[]
 * @param {string} [o.version]
 * @returns {Object} AgentCard
 */
function buildAgentCard({ name, description, url, skills, version = '2.0.0' }) {
  return {
    protocolVersion: '0.3.0',
    name,
    description,
    url,
    version,
    capabilities: {
      streaming: false,
      pushNotifications: false,
      stateTransitionHistory: true,
    },
    defaultInputModes: ['text', 'application/json'],
    defaultOutputModes: ['text', 'application/json'],
    skills,
    supportsAuthenticatedExtendedCard: false,
  };
}

/**
 * Extract a structured search request from an incoming A2A message.
 *
 * Supports two input styles so external callers can use either:
 *   1. A DataPart whose `data` is the structured params object.
 *   2. A TextPart natural-language prompt → parsed by `parsePrompt`.
 *
 * @param {Object} message - A2A Message
 * @param {Function} [parsePrompt] - async (text) => paramsObject
 * @returns {Promise<Object>} structured params
 */
async function extractRequest(message, parsePrompt) {
  const parts = message?.parts || [];

  // Prefer an explicit structured DataPart
  const dataPart = parts.find((p) => p.kind === 'data' && p.data);
  if (dataPart) return dataPart.data;

  // Fall back to text
  const textPart = parts.find((p) => p.kind === 'text' && p.text);
  const text = textPart?.text?.trim();
  if (text && parsePrompt) {
    return await parsePrompt(text);
  }
  if (text) {
    // No parser available — hand the raw text through under `prompt`
    return { prompt: text };
  }

  throw new Error('A2A message contained no usable text or data part');
}

/**
 * Create an AgentExecutor that runs `runSearch(params)` and publishes a Task.
 *
 * @param {Object} o
 * @param {Function} o.runSearch   - async (params, message) => resultObject
 * @param {Function} [o.parsePrompt] - async (text) => params (for NL input)
 * @param {Function} o.summarize   - (result) => string (human-readable summary)
 * @param {Object}   [o.logger]
 * @returns {Object} AgentExecutor
 */
function createExecutor({ runSearch, parsePrompt, summarize, logger = console }) {
  return {
    async execute(requestContext, eventBus) {
      const userMessage = requestContext.userMessage;
      const existingTask = requestContext.task;
      const taskId = existingTask?.id || requestContext.taskId || uuidv4();
      const contextId =
        existingTask?.contextId ||
        requestContext.contextId ||
        userMessage?.contextId ||
        uuidv4();

      // 1a. For a brand-new task, publish the initial Task object first so the
      //     SDK has a task context to attach subsequent updates to.
      if (!existingTask) {
        eventBus.publish({
          kind: 'task',
          id: taskId,
          contextId,
          status: { state: 'submitted', timestamp: new Date().toISOString() },
          history: userMessage ? [userMessage] : [],
          artifacts: [],
          metadata: {},
        });
      }

      // 1b. Announce the task as working
      eventBus.publish({
        kind: 'status-update',
        taskId,
        contextId,
        status: { state: 'working', timestamp: new Date().toISOString() },
        final: false,
      });

      try {
        const params = await extractRequest(userMessage, parsePrompt);
        const result = await runSearch(params, userMessage);

        // 2. Emit the structured result as an artifact (DataPart + TextPart)
        eventBus.publish({
          kind: 'artifact-update',
          taskId,
          contextId,
          artifact: {
            artifactId: uuidv4(),
            name: 'search-result',
            parts: [
              { kind: 'text', text: summarize(result) },
              { kind: 'data', data: result },
            ],
          },
          append: false,
          lastChunk: true,
        });

        // 3. Final status with the textual summary
        eventBus.publish({
          kind: 'status-update',
          taskId,
          contextId,
          status: {
            state: 'completed',
            message: {
              kind: 'message',
              role: 'agent',
              messageId: uuidv4(),
              parts: [{ kind: 'text', text: summarize(result) }],
              taskId,
              contextId,
            },
            timestamp: new Date().toISOString(),
          },
          final: true,
        });
      } catch (err) {
        logger.error?.(`[A2A] Executor error: ${err.message}`);
        eventBus.publish({
          kind: 'status-update',
          taskId,
          contextId,
          status: {
            state: 'failed',
            message: {
              kind: 'message',
              role: 'agent',
              messageId: uuidv4(),
              parts: [{ kind: 'text', text: `Agent error: ${err.message}` }],
              taskId,
              contextId,
            },
            timestamp: new Date().toISOString(),
          },
          final: true,
        });
      } finally {
        eventBus.finished();
      }
    },

    async cancelTask(taskId, eventBus) {
      eventBus.publish({
        kind: 'status-update',
        taskId,
        status: { state: 'canceled', timestamp: new Date().toISOString() },
        final: true,
      });
      eventBus.finished();
    },
  };
}

/**
 * Mount a spec-conformant A2A agent onto an Express app.
 *
 * @param {Object} o
 * @param {import('express').Express} o.app
 * @param {Object} o.agentCard
 * @param {Object} o.executor  - AgentExecutor (from createExecutor)
 * @returns {import('express').Express}
 */
function mountA2AAgent({ app, agentCard, executor }) {
  const taskStore = new InMemoryTaskStore();
  const requestHandler = new DefaultRequestHandler(
    agentCard,
    taskStore,
    executor
  );
  const a2aApp = new A2AExpressApp(requestHandler);
  // setupRoutes mounts /.well-known/agent-card.json + JSON-RPC + REST bindings
  return a2aApp.setupRoutes(app);
}

module.exports = {
  buildAgentCard,
  createExecutor,
  mountA2AAgent,
  extractRequest,
};
