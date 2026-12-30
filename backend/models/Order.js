import mongoose from "mongoose";

const ORDER_STATUSES = [
  "Pending",
  "Processing",
  "Shipped",
  "Delivered",
  "Cancelled"
];

const PAYMENT_METHODS = ["Cash on Delivery"];

const orderItemSchema = new mongoose.Schema(
  {
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      required: true
    },
    name: {
      type: String,
      required: true,
      trim: true
    },
    price: {
      type: Number,
      required: true,
      min: [0.01, "Item price must be greater than 0."]
    },
    quantity: {
      type: Number,
      required: true,
      min: [1, "Item quantity must be at least 1."],
      validate: {
        validator: Number.isInteger,
        message: "Item quantity must be a whole number."
      }
    },
    imageUrl: {
      type: String,
      default: "",
      trim: true
    },
    lineTotal: {
      type: Number,
      required: true,
      min: [0.01, "Line total must be greater than 0."]
    }
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      trim: true
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    customerName: {
      type: String,
      required: true,
      trim: true
    },
    customerEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true
    },
    items: {
      type: [orderItemSchema],
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: "Order must contain at least one item."
      }
    },
    totalItems: {
      type: Number,
      required: true,
      min: [1, "Order must have at least 1 item."]
    },
    totalPrice: {
      type: Number,
      required: true,
      min: [0.01, "Total price must be greater than 0."]
    },
    shippingAddress: {
      fullName: {
        type: String,
        required: [true, "Recipient full name is required."],
        trim: true,
        minlength: [2, "Recipient name must be at least 2 characters."]
      },
      phone: {
        type: String,
        required: [true, "Phone number is required."],
        trim: true,
        minlength: [7, "Please enter a valid phone number."]
      },
      address: {
        type: String,
        required: [true, "Delivery address is required."],
        trim: true,
        minlength: [5, "Please enter a complete delivery address."]
      },
      city: {
        type: String,
        required: [true, "City is required."],
        trim: true,
        minlength: [2, "Please enter a valid city name."]
      },
      notes: {
        type: String,
        default: "",
        trim: true,
        maxlength: [400, "Order notes cannot exceed 400 characters."]
      }
    },
    paymentMethod: {
      type: String,
      enum: PAYMENT_METHODS,
      default: "Cash on Delivery"
    },
    status: {
      type: String,
      enum: {
        values: ORDER_STATUSES,
        message: "Invalid order status."
      },
      default: "Pending",
      index: true
    }
  },
  {
    timestamps: true,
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

const Order = mongoose.model("Order", orderSchema);

export { Order, ORDER_STATUSES, PAYMENT_METHODS };
