import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import connectDB from "./config/db.js";
import logger from "./middleware/logger.js";
import productRoutes from "./routes/productRoutes.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";

const app = express();
const PORT = process.env.PORT || 5000;

// ==================== GLOBAL MIDDLEWARE ====================
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(logger);

// ==================== ROUTES ====================
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "ProductHub Backend API is running (Phase 3 - MongoDB Mode)",
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    endpoints: {
      getAllProducts: "GET /api/products",
      getSingleProduct: "GET /api/products/:id",
      createProduct: "POST /api/products",
      updateProduct: "PUT /api/products/:id",
      deleteProduct: "DELETE /api/products/:id"
    }
  });
});

app.use("/api/products", productRoutes);

// ==================== ERROR HANDLING ====================
app.use(notFound);
app.use(errorHandler);

// ==================== START SERVER AFTER DB CONNECTS ====================
async function startServer() {
  await connectDB();
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
