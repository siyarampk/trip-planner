/**
 * A2A Protocol - Message Schema
 *
 * Defines the standard message format for Agent-to-Agent communication.
 * All inter-agent messages must conform to this schema.
 */

const { z } = require('zod');
const { v4: uuidv4 } = require('uuid');

// ─── Status Enum ───────────────────────────────
const A2A_STATUS = {
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
  TIMEOUT: 'timeout',
  CANCELLED: 'cancelled'
};

// ─── Action Enum ───────────────────────────────
const A2A_ACTIONS = {
  SEARCH_FLIGHTS: 'searchFlights',
  SEARCH_HOTELS: 'searchHotels',
  GET_AGENT_STATUS: 'getAgentStatus',
  HEALTH_CHECK: 'healthCheck',
  REGISTER_AGENT: 'registerAgent',
  DISCOVER_AGENTS: 'discoverAgents'
};

// ─── Zod Schema ────────────────────────────────
const A2AMessageSchema = z.object({
  messageId: z.string().uuid(),
  correlationId: z.string().uuid(),
  sourceAgent: z.string().min(1),
  targetAgent: z.string().min(1),
  action: z.string().min(1),
  timestamp: z.string().datetime({ offset: true }).or(z.string().min(1)),
  payload: z.record(z.any()).default({}),
  status: z.enum([
    A2A_STATUS.PENDING,
    A2A_STATUS.PROCESSING,
    A2A_STATUS.COMPLETED,
    A2A_STATUS.FAILED,
    A2A_STATUS.TIMEOUT,
    A2A_STATUS.CANCELLED
  ]).default(A2A_STATUS.PENDING),
  metadata: z.object({
    priority: z.enum(['low', 'normal', 'high', 'critical']).default('normal'),
    ttlMs: z.number().positive().optional(),
    retryCount: z.number().int().nonnegative().default(0),
    maxRetries: z.number().int().nonnegative().default(3),
    parentMessageId: z.string().uuid().optional(),
    tags: z.array(z.string()).default([])
  }).default({})
});

const A2AResponseSchema = z.object({
  messageId: z.string().uuid(),
  correlationId: z.string().uuid(),
  sourceAgent: z.string().min(1),
  targetAgent: z.string().min(1),
  action: z.string().min(1),
  timestamp: z.string().min(1),
  status: z.enum([
    A2A_STATUS.COMPLETED,
    A2A_STATUS.FAILED,
    A2A_STATUS.TIMEOUT
  ]),
  result: z.any().optional(),
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.any().optional(),
    retryable: z.boolean().default(false)
  }).optional(),
  durationMs: z.number().nonnegative().optional()
});

// ─── Factory Functions ─────────────────────────

/**
 * Create a new A2A message
 */
function createA2AMessage({ sourceAgent, targetAgent, action, payload = {}, correlationId, metadata = {} }) {
  const message = {
    messageId: uuidv4(),
    correlationId: correlationId || uuidv4(),
    sourceAgent,
    targetAgent,
    action,
    timestamp: new Date().toISOString(),
    payload,
    status: A2A_STATUS.PENDING,
    metadata: {
      priority: metadata.priority || 'normal',
      ttlMs: metadata.ttlMs,
      retryCount: metadata.retryCount || 0,
      maxRetries: metadata.maxRetries ?? 3,
      parentMessageId: metadata.parentMessageId,
      tags: metadata.tags || []
    }
  };

  // Validate
  const parsed = A2AMessageSchema.parse(message);
  return parsed;
}

/**
 * Create an A2A response for a received message
 */
function createA2AResponse({ originalMessage, status, result, error, durationMs }) {
  const response = {
    messageId: uuidv4(),
    correlationId: originalMessage.correlationId,
    sourceAgent: originalMessage.targetAgent,
    targetAgent: originalMessage.sourceAgent,
    action: originalMessage.action,
    timestamp: new Date().toISOString(),
    status,
    result,
    error,
    durationMs
  };

  return A2AResponseSchema.parse(response);
}

/**
 * Create a success response
 */
function createSuccessResponse(originalMessage, result, durationMs) {
  return createA2AResponse({
    originalMessage,
    status: A2A_STATUS.COMPLETED,
    result,
    durationMs
  });
}

/**
 * Create a failure response
 */
function createFailureResponse(originalMessage, errorCode, errorMessage, details, retryable = false, durationMs) {
  return createA2AResponse({
    originalMessage,
    status: A2A_STATUS.FAILED,
    error: { code: errorCode, message: errorMessage, details, retryable },
    durationMs
  });
}

module.exports = {
  A2A_STATUS,
  A2A_ACTIONS,
  A2AMessageSchema,
  A2AResponseSchema,
  createA2AMessage,
  createA2AResponse,
  createSuccessResponse,
  createFailureResponse
};
