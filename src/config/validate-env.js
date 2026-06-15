/**
 * Environment Variable Validation
 *
 * Fail-fast checks for required configuration. Call this at startup so the
 * process exits with a clear, actionable message instead of failing deep in a
 * request when an API key turns out to be missing.
 *
 * Usage:
 *   const { validateEnv } = require('./config/validate-env');
 *   validateEnv();              // validate the full app (host + agents)
 *   validateEnv('flight');      // validate only what the flight agent needs
 */

'use strict';

// Vars every service needs to reach Azure OpenAI for NLP parsing / itinerary.
const AZURE_VARS = [
  'AZURE_OPENAI_ENDPOINT',
  'AZURE_OPENAI_API_KEY',
  'AZURE_OPENAI_DEPLOYMENT',
];

// What each runnable scope requires.
const REQUIRED_BY_SCOPE = {
  // Full app started via src/index.js (host + both agents in one process)
  app: ['SERPAPI_KEY', ...AZURE_VARS],
  flight: ['SERPAPI_KEY', ...AZURE_VARS],
  hotel: ['SERPAPI_KEY', ...AZURE_VARS],
};

// Placeholder values copied from .env.example that mean "not actually set".
const PLACEHOLDER_PATTERN = /your_.*_here|your-resource/i;

/**
 * Validate that required env vars for the given scope are present and not
 * left as .env.example placeholders.
 *
 * @param {'app'|'flight'|'hotel'} [scope='app']
 * @throws {Error} listing every missing/placeholder variable
 * @returns {true} when validation passes
 */
function validateEnv(scope = 'app') {
  const required = REQUIRED_BY_SCOPE[scope] || REQUIRED_BY_SCOPE.app;
  const problems = [];

  for (const name of required) {
    const value = process.env[name];
    if (!value || !value.trim()) {
      problems.push(`  - ${name} is missing`);
    } else if (PLACEHOLDER_PATTERN.test(value)) {
      problems.push(`  - ${name} is still set to a placeholder value`);
    }
  }

  if (problems.length > 0) {
    throw new Error(
      `Environment validation failed for "${scope}". Fix these in your .env file:\n` +
        problems.join('\n') +
        '\n(See .env.example for the expected keys.)'
    );
  }

  return true;
}

module.exports = { validateEnv, REQUIRED_BY_SCOPE };
