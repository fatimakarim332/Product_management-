import crypto from "crypto";
import express from "express";
import mongoose from "mongoose";
import { Order, ORDER_STATUSES } from "../models/Order.js";
import { Product } from "../models/Product.js";
import {
  authenticate,
  authorizeRoles,
  protectAdminMutations
} from "../middleware/authMiddleware.js";

const customerOrderRouter = express.Router();
const adminOrderRouter = express.Router();

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function generateOrderNumber() {
  const now = new Date();
  const datePart = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, "0"),
    String(now.getDate()).padStart(2, "0")
  ].join("");
  const randomPart = crypto.randomBytes(2).toString("hex").toUpperCase();
  return `ORD-${datePart}-${randomPart}`;
}

async function restoreProductStock(items) {
  for (const item of items) {
    try {
      await Product.findByIdAndUpdate(item.product, {
        $inc: { quantity: item.quantity }
      });
    } catch (err) {
      console.error(`Failed to restore stock for product ${item.product}:`, err.message);
    }
  }
}

function computeOrderStats(orders) {
  let totalOrders = orders.length;
  let totalRevenue = 0;
  let pendingCount = 0;
  let processingCount = 0;
  let shippedCount = 0;
  let deliveredCount = 0;
  let cancelledCount = 0;

  for (const ord of orders) {
    if (ord.status !== "Cancelled") {
      totalRevenue += Number(ord.totalPrice || 0);
    }
    if (ord.status === "Pending") pendingCount += 1;
    else if (ord.status === "Processing") processingCount += 1;
    else if (ord.status === "Shipped") shippedCount += 1;
    else if (ord.status === "Delivered") deliveredCount += 1;
    else if (ord.status === "Cancelled") cancelledCount += 1;
  }

  return {
    totalOrders,
    totalRevenue: Number(totalRevenue.toFixed(2)),
    pendingCount,
    processingCount,
    shippedCount,
    deliveredCount,
    cancelledCount
  };
}

// =========================================================================
// CUSTOMER ORDER ROUTES (/api/orders) — Customer Role Required
// =========================================================================
customerOrderRouter.use(authenticate, authorizeRoles("customer"));

// ==================== 1. PLACE NEW ORDER ====================
// POST /api/orders
customerOrderRouter.post("/", async (req, res, next) => {
  const decrementedItems = [];

  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      return res.status(400).json({
        success: false,
        message: "Request body must be a JSON object."
      });
    }

    const rawItems = Array.isArray(req.body.items) ? req.body.items : [];
    const shipping = req.body.shippingAddress || {};

    if (rawItems.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Your cart is empty. Please add at least one product before placing an order."
      });
    }

    // Validate shipping address
    const fullName = typeof shipping.fullName === "string" ? shipping.fullName.trim() : "";
    const phone = typeof shipping.phone === "string" ? shipping.phone.trim() : "";
    const address = typeof shipping.address === "string" ? shipping.address.trim() : "";
    const city = typeof shipping.city === "string" ? shipping.city.trim() : "";
    const notes = typeof shipping.notes === "string" ? shipping.notes.trim() : "";

    const shippingErrors = [];
    if (fullName.length < 2) shippingErrors.push("Recipient full name must be at least 2 characters.");
    if (phone.length < 7) shippingErrors.push("Please enter a valid phone number.");
    if (address.length < 5) shippingErrors.push("Delivery address must be at least 5 characters.");
    if (city.length < 2) shippingErrors.push("City name must be at least 2 characters.");
    if (notes.length > 400) shippingErrors.push("Order notes cannot exceed 400 characters.");

    if (shippingErrors.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Validation failed.",
        errors: shippingErrors
      });
    }

    // Consolidate duplicate product IDs
    const qtyByProductId = new Map();
    for (const entry of rawItems) {
      const productId = entry && typeof entry.productId === "string" ? entry.productId.trim() : "";
      const quantity = Number(entry && entry.quantity);

      if (!mongoose.Types.ObjectId.isValid(productId)) {
        return res.status(400).json({
          success: false,
          message: "One or more cart items have an invalid product ID."
        });
      }
      if (!Number.isInteger(quantity) || quantity < 1) {
        return res.status(400).json({
          success: false,
          message: "Each cart item quantity must be a whole number of at least 1."
        });
      }

      qtyByProductId.set(productId, (qtyByProductId.get(productId) || 0) + quantity);
    }

    // Atomically validate stock and decrement quantity from the shared MongoDB Product collection
    const verifiedItems = [];
    let totalItems = 0;
    let totalPrice = 0;

    for (const [productId, requestedQty] of qtyByProductId.entries()) {
      const productExists = await Product.findById(productId);
      if (!productExists) {
        await restoreProductStock(decrementedItems);
        return res.status(404).json({
          success: false,
          message: "One of the products in your cart is no longer available."
        });
      }

      const updatedProduct = await Product.findOneAndUpdate(
        { _id: productId, quantity: { $gte: requestedQty } },
        { $inc: { quantity: -requestedQty } },
        { new: true }
      );

      if (!updatedProduct) {
        await restoreProductStock(decrementedItems);
        return res.status(400).json({
          success: false,
          message: `Insufficient stock for "${productExists.name}". Only ${productExists.quantity} available.`
        });
      }

      decrementedItems.push({ product: updatedProduct._id, quantity: requestedQty });

      const unitPrice = Number(updatedProduct.price);
      const lineTotal = Number((unitPrice * requestedQty).toFixed(2));
      totalItems += requestedQty;
      totalPrice += lineTotal;

      verifiedItems.push({
        product: updatedProduct._id,
        name: updatedProduct.name,
        price: unitPrice,
        quantity: requestedQty,
        imageUrl: updatedProduct.imageUrl || "",
        lineTotal
      });
    }

    const order = await Order.create({
      orderNumber: generateOrderNumber(),
      customer: req.user._id,
      customerName: req.user.name,
      customerEmail: req.user.email,
      items: verifiedItems,
      totalItems,
      totalPrice: Number(totalPrice.toFixed(2)),
      shippingAddress: {
        fullName,
        phone,
        address,
        city,
        notes
      },
      paymentMethod: "Cash on Delivery",
      status: "Pending"
    });

    res.status(201).json({
      success: true,
      message: "Order placed successfully!",
      data: order
    });
  } catch (error) {
    if (decrementedItems.length > 0) {
      await restoreProductStock(decrementedItems);
    }
    next(error);
  }
});

// ==================== 2. GET LOGGED-IN CUSTOMER'S ORDERS ====================
// GET /api/orders/my
customerOrderRouter.get("/my", async (req, res, next) => {
  try {
    const orders = await Order.find({ customer: req.user._id }).sort({ createdAt: -1 });
    const stats = computeOrderStats(orders);

    res.status(200).json({
      success: true,
      count: orders.length,
      data: orders,
      stats: {
        totalOrders: stats.totalOrders,
        pendingCount: stats.pendingCount,
        deliveredCount: stats.deliveredCount,
        cancelledCount: stats.cancelledCount,
        totalSpent: stats.totalRevenue
      }
    });
  } catch (error) {
    next(error);
  }
});

// ==================== 3. GET SINGLE CUSTOMER ORDER ====================
// GET /api/orders/my/:id
customerOrderRouter.get("/my/:id", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID format."
      });
    }

    const order = await Order.findOne({ _id: id, customer: req.user._id });
    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found."
      });
    }

    res.status(200).json({
      success: true,
      data: order
    });
  } catch (error) {
    next(error);
  }
});

// ==================== 4. CANCEL OWN PENDING ORDER ====================
// PATCH /api/orders/my/:id/cancel
customerOrderRouter.patch("/my/:id/cancel", async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID format."
      });
    }

    const order = await Order.findOne({ _id: id, customer: req.user._id });
    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found."
      });
    }

    if (order.status !== "Pending") {
      return res.status(400).json({
        success: false,
        message: `Only Pending orders can be cancelled. Current status: ${order.status}.`
      });
    }

    order.status = "Cancelled";
    await order.save();
    await restoreProductStock(order.items);

    res.status(200).json({
      success: true,
      message: "Order cancelled and product stock restored.",
      data: order
    });
  } catch (error) {
    next(error);
  }
});

// =========================================================================
// ADMIN ORDER ROUTES (/api/admin/orders)
// Customer tokens are ALWAYS blocked with 403 Forbidden.
// Legacy Admin Dashboard continues working when STRICT_ADMIN_AUTH is false.
// =========================================================================
adminOrderRouter.use(protectAdminMutations);

// ==================== 1. GET ALL CUSTOMER ORDERS ====================
// GET /api/admin/orders?status=Pending&search=ORD-
adminOrderRouter.get("/", async (req, res, next) => {
  try {
    const { status, search } = req.query;
    const filter = {};

    if (typeof status === "string" && status.trim() !== "" && status.toLowerCase() !== "all") {
      filter.status = status.trim();
    }

    if (typeof search === "string" && search.trim() !== "") {
      const safeRegex = new RegExp(escapeRegex(search.trim()), "i");
      filter.$or = [
        { orderNumber: safeRegex },
        { customerName: safeRegex },
        { customerEmail: safeRegex },
        { "shippingAddress.city": safeRegex },
        { "items.name": safeRegex }
      ];
    }

    const [orders, allOrdersForStats] = await Promise.all([
      Order.find(filter).sort({ createdAt: -1 }),
      Order.find({}, "status totalPrice").lean()
    ]);

    res.status(200).json({
      success: true,
      count: orders.length,
      data: orders,
      stats: computeOrderStats(allOrdersForStats)
    });
  } catch (error) {
    next(error);
  }
});

// ==================== 2. UPDATE ORDER STATUS ====================
// PATCH /api/admin/orders/:id/status
adminOrderRouter.patch("/:id/status", async (req, res, next) => {
  try {
    const { id } = req.params;
    const newStatus = req.body && typeof req.body.status === "string" ? req.body.status.trim() : "";

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid order ID format."
      });
    }

    if (!ORDER_STATUSES.includes(newStatus)) {
      return res.status(400).json({
        success: false,
        message: `Invalid status. Allowed values: ${ORDER_STATUSES.join(", ")}.`
      });
    }

    const order = await Order.findById(id);
    if (!order) {
      return res.status(404).json({
        success: false,
        message: "Order not found."
      });
    }

    const previousStatus = order.status;
    if (previousStatus === "Cancelled" && newStatus !== "Cancelled") {
      return res.status(400).json({
        success: false,
        message: "Cannot reopen a cancelled order because its stock has already been restored."
      });
    }

    order.status = newStatus;
    await order.save();

    if (previousStatus !== "Cancelled" && newStatus === "Cancelled") {
      await restoreProductStock(order.items);
    }

    res.status(200).json({
      success: true,
      message: `Order status updated to "${newStatus}".`,
      data: order
    });
  } catch (error) {
    next(error);
  }
});

export { customerOrderRouter, adminOrderRouter };
