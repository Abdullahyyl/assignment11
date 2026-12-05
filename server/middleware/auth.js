import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { User } from "../models/User.js";
import { JWT_SECRET } from "../config.js";

// One generic answer for every kind of bad token
function unauthorized(res) {
  res.set("WWW-Authenticate", "Bearer");
  return res.status(401).json({ error: "Authentication required" });
}

// Reads "Authorization: Bearer <token>", verifies it and sets req.user.
// A client mistake is a 401. Any other error (for example the database being
// down) goes to the error handler with next(err) and becomes a 500.
export async function requireAuth(req, res, next) {
  const match = /^Bearer\s+(\S+)$/i.exec(req.get("Authorization") ?? "");
  if (!match) return unauthorized(res);

  let payload;
  try {
    // the algorithm is pinned: a token that says "alg: none" is refused
    payload = jwt.verify(match[1], JWT_SECRET, { algorithms: ["HS256"] });
  } catch (error) {
    // malformed, tampered, expired (TokenExpiredError is a JsonWebTokenError too)
    if (error instanceof jwt.JsonWebTokenError) return unauthorized(res);
    return next(error);
  }

  if (!mongoose.isObjectIdOrHexString(payload.sub)) return unauthorized(res);

  try {
    const user = await User.findById(payload.sub);
    if (!user) return unauthorized(res); // the account was deleted after the token was issued
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

// requireRole("admin") returns a middleware. It must run after requireAuth.
// The role is read from the database user, not from the token, so a changed
// role is effective immediately.
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(new Error("requireRole must run after requireAuth"));
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: "You do not have permission to do this" });
    }
    next();
  };
}
