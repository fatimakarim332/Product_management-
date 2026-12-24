// Centralized Error Handling Middleware (Express + Mongoose)

// 1. 404 Not Found handler (jab koi unknown URL call ho)
function notFound(req, res, next) {
  const error = new Error(`Route not found: ${req.method} ${req.originalUrl}`);
  error.statusCode = 404;
  next(error);
}

// 2. Global error handler (Express mein 4 parameters hona zaroori hai)
function errorHandler(err, req, res, next) {
  // Invalid JSON body sent by client
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({
      success: false,
      message: "Invalid JSON payload. Please check your request body syntax."
    });
  }

  // Mongoose invalid ObjectId (e.g., /api/products/abc123)
  if (err.name === "CastError" && err.kind === "ObjectId") {
    return res.status(400).json({
      success: false,
      message: "Invalid product ID format."
    });
  }

  // Mongoose Schema Validation Error
  if (err.name === "ValidationError") {
    const errors = Object.values(err.errors).map((item) => item.message);
    return res.status(400).json({
      success: false,
      message: "Validation failed.",
      errors
    });
  }

  // MongoDB Duplicate Key Error
  if (err.code === 11000) {
    return res.status(409).json({
      success: false,
      message: "Duplicate record already exists."
    });
  }

  const statusCode = err.statusCode || 500;
  const message = err.message || "Internal Server Error";

  if (statusCode >= 500) {
    console.error("Server Error:", err);
  }

  res.status(statusCode).json({
    success: false,
    message,
    ...(err.errors ? { errors: err.errors } : {})
  });
}

export { notFound, errorHandler };
