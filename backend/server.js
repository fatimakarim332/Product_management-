import "dotenv/config";
import path from "path";
import { fileURLToPath } from "url";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import connectDB from "./config/db.js";
import logger from "./middleware/logger.js";
import productRoutes from "./routes/productRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import customerRoutes from "./routes/customerRoutes.js";
import { customerOrderRouter, adminOrderRouter } from "./routes/orderRoutes.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, "..", "frontend");

const app = express();
const PORT = process.env.PORT || 5000;

// ==================== GLOBAL MIDDLEWARE ====================
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(logger);

// ==================== API ROUTES ====================
app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "ProductHub API is running",
    database: mongoose.connection.readyState === 1 ? "connected" : "disconnected",
    endpoints: {
      getAllProducts: "GET /api/products",
      getSingleProduct: "GET /api/products/:id",
      createProduct: "POST /api/products",
      updateProduct: "PUT /api/products/:id",
      deleteProduct: "DELETE /api/products/:id",
      customerSignup: "POST /api/auth/signup",
      login: "POST /api/auth/login",
      logout: "POST /api/auth/logout",
      currentUser: "GET /api/auth/me",
      customerProfile: "GET /api/customer/profile",
      placeOrder: "POST /api/orders",
      myOrders: "GET /api/orders/my",
      adminOrders: "GET /api/admin/orders"
    }
  });
});

app.use("/api/products", productRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/customer", customerRoutes);
app.use("/api/orders", customerOrderRouter);
app.use("/api/admin/orders", adminOrderRouter);

// ==================== SERVE FRONTEND (STATIC + SPA FALLBACK) ====================
app.use(express.static(frontendDir));

app.use((req, res, next) => {
  if (req.method === "GET" && !req.path.startsWith("/api")) {
    return res.sendFile(path.join(frontendDir, "index.html"));
  }
  next();
});

// ==================== ERROR HANDLING ====================
app.use(notFound);
app.use(errorHandler);

// ==================== START SERVER AFTER DB CONNECTS ====================
async function startServer() {
  await connectDB();
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
