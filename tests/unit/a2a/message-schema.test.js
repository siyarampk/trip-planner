/**
 * Unit test for A2A Message Schema validation
 */

const { A2AMessageSchema, createA2AMessage, createSuccessResponse, createFailureResponse, A2A_STATUS } = require('../../../src/a2a/message-schema');

describe('A2A Message Schema Unit Tests', () => {
  test('should validate a correct A2A message', () => {
    const msg = createA2AMessage({
      sourceAgent: 'agent-1',
      targetAgent: 'agent-2',
      action: 'doSomething',
      payload: { foo: 'bar' }
    });

    const result = A2AMessageSchema.safeParse(msg);
    expect(result.success).toBe(true);
    expect(result.data.sourceAgent).toBe('agent-1');
    expect(result.data.targetAgent).toBe('agent-2');
    expect(result.data.status).toBe(A2A_STATUS.PENDING);
  });

  test('should create success responses correctly', () => {
    const request = createA2AMessage({
      sourceAgent: 'agent-1',
      targetAgent: 'agent-2',
      action: 'doSomething',
      payload: { foo: 'bar' }
    });

    const response = createSuccessResponse(request, { ok: true }, 150);
    expect(response.correlationId).toBe(request.correlationId);
    expect(response.status).toBe(A2A_STATUS.COMPLETED);
    expect(response.result).toEqual({ ok: true });
    expect(response.durationMs).toBe(150);
  });

  test('should create failure responses correctly', () => {
    const request = createA2AMessage({
      sourceAgent: 'agent-1',
      targetAgent: 'agent-2',
      action: 'doSomething',
      payload: { foo: 'bar' }
    });

    const response = createFailureResponse(request, 'SOME_ERR', 'Something went wrong', { details: 123 });
    expect(response.correlationId).toBe(request.correlationId);
    expect(response.status).toBe(A2A_STATUS.FAILED);
    expect(response.error.code).toBe('SOME_ERR');
    expect(response.error.message).toBe('Something went wrong');
    expect(response.error.details).toEqual({ details: 123 });
  });
});
