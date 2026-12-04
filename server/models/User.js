import mongoose from "mongoose";
import { toJSONOptions } from "./Author.js";

export const ROLES = ["user", "admin"];

// "something@something.something" without spaces: a plausible address, not a proof
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, "email is required"],
      trim: true,
      lowercase: true, // stored in lower case, so the unique index is case-insensitive
      maxLength: [254, "email must be at most 254 characters"],
      match: [EMAIL_PATTERN, "email must be a valid email address"],
    },
    // There is no "password" field: only the bcrypt hash is stored,
    // and it is left out of every query unless .select("+passwordHash") is used.
    passwordHash: {
      type: String,
      required: [true, "passwordHash is required"],
      select: false,
    },
    role: {
      type: String,
      enum: { values: ROLES, message: `role must be one of: ${ROLES.join(", ")}` },
      default: "user",
    },
  },
  { timestamps: true, toJSON: toJSONOptions },
);

userSchema.index({ email: 1 }, { unique: true });

export const User = mongoose.model("User", userSchema);
