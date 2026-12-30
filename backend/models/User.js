import mongoose from "mongoose";

const ALLOWED_ROLES = ["customer", "admin"];

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Full name is required."],
      trim: true,
      minlength: [2, "Full name must be at least 2 characters."],
      maxlength: [80, "Full name cannot exceed 80 characters."]
    },
    email: {
      type: String,
      required: [true, "Email address is required."],
      unique: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, "Please enter a valid email address."]
    },
    password: {
      type: String,
      required: [true, "Password is required."],
      select: false
    },
    role: {
      type: String,
      enum: {
        values: ALLOWED_ROLES,
        message: "Invalid user role."
      },
      default: "customer",
      required: true
    },
    isActive: {
      type: Boolean,
      default: true
    },
    // Incremented on logout to invalidate previously issued tokens server-side
    tokenVersion: {
      type: Number,
      default: 0
    },
    lastLoginAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      versionKey: false,
      transform: (doc, ret) => {
        ret.id = ret._id.toString();
        delete ret.password;
        delete ret.tokenVersion;
        return ret;
      }
    }
  }
);

const User = mongoose.model("User", userSchema);

export { User, ALLOWED_ROLES, EMAIL_REGEX };
