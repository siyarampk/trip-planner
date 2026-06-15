/**
 * LangGraph — Graph State
 *
 * Defines the state schema for the travel-planning workflow using LangGraph's
 * `Annotation` channels. Each channel declares a reducer so that parallel nodes
 * (flightSearch ‖ hotelSearch) can write concurrently without "concurrent
 * update" errors. `errors`/`stepTimings` accumulate; scalar fields take the
 * last write.
 */

'use strict';

const { Annotation } = require('@langchain/langgraph');

/** Last-write-wins reducer for scalar channels. */
const replace = (_prev, next) => next;

const TravelState = Annotation.Root({
  // Input
  userPrompt: Annotation({ reducer: replace, default: () => '' }),
  requestId: Annotation({ reducer: replace, default: () => '' }),

  // Parsed parameters
  travelParams: Annotation({ reducer: replace, default: () => null }),

  // Search results (written by parallel branches)
  flightResults: Annotation({ reducer: replace, default: () => null }),
  flightError: Annotation({ reducer: replace, default: () => null }),
  hotelResults: Annotation({ reducer: replace, default: () => null }),
  hotelError: Annotation({ reducer: replace, default: () => null }),

  // Aggregation + itinerary
  aggregatedData: Annotation({ reducer: replace, default: () => null }),
  itinerary: Annotation({ reducer: replace, default: () => null }),
  itineraryMarkdown: Annotation({ reducer: replace, default: () => null }),

  // Workflow metadata
  status: Annotation({ reducer: replace, default: () => 'created' }),
  errors: Annotation({
    reducer: (prev, next) => [...(prev || []), ...(Array.isArray(next) ? next : [next])],
    default: () => []
  }),
  stepTimings: Annotation({
    reducer: (prev, next) => ({ ...(prev || {}), ...(next || {}) }),
    default: () => ({})
  })
});

module.exports = { TravelState };
