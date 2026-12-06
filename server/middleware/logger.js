// Logs method, URL, status and duration WHEN THE RESPONSE FINISHES.
// It never logs the request body or the Authorization header.
export const requestLogger = (req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`);
  });
  next();
};