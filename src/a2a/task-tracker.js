/**
 * A2A Protocol - Task Tracker
 *
 * Manages task lifecycle, status tracking, and correlation across agents.
 */

const { v4: uuidv4 } = require('uuid');

const TASK_STATUS = {
  CREATED: 'created',
  PENDING: 'pending',
  PROCESSING: 'processing',
  COMPLETED: 'completed',
  FAILED: 'failed',
  TIMEOUT: 'timeout'
};

class TaskTracker {
  constructor() {
    /** @type {Map<string, TaskRecord>} taskId -> TaskRecord */
    this.tasks = new Map();
    /** @type {Map<string, string[]>} correlationId -> [taskIds] */
    this.correlationIndex = new Map();
  }

  /**
   * Create and track a new task
   */
  createTask({ correlationId, agentId, action, payload }) {
    const taskId = uuidv4();
    const task = {
      taskId,
      correlationId: correlationId || uuidv4(),
      agentId,
      action,
      payload,
      status: TASK_STATUS.CREATED,
      createdAt: new Date().toISOString(),
      startedAt: null,
      completedAt: null,
      durationMs: null,
      result: null,
      error: null,
      retryCount: 0
    };

    this.tasks.set(taskId, task);

    // Index by correlation ID
    const existing = this.correlationIndex.get(task.correlationId) || [];
    existing.push(taskId);
    this.correlationIndex.set(task.correlationId, existing);

    return task;
  }

  /**
   * Mark task as processing
   */
  startTask(taskId) {
    const task = this.tasks.get(taskId);
    if (task) {
      task.status = TASK_STATUS.PROCESSING;
      task.startedAt = new Date().toISOString();
    }
    return task;
  }

  /**
   * Mark task as completed
   */
  completeTask(taskId, result) {
    const task = this.tasks.get(taskId);
    if (task) {
      task.status = TASK_STATUS.COMPLETED;
      task.completedAt = new Date().toISOString();
      task.result = result;
      task.durationMs = new Date(task.completedAt) - new Date(task.startedAt || task.createdAt);
    }
    return task;
  }

  /**
   * Mark task as failed
   */
  failTask(taskId, error) {
    const task = this.tasks.get(taskId);
    if (task) {
      task.status = TASK_STATUS.FAILED;
      task.completedAt = new Date().toISOString();
      task.error = typeof error === 'string' ? { message: error } : error;
      task.durationMs = new Date(task.completedAt) - new Date(task.startedAt || task.createdAt);
    }
    return task;
  }

  /**
   * Get task by ID
   */
  getTask(taskId) {
    return this.tasks.get(taskId) || null;
  }

  /**
   * Get all tasks for a correlation ID
   */
  getTasksByCorrelation(correlationId) {
    const taskIds = this.correlationIndex.get(correlationId) || [];
    return taskIds.map(id => this.tasks.get(id)).filter(Boolean);
  }

  /**
   * Get all tasks
   */
  getAllTasks(limit = 100) {
    const all = Array.from(this.tasks.values());
    // Sort by createdAt desc
    all.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    return all.slice(0, limit);
  }

  /**
   * Check if all tasks for a correlation are complete
   */
  areAllComplete(correlationId) {
    const tasks = this.getTasksByCorrelation(correlationId);
    if (tasks.length === 0) return false;
    return tasks.every(t =>
      t.status === TASK_STATUS.COMPLETED || t.status === TASK_STATUS.FAILED
    );
  }

  /**
   * Get summary statistics
   */
  getSummary() {
    const all = Array.from(this.tasks.values());
    return {
      total: all.length,
      byStatus: {
        created: all.filter(t => t.status === TASK_STATUS.CREATED).length,
        pending: all.filter(t => t.status === TASK_STATUS.PENDING).length,
        processing: all.filter(t => t.status === TASK_STATUS.PROCESSING).length,
        completed: all.filter(t => t.status === TASK_STATUS.COMPLETED).length,
        failed: all.filter(t => t.status === TASK_STATUS.FAILED).length
      }
    };
  }
}

// Singleton
const globalTaskTracker = new TaskTracker();

module.exports = { TaskTracker, TASK_STATUS, globalTaskTracker };
