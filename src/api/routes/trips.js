/**
 * Trip CRUD and Planning API routes
 */

const express = require('express');

module.exports = function(plannerAgent) {
  const router = express.Router();

  /**
   * POST /api/trips
   * Submit a new natural language travel request
   */
  router.post('/trips', async (req, res, next) => {
    try {
      const { prompt } = req.body;

      if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
        return res.status(400).json({
          success: false,
          error: {
            message: 'Missing required field: "prompt". Please provide your travel request.'
          }
        });
      }

      // Trigger the planTrip process asynchronously or synchronously
      // Since it takes time (calls OpenAI + SerpAPI), we can return the trip details
      // but planTrip is an async function. Let's start the process and return the result.
      // Wait, is it supposed to block or return immediately?
      // For single-page app responsiveness, returning immediately with status 'processing' is great,
      // but the original code blocks until complete. Let's support both or block by default
      // but let the front-end poll if needed, or simply wait.
      // Let's run it synchronously (awaiting it) as in the legacy chat search, but also save
      // it in the background so polling works.
      
      const tripId = require('uuid').v4();
      
      // Let's run it.
      // To prevent Express timeout and let the UI poll, we can run planTrip in background
      // and return immediately with tripId, or we can await it if requested.
      // Let's run it in the background so the SPA user experience is extremely premium!
      // This matches the "real-time status updates during itinerary generation" requirement of public/index.html.
      
      // Kick off planning in background
      plannerAgent.planTrip(prompt, tripId).catch(err => {
        console.error(`[TripsRouter] Background planning error for trip ${tripId}:`, err);
      });

      res.status(202).json({
        success: true,
        tripId,
        status: 'processing',
        message: 'Trip planning initiated. Please query status using /api/trips/:id'
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/trips
   * List recent trips
   */
  router.get('/trips', async (req, res, next) => {
    try {
      const limit = req.query.limit ? parseInt(req.query.limit, 10) : 20;
      const list = await plannerAgent.listTrips(limit);
      res.status(200).json({
        success: true,
        ...list
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/trips/:id
   * Get specific trip details and status
   */
  router.get('/trips/:id', async (req, res, next) => {
    try {
      const trip = await plannerAgent.getTrip(req.params.id);
      if (!trip) {
        return res.status(404).json({
          success: false,
          error: {
            message: `Trip with ID ${req.params.id} not found`
          }
        });
      }

      res.status(200).json({
        success: true,
        trip
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * GET /api/itinerary/:id
   * Get only the generated itinerary for a trip
   */
  router.get('/itinerary/:id', async (req, res, next) => {
    try {
      const trip = await plannerAgent.getTrip(req.params.id);
      if (!trip) {
        return res.status(404).json({
          success: false,
          error: {
            message: `Trip with ID ${req.params.id} not found`
          }
        });
      }

      if (trip.status !== 'completed') {
        return res.status(202).json({
          success: false,
          status: trip.status,
          message: 'Itinerary is not ready yet.'
        });
      }

      res.status(200).json({
        success: true,
        tripId: trip.tripId || trip.id,
        itinerary: trip.itinerary,
        itineraryMarkdown: trip.itineraryMarkdown
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
};
