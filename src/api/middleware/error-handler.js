/**
 * Global Express error handling middleware.
 */

function errorHandler(err, req, res, next) {
  const statusCode = err.status || err.statusCode || 500;
  const message = err.message || 'Internal Server Error';

  console.error(`[API ERROR] ${req.method} ${req.url}:`, {
    message: err.message,
    stack: process.env.NODE_ENV === 'development' ? err.stack : undefined,
    status: statusCode
  });

  res.status(statusCode).json({
    success: false,
    status: statusCode,
    error: {
      message,
      details: err.details || undefined
    }
  });
}

module.exports = errorHandler;
