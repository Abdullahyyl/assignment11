// npm run seed-admin: creates (or replaces) ONE administrator.
// ADMIN_EMAIL and ADMIN_PASSWORD come from the environment. This is the only way to
// get an administrator: the API always creates normal users.
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import { User, EMAIL_PATTERN } from "./models/User.js";
import { BCRYPT_COST, MAX_PASSWORD_BYTES, MIN_PASSWORD_LENGTH } from "./config.js";

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/readinglist";
const email = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD ?? "";

if (!EMAIL_PATTERN.test(email)) {
  console.error("Set ADMIN_EMAIL in .env to a valid e-mail address.");
  process.exit(1);
}
if (password.length < MIN_PASSWORD_LENGTH || Buffer.byteLength(password) > MAX_PASSWORD_BYTES) {
  console.error(`Set ADMIN_PASSWORD in .env (${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_BYTES} bytes).`);
  process.exit(1);
}

try {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  await User.init();

  // find or create, then change and save: the whole document is validated
  const existing = await User.findOne({ email });
  const admin = existing ?? new User({ email });
  admin.passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  admin.role = "admin";
  await admin.save();
  console.log(`${existing ? "Replaced" : "Created"} administrator ${email}`);
} catch (error) {
  console.error(`seed-admin failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
