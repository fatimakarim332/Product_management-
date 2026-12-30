import express from "express";
import mongoose from "mongoose";
import { Product } from "../models/Product.js";
import { protectAdminMutations } from "../middleware/authMiddleware.js";

const router = express.Router();
const LOW_STOCK_LIMIT = 5;

// Regex special characters escape karta hai taake search query crash na kare (e.g. "C++")
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Sirf allowed fields pick karta hai request body se (empty string / null ko undefined rakhta hai taake required validation trigger ho)
function pickProductFields(body) {
  const allowed = {};

  if (body.name !== undefined) allowed.name = body.name;
  if (body.price !== undefined) {
    allowed.price = body.price === "" || body.price === null ? undefined : Number(body.price);
  }
  if (body.category !== undefined) allowed.category = body.category;
  if (body.quantity !== undefined) {
    allowed.quantity =
      body.quantity === "" || body.quantity === null ? undefined : Number(body.quantity);
  }
  if (body.description !== undefined) allowed.description = body.description;
  if (body.imageUrl !== undefined) allowed.imageUrl = body.imageUrl === null ? "" : body.imageUrl;

  return allowed;
}

// Overall inventory stats compute karta hai (filters se independent)
async function getInventoryStats() {
  const allItems = await Product.find({}, "price quantity category").lean();

  const totalProducts = allItems.length;
  let totalUnits = 0;
  let totalValue = 0;
  let lowOrOutCount = 0;
  let outOfStockCount = 0;
  const categoryCounts = {};

  for (const item of allItems) {
    totalUnits += item.quantity;
    totalValue += item.price * item.quantity;
    if (item.quantity <= LOW_STOCK_LIMIT) lowOrOutCount += 1;
    if (item.quantity === 0) outOfStockCount += 1;
    categoryCounts[item.category] = (categoryCounts[item.category] || 0) + 1;
  }

  return {
    totalProducts,
    totalUnits,
    totalValue: Number(totalValue.toFixed(2)),
    lowOrOutCount,
    outOfStockCount,
    totalCategories: Object.keys(categoryCounts).length,
    categoryCounts
  };
}

// ==================== 1. GET ALL PRODUCTS ====================
// GET /api/products?search=headphones&category=Electronics
router.get("/", async (req, res, next) => {
  try {
    const { search, category } = req.query;
    const filter = {};

    if (typeof category === "string" && category.trim() !== "" && category.toLowerCase() !== "all") {
      filter.category = category.trim();
    }

    if (typeof search === "string" && search.trim() !== "") {
      const safeRegex = new RegExp(escapeRegex(search.trim()), "i");
      filter.$or = [
        { name: safeRegex },
        { category: safeRegex },
        { description: safeRegex }
      ];
    }

    const [products, stats] = await Promise.all([
      Product.find(filter).sort({ createdAt: -1 }),
      getInventoryStats()
    ]);

    res.status(200).json({
      success: true,
      count: products.length,
      data: products,
      stats
    });
  } catch (error) {
    next(error);
  }
});

// ==================== 2. GET SINGLE PRODUCT ====================
// GET /api/products/:id
router.get("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      const error = new Error("Invalid product ID format.");
      error.statusCode = 400;
      return next(error);
    }

    const product = await Product.findById(id);

    if (!product) {
      const error = new Error(`Product not found with id: ${id}`);
      error.statusCode = 404;
      return next(error);
    }

    res.status(200).json({
      success: true,
      data: product
    });
  } catch (error) {
    next(error);
  }
});

// ==================== 3. CREATE NEW PRODUCT ====================
// POST /api/products (Admin permission enforced when token is provided or STRICT_ADMIN_AUTH=true)
router.post("/", protectAdminMutations, async (req, res, next) => {
  try {
    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
      const error = new Error("Request body must be a JSON object.");
      error.statusCode = 400;
      return next(error);
    }

    const payload = pickProductFields(req.body);
    const product = await Product.create(payload);

    res.status(201).json({
      success: true,
      message: "Product created successfully.",
      data: product
    });
  } catch (error) {
    next(error);
  }
});

// ==================== 4. UPDATE PRODUCT ====================
// PUT /api/products/:id (Admin permission enforced when token is provided or STRICT_ADMIN_AUTH=true)
router.put("/:id", protectAdminMutations, async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      const error = new Error("Invalid product ID format.");
      error.statusCode = 400;
      return next(error);
    }

    if (
      !req.body ||
      typeof req.body !== "object" ||
      Array.isArray(req.body) ||
      Object.keys(req.body).length === 0
    ) {
      const error = new Error("Please provide at least one field to update.");
      error.statusCode = 400;
      return next(error);
    }

    const updates = pickProductFields(req.body);
    if (Object.keys(updates).length === 0) {
      const error = new Error("Please provide at least one valid product field to update.");
      error.statusCode = 400;
      return next(error);
    }

    const product = await Product.findById(id);

    if (!product) {
      const error = new Error(`Product not found with id: ${id}`);
      error.statusCode = 404;
      return next(error);
    }

    Object.assign(product, updates);

    // .save() runs full Mongoose schema validators and updates `updatedAt`
    const updatedProduct = await product.save();

    res.status(200).json({
      success: true,
      message: "Product updated successfully.",
      data: updatedProduct
    });
  } catch (error) {
    next(error);
  }
});

// ==================== 5. DELETE PRODUCT ====================
// DELETE /api/products/:id (Admin permission enforced when token is provided or STRICT_ADMIN_AUTH=true)
router.delete("/:id", protectAdminMutations, async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      const error = new Error("Invalid product ID format.");
      error.statusCode = 400;
      return next(error);
    }

    const deletedProduct = await Product.findByIdAndDelete(id);

    if (!deletedProduct) {
      const error = new Error(`Product not found with id: ${id}`);
      error.statusCode = 404;
      return next(error);
    }

    res.status(200).json({
      success: true,
      message: "Product deleted successfully.",
      data: deletedProduct
    });
  } catch (error) {
    next(error);
  }
});

export default router;
