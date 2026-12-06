import mongoose from "mongoose";
import { toJSONOptions, CASE_INSENSITIVE } from "./Author.js";

export const GENRES = ["fiction", "non-fiction", "science", "history", "fantasy", "other"];

const bookSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "title is required"],
      trim: true,
      minLength: [1, "title must be 1 to 100 characters"],
      maxLength: [100, "title must be 1 to 100 characters"],
    },
    // referenced: the user who owns this book. Set by the server, never by the client.
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "owner is required"],
    },
    // referenced: the author lives in its own collection
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Author",
      required: [true, "author is required"],
    },
    year: {
      type: Number,
      required: [true, "year is required"],
      min: [1000, "year must be 1000 or later"],
      max: [new Date().getFullYear(), "year cannot be in the future"],
      validate: {
        validator: Number.isInteger,
        message: "year must be an integer",
      },
    },
    genre: {
      type: String,
      enum: { values: GENRES, message: `genre must be one of: ${GENRES.join(", ")}` },
      default: "other",
    },
    read: { type: Boolean, default: false },
    rating: {
      type: Number,
      default: null,
      min: [1, "rating must be from 1 to 5"],
      max: [5, "rating must be from 1 to 5"],
      validate: [
        {
          validator: (value) => value === null || Number.isInteger(value),
          message: "rating must be an integer or null",
        },
        {
          // "this" is the document being saved
          validator(value) {
            return value === null || this.read === true;
          },
          message: "rating is only allowed when read is true",
        },
      ],
    },
    // embedded: small values that only make sense together with their book
    tags: {
      type: [
        {
          type: String,
          trim: true,
          lowercase: true,
          minLength: [1, "a tag must be 1 to 20 characters"],
          maxLength: [20, "a tag must be 1 to 20 characters"],
        },
      ],
      required: [true, "tags must be an array"],
      validate: {
        validator: (tags) => !tags || tags.length <= 5,
        message: "a book can have at most 5 tags",
      },
    },
  },
  { timestamps: true, toJSON: toJSONOptions },
);

// Mongoose only validates changed fields on save(). When "read" changes, the
// rating rule has to be checked again, even if the rating itself was not sent.
bookSchema.pre("validate", function () {
  if (this.isModified("read")) this.markModified("rating");
});

// The same title (ignoring case) by the same author is a duplicate, but only
// inside one user's list: two users may both own "Dune"
bookSchema.index({ owner: 1, title: 1, author: 1 }, { unique: true, collation: CASE_INSENSITIVE });

export const Book = mongoose.model("Book", bookSchema);
