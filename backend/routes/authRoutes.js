import express from "express";
import { User, EMAIL_REGEX } from "../models/User.js";
import { hashPassword, verifyPassword, signToken } from "../utils/auth.js";
import { authenticate } from "../middleware/authMiddleware.js";

const router = express.Router();

const ROLE_PERMISSIONS = {
  customer: [
    "browse_products",
    "view_product_details",
    "manage_own_cart",
    "view_own_profile",
    "update_own_profile"
  ],
  admin: [
    "manage_products",
    "view_inventory_stats",
    "manage_categories"
  ]
};

function formatAuthUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    permissions: ROLE_PERMISSIONS[user.role] || [],
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt
  };
}

function createSessionToken(user) {
  return signToken({
    sub: user._id.toString(),
    email: user.email,
    role: user.role,
    ver: user.tokenVersion
  });
}

// ==================== 1. CUSTOMER SIGNUP ====================
// POST /api/auth/signup
// Always creates a "customer" account — ignores any role supplied by client.
router.post("/signup", async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object."
      });
    }

    const name = typeof req.body.name === "string" ? req.body.name.trim() : "";
    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";

    const errors = [];
    if (!name || name.length < 2) {
      errors.push("Full name must be at least 2 characters.");
    } else if (name.length > 80) {
      errors.push("Full name cannot exceed 80 characters.");
    }
    if (!email || !EMAIL_REGEX.test(email)) {
      errors.push("Please enter a valid email address.");
    }
    if (!password || password.length < 6) {
      errors.push("Password must be at least 6 characters.");
    } else if (password.length > 128) {
      errors.push("Password cannot exceed 128 characters.");
    }

    if (errors.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Validation failed.",
        errors
      });
    }

    const existing = await User.findOne({ email });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists. Please log in instead."
      });
    }

    const passwordHash = await hashPassword(password);

    const user = await User.create({
      name,
      email,
      password: passwordHash,
      role: "customer", // Strictly enforce customer role on public signup
      lastLoginAt: new Date()
    });

    const token = createSessionToken(user);

    res.status(201).json({
      success: true,
      message: "Customer account created successfully.",
      token,
      user: formatAuthUser(user)
    });
  } catch (error) {
    next(error);
  }
});

// ==================== 2. LOGIN ====================
// POST /api/auth/login
// Optional `portal: "customer"` or `portal: "admin"` enforces strict role separation at login.
router.post("/login", async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object."
      });
    }

    const email = typeof req.body.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body.password === "string" ? req.body.password : "";
    const portal = typeof req.body.portal === "string" ? req.body.portal.trim().toLowerCase() : "";

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required."
      });
    }

    const user = await User.findOne({ email }).select("+password");
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password."
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: "Your account has been deactivated."
      });
    }

    const isPasswordValid = await verifyPassword(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password."
      });
    }

    // Strict portal/role separation if caller specifies expected portal
    if (portal === "customer" && user.role !== "customer") {
      return res.status(403).json({
        success: false,
        message: "This login is for Customer accounts only. Please use the Admin Dashboard."
      });
    }
    if (portal === "admin" && user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Access denied. This account does not have Admin permissions."
      });
    }

    user.lastLoginAt = new Date();
    await user.save();

    const token = createSessionToken(user);

    res.status(200).json({
      success: true,
      message: "Logged in successfully.",
      token,
      user: formatAuthUser(user)
    });
  } catch (error) {
    next(error);
  }
});

// ==================== 3. CURRENT USER PROFILE ====================
// GET /api/auth/me
router.get("/me", authenticate, async (req, res) => {
  res.status(200).json({
    success: true,
    user: formatAuthUser(req.user)
  });
});

// ==================== 4. LOGOUT ====================
// POST /api/auth/logout
// Increments tokenVersion in MongoDB so the active token is immediately invalidated.
router.post("/logout", authenticate, async (req, res, next) => {
  try {
    await User.findByIdAndUpdate(req.user._id, {
      $inc: { tokenVersion: 1 }
    });

    res.status(200).json({
      success: true,
      message: "Logged out successfully."
    });
  } catch (error) {
    next(error);
  }
});

export { router as default, ROLE_PERMISSIONS };
