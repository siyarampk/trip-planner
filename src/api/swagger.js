/**
 * Swagger API specifications configuration
 */

const swaggerJsdoc = require('swagger-jsdoc');

const options = {
  definition: {
    openapi: '3.0.0',
    info: {
      title: 'Multi-Agent Travel Itinerary Planner API',
      version: '2.0.0',
      description: 'API for planning trips using host and specialized agents via A2A protocol and MCP servers.'
    },
    servers: [
      {
        url: `http://localhost:${process.env.PORT || 3000}`
      }
    ]
  },
  apis: ['./src/api/routes/*.js']
};

const specs = swaggerJsdoc(options);

module.exports = specs;
