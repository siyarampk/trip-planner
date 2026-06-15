/**
 * System Health Check Route
 */

const express = require('express');
const router = express.Router();
const dbConnection = require('../../db/connection');
const redisClient = require('../../cache/redis-client');

router.get('/health', async (req, res, next) => {
  try {
    const dbHealth = await dbConnection.checkHealth();
    const redisHealthy = redisClient.useRedis();

    const healthy = dbHealth.status === 'healthy';

    res.status(healthy ? 200 : 503).json({
      status: healthy ? 'healthy' : 'unhealthy',
      timestamp: new Date().toISOString(),
      services: {
        database: dbHealth,
        redis: {
          status: redisHealthy ? 'healthy' : 'healthy_fallback',
          provider: redisHealthy ? 'redis' : 'in_memory'
        }
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
