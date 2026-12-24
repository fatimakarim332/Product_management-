import "dotenv/config";
import mongoose from "mongoose";
import connectDB from "./config/db.js";
import { Product } from "./models/Product.js";

const SAMPLE_PRODUCTS = [
  {
    name: "Wireless Headphones Pro",
    price: 129.99,
    category: "Electronics",
    quantity: 18,
    description:
      "Bluetooth 5.3 over-ear headphones with active noise cancellation and 30-hour battery.",
    imageUrl: ""
  },
  {
    name: "Cotton Crewneck T-Shirt",
    price: 24.5,
    category: "Clothing",
    quantity: 4,
    description:
      "Soft breathable 100% combed cotton t-shirt suitable for everyday casual wear.",
    imageUrl: ""
  },
  {
    name: "Ceramic Coffee Mug Set",
    price: 34.0,
    category: "Home & Kitchen",
    quantity: 12,
    description:
      "Minimalist matte-finish set of 4 microwave-safe ceramic mugs (350ml each).",
    imageUrl: ""
  },
  {
    name: "Leather Laptop Sleeve",
    price: 49.99,
    category: "Accessories",
    quantity: 0,
    description:
      "Slim water-resistant protective sleeve compatible with 14-inch and 15-inch laptops.",
    imageUrl: ""
  },
  {
    name: "JavaScript Handbook",
    price: 29.0,
    category: "Books",
    quantity: 9,
    description:
      "Beginner-friendly practical guide covering modern ES6+, DOM manipulation, and async code.",
    imageUrl: ""
  }
];

async function seedDatabase() {
  try {
    await connectDB();

    const existingCount = await Product.countDocuments();
    if (existingCount > 0) {
      console.log(`Database already has ${existingCount} product(s). Skipping seed.`);
    } else {
      await Product.insertMany(SAMPLE_PRODUCTS);
      console.log(`Seeded ${SAMPLE_PRODUCTS.length} sample products into MongoDB!`);
    }
  } catch (error) {
    console.error("Seed failed:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

seedDatabase();
