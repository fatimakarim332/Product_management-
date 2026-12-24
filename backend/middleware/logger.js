// Simple request logger middleware.
// Har incoming HTTP request ko console mein print karta hai.

function logger(req, res, next) {
  const timestamp = new Date().toISOString();
  console.log(`[${timestamp}] ${req.method} ${req.originalUrl}`);
  next(); // Next middleware ya route handler ko control pass karta hai
}

export default logger;
