/**
 * Request/response logging middleware.
 */

function requestLogger(req, res, next) {
  const start = Date.now();
  const requestId = req.headers['x-request-id'] || req.headers['x-correlation-id'];

  // Log incoming request
  if (process.env.LOG_LEVEL !== 'error') {
    console.log(`[API REQUEST] ${req.method} ${req.url} | requestId=${requestId || 'none'}`);
  }

  // Once response finished
  res.on('finish', () => {
    const duration = Date.now() - start;
    if (process.env.LOG_LEVEL !== 'error') {
      console.log(`[API RESPONSE] ${req.method} ${req.url} ${res.statusCode} | duration=${duration}ms | requestId=${requestId || 'none'}`);
    }
  });

  next();
}

module.exports = requestLogger;
