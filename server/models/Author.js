import mongoose from "mongoose";

// Shared toJSON transform (Book, Author and User): expose "id", hide "_id", "__v"
// and, for users, the password hash
export const toJSONOptions = {
  transform(doc, ret) {
    ret.id = ret._id.toString();
    delete ret._id;
    delete ret.__v;
    delete ret.passwordHash;
    return ret;
  },
};

// Case-insensitive comparison for unique indexes and alphabetical sorting
export const CASE_INSENSITIVE = { locale: "en", strength: 2 };

const authorSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "name is required"],
      trim: true,
      minLength: [1, "name must be 1 to 100 characters"],
      maxLength: [100, "name must be 1 to 100 characters"],
    },
    born: {
      type: Number,
      min: [1000, "born must be 1000 or later"],
      max: [new Date().getFullYear(), "born cannot be in the future"],
      validate: {
        validator: (value) => value === null || Number.isInteger(value),
        message: "born must be an integer",
      },
    },
  },
  { timestamps: true, toJSON: toJSONOptions },
);

authorSchema.index({ name: 1 }, { unique: true, collation: CASE_INSENSITIVE });

export const Author = mongoose.model("Author", authorSchema);
