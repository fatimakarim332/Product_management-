import mongoose from "mongoose";

const ALLOWED_CATEGORIES = [
  "Electronics",
  "Clothing",
  "Home & Kitchen",
  "Accessories",
  "Books",
  "Sports",
  "Other"
];

function isValidHttpUrl(value) {
  if (!value) return true; // Optional field
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

// Product Schema: database document ka structure aur validation rules
const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Product name is required."],
      trim: true,
      minlength: [2, "Product name must be at least 2 characters."]
    },
    price: {
      type: Number,
      required: [true, "Price is required."],
      min: [0.01, "Price must be greater than 0."]
    },
    category: {
      type: String,
      required: [true, "Category is required."],
      trim: true,
      enum: {
        values: ALLOWED_CATEGORIES,
        message: "Please select a valid category."
      }
    },
    quantity: {
      type: Number,
      required: [true, "Quantity is required."],
      min: [0, "Quantity cannot be negative."],
      validate: {
        validator: Number.isInteger,
        message: "Quantity must be a whole number (0 or more)."
      }
    },
    description: {
      type: String,
      required: [true, "Description is required."],
      trim: true,
      minlength: [10, "Description must be at least 10 characters."]
    },
    imageUrl: {
      type: String,
      default: "",
      trim: true,
      validate: {
        validator: isValidHttpUrl,
        message: "Image URL must start with http:// or https://"
      }
    }
  },
  {
    // Automatically adds createdAt & updatedAt fields
    timestamps: true,
    // JSON response mein clean `id` field add karta hai aur `__v` remove karta hai
    toJSON: {
      virtuals: true,
      versionKey: false,
      transform: (doc, ret) => {
        ret.id = ret._id.toString();
        return ret;
      }
    }
  }
);

const Product = mongoose.model("Product", productSchema);

export { Product, ALLOWED_CATEGORIES };
