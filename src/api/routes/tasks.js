/**
 * Task tracking API routes
 */

const express = require('express');
const router = express.Router();
const { globalTaskTracker } = require('../../a2a/task-tracker');

/**
 * GET /api/tasks
 * List all tasks in the tracker
 */
router.get('/tasks', (req, res, next) => {
  try {
    const limit = req.query.limit ? parseInt(req.query.limit, 10) : 100;
    const tasks = globalTaskTracker.getAllTasks(limit);
    const summary = globalTaskTracker.getSummary();

    res.status(200).json({
      success: true,
      summary,
      tasks
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/tasks/:id
 * Get details and status of a specific task
 */
router.get('/tasks/:id', (req, res, next) => {
  try {
    const task = globalTaskTracker.getTask(req.params.id);
    if (!task) {
      return res.status(404).json({
        success: false,
        error: {
          message: `Task with ID ${req.params.id} not found`
        }
      });
    }

    res.status(200).json({
      success: true,
      task
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
