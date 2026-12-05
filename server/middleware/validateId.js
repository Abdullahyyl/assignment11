import mongoose from "mongoose";

// A malformed ":id" never reaches the database
export function validateId(req, res, next) {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res.status(400).json({ error: "id must be a valid ObjectId" });
  }
  next();
}
