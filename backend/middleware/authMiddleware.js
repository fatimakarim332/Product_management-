import { User } from "../models/User.js";
import { verifyToken } from "../utils/auth.js";

function extractBearerToken(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== "string") return null;

  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") {
    return null;
  }
  return parts[1];
}

// Loads & validates authenticated user from MongoDB (rejects expired or logged-out tokens)
async function resolveUserFromToken(token) {
  const payload = verifyToken(token);
  if (!payload.sub) {
    throw new Error("Invalid token payload.");
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    throw new Error("Account no longer exists.");
  }
  if (!user.isActive) {
    throw new Error("This account has been deactivated.");
  }
  if (typeof payload.ver !== "number" || payload.ver !== user.tokenVersion) {
    throw new Error("Session has ended. Please log in again.");
  }

  return user;
}

// Requires a valid logged-in user token (401 otherwise)
async function authenticate(req, res, next) {
  const token = extractBearerToken(req);

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Authentication required. Please log in first."
    });
  }

  try {
    req.user = await resolveUserFromToken(token);
    req.authToken = token;
    next();
  } catch (error) {
    return res.status(401).json({
      success: false,
      message: error.message || "Invalid or expired session. Please log in again."
    });
  }
}

// Role-based access control guard (403 if role does not match)
function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication required."
      });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: `Access denied. Required role: ${allowedRoles.join(" or ")}.`
      });
    }

    next();
  };
}

// Protects existing Admin product mutation routes (POST, PUT, DELETE /api/products):
// - Always blocks Customer tokens with 403 Forbidden.
// - Rejects invalid Authorization headers with 401 Unauthorized.
// - When STRICT_ADMIN_AUTH=true in backend/.env, unauthenticated requests are also blocked with 401.
// - By default (STRICT_ADMIN_AUTH not true), legacy Admin Dashboard requests without a token keep working safely.
async function protectAdminMutations(req, res, next) {
  const authHeader = req.headers.authorization;

  if (authHeader !== undefined) {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Invalid Authorization header format."
      });
    }

    try {
      const user = await resolveUserFromToken(token);
      if (user.role !== "admin") {
        return res.status(403).json({
          success: false,
          message: "Permission denied. Customers cannot create, edit, or delete products."
        });
      }
      req.user = user;
      return next();
    } catch (error) {
      return res.status(401).json({
        success: false,
        message: error.message || "Invalid or expired token."
      });
    }
  }

  if (String(process.env.STRICT_ADMIN_AUTH).toLowerCase() === "true") {
    return res.status(401).json({
      success: false,
      message: "Admin authentication required to modify products."
    });
  }

  next();
}

export { authenticate, authorizeRoles, protectAdminMutations };
