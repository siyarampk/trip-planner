/**
 * Agent registration & status API routes
 */

const express = require('express');
const router = express.Router();
const { globalRegistry } = require('../../a2a/agent-registry');

/**
 * GET /api/agents
 * List all registered agents and their status
 */
router.get('/agents', (req, res, next) => {
  try {
    const summary = globalRegistry.getSummary();
    res.status(200).json({
      success: true,
      ...summary
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/agents/:id
 * Get details for a specific agent
 */
router.get('/agents/:id', (req, res, next) => {
  try {
    const agent = globalRegistry.getAgent(req.params.id);
    if (!agent) {
      return res.status(404).json({
        success: false,
        error: {
          message: `Agent with ID ${req.params.id} not found`
        }
      });
    }
    res.status(200).json({
      success: true,
      agent
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
