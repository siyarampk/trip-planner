require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');
const swaggerUi = require('swagger-ui-express');

const swaggerSpecs = require('./api/swagger');
const requestLogger = require('./api/middleware/request-logger');
const errorHandler = require('./api/middleware/error-handler');

const { TravelPlannerAgent } = require('./agents/TravelPlannerAgent');

const PORT = Number(process.env.PORT || 3000);

// Initialize Express App
const app = express();

// Security and utility middleware
app.use(helmet({
  contentSecurityPolicy: false // Allow loading resources for Swagger/UI
}));
app.use(cors());
app.use(express.json());
app.use(requestLogger);

// Rate limiting on the API surface to protect against abuse / DoS.
const apiLimiter = rateLimit({
  windowMs: Number(process.env.API_RATE_LIMIT_WINDOW_MS || 60000),
  max: Number(process.env.API_RATE_LIMIT_MAX || 100),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' }
});
app.use('/api', apiLimiter);

// Initialize Host Agent (Travel Planner Agent)
const azureConfig = {
  azureOpenAIEndpoint: process.env.AZURE_OPENAI_ENDPOINT,
  azureOpenAIApiKey: process.env.AZURE_OPENAI_API_KEY,
  azureOpenAIDeployment: process.env.AZURE_OPENAI_DEPLOYMENT
};

const agentEndpoints = {
  flightAgent: process.env.FLIGHT_AGENT_ENDPOINT || `http://localhost:${process.env.FLIGHT_AGENT_PORT || 3001}`,
  hotelAgent: process.env.HOTEL_AGENT_ENDPOINT || `http://localhost:${process.env.HOTEL_AGENT_PORT || 3002}`
};

const plannerAgent = new TravelPlannerAgent({
  azureConfig,
  agentEndpoints,
  logger: console
});

// Swagger API Documentation Route
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpecs));

// Mount REST API routers
const healthRouter = require('./api/routes/health');
const agentsRouter = require('./api/routes/agents');
const tasksRouter = require('./api/routes/tasks');
const tripsRouter = require('./api/routes/trips')(plannerAgent); // Factory router pattern

app.use('/api', healthRouter);
app.use('/api', agentsRouter);
app.use('/api', tasksRouter);
app.use('/api', tripsRouter);

// Serve static frontend files
app.use(express.static(path.join(__dirname, '../public')));

// Fallback all non-API routes to single page app index.html
app.get('*', (req, res, next) => {
  if (req.url.startsWith('/api') || req.url.startsWith('/api-docs')) {
    return next();
  }
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// Global Error Handler
app.use(errorHandler);

// Export the Express app for use by index.js (startup) and test suites
module.exports = app;
