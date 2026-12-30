import express from "express";
import { authenticate, authorizeRoles } from "../middleware/authMiddleware.js";
import { ROLE_PERMISSIONS } from "./authRoutes.js";

const router = express.Router();

// Every route here is strictly restricted to logged-in CUSTOMER accounts only
router.use(authenticate, authorizeRoles("customer"));

// ==================== GET CUSTOMER PROFILE ====================
// GET /api/customer/profile
router.get("/profile", (req, res) => {
  res.status(200).json({
    success: true,
    data: {
      id: req.user._id.toString(),
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      permissions: ROLE_PERMISSIONS.customer,
      lastLoginAt: req.user.lastLoginAt,
      createdAt: req.user.createdAt,
      updatedAt: req.user.updatedAt
    }
  });
});

// ==================== UPDATE OWN CUSTOMER PROFILE ====================
// PUT /api/customer/profile (name only — role & email cannot be escalated/changed here)
router.put("/profile", async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object."
      });
    }

    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    if (!name || name.length < 2) {
      return res.status(400).json({
        success: false,
        message: "Full name must be at least 2 characters."
      });
    }
    if (name.length > 80) {
      return res.status(400).json({
        success: false,
        message: "Full name cannot exceed 80 characters."
      });
    }

    req.user.name = name;
    await req.user.save();

    res.status(200).json({
      success: true,
      message: "Profile updated successfully.",
      data: {
        id: req.user._id.toString(),
        name: req.user.name,
        email: req.user.email,
        role: req.user.role,
        permissions: ROLE_PERMISSIONS.customer,
        lastLoginAt: req.user.lastLoginAt,
        createdAt: req.user.createdAt,
        updatedAt: req.user.updatedAt
      }
    });
  } catch (error) {
    next(error);
  }
});

export default router;
