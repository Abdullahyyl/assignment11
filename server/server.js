import { randomBytes } from "node:crypto";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { Author, CASE_INSENSITIVE } from "./models/Author.js";
import { Book, GENRES } from "./models/Book.js";
import { User, EMAIL_PATTERN } from "./models/User.js";
import { requestLogger } from "./middleware/logger.js";
import { requireAuth, requireRole } from "./middleware/auth.js";
import { validateId } from "./middleware/validateId.js";
import {
  BCRYPT_COST,
  JWT_EXPIRES_IN,
  JWT_SECRET,
  MAX_PASSWORD_BYTES,
  MIN_PASSWORD_LENGTH,
  assertJwtSecret,
} from "./config.js";

// A missing or weak secret stops the server before anything else happens
assertJwtSecret();

const app = express();
const PORT = process.env.PORT || 3000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";
const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/readinglist";

// Login compares the password with this hash when the email is unknown, so an
// unknown email takes as long as a wrong password
const DUMMY_HASH = await bcrypt.hash(randomBytes(16).toString("hex"), BCRYPT_COST);

// --- Middleware, in this order ------------------------------------------
// 1. the logger sees every request, even the ones refused later
app.use(requestLogger);
// 2. CORS answers the browser's preflight (OPTIONS) request, which carries no token
app.use(
  cors({
    origin: CLIENT_ORIGIN,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    exposedHeaders: ["X-Total-Count", "Location"],
    maxAge: 600,
  }),
);
// 3. the body is parsed before any route reads it
app.use(express.json());

// --- Helpers -----------------------------------------------------------

function sendError(res, status, message) {
  return res.status(status).json({ error: message });
}

// The one place where database errors become HTTP errors. Every route reaches it:
// Express 5 forwards the rejected promise of an async handler to the error middleware.
function translateDbError(error) {
  if (error.name === "ValidationError") {
    const details = Object.values(error.errors).map((e) =>
      e.name === "CastError" ? `${e.path} has an invalid value` : e.message,
    );
    return { status: 400, body: { error: "Validation failed", details } };
  }
  if (error.name === "CastError") {
    return { status: 400, body: { error: `${error.path} has an invalid value` } };
  }
  if (error.code === 11000) {
    let message = "A book with this title and author already exists";
    if (error.keyPattern?.email) message = "An account with this email already exists";
    if (error.keyPattern?.name) message = "An author with this name already exists";
    return { status: 409, body: { error: message } };
  }
  return null;
}

const isObjectId = (value) => mongoose.isObjectIdOrHexString(value);

const isPlainObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

// Only known fields are copied, so "id", "_id", "owner", "role" ... from a body are ignored
function pickFields(body, fields) {
  return Object.fromEntries(fields.filter((key) => key in body).map((key) => [key, body[key]]));
}

const BOOK_FIELDS = ["title", "author", "year", "genre", "read", "rating", "tags"];
const AUTHOR_FIELDS = ["name", "born"];

// Returns an error message if "author" was sent but is not an existing author.
// A missing author is left to the schema's "required" rule.
async function checkAuthor(author) {
  if (author === undefined || author === null || author === "") return null;
  if (!isObjectId(author) || !(await Author.exists({ _id: author }))) {
    return "author must be the id of an existing author";
  }
  return null;
}

// Body routes need a JSON object
function requireBody(req, res, next) {
  if (!isPlainObject(req.body)) return sendError(res, 400, "Request body must be a JSON object");
  next();
}

// --- Public routes: registered BEFORE requireAuth ----------------------

app.post("/api/auth/register", requireBody, async (req, res) => {
  const { email, password } = req.body; // any "role" in the body is never read
  const details = [];
  if (typeof email !== "string") {
    details.push("email must be a string");
  } else if (!EMAIL_PATTERN.test(email.trim()) || email.trim().length > 254) {
    details.push("email must be a valid email address");
  }
  if (typeof password !== "string") {
    details.push("password must be a string");
  } else if (password.length < MIN_PASSWORD_LENGTH) {
    details.push(`password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  } else if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    details.push(`password must be at most ${MAX_PASSWORD_BYTES} bytes`);
  }
  if (details.length > 0) {
    return res.status(400).json({ error: "Validation failed", details });
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  // only these two fields are passed: the role is always "user"
  const user = await User.create({ email, passwordHash });
  res.status(201).json(user); // toJSON removes passwordHash
});

function invalidCredentials(res) {
  res.set("WWW-Authenticate", "Bearer");
  return sendError(res, 401, "Invalid email or password");
}

app.post("/api/auth/login", requireBody, async (req, res) => {
  const { email, password } = req.body;
  // strings only: an object here could become a MongoDB query operator
  if (typeof email !== "string" || typeof password !== "string") {
    return sendError(res, 400, "email and password must be strings");
  }
  // no account can have such a password (see register), and bcrypt would cut it
  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) return invalidCredentials(res);

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select("+passwordHash");
  // always one bcrypt comparison, with a dummy hash when there is no such user
  const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !matches) return invalidCredentials(res); // same answer for both cases

  // the token carries the user id (sub) and the role: nothing else
  const token = jwt.sign({ role: user.role }, JWT_SECRET, {
    algorithm: "HS256",
    subject: user.id,
    expiresIn: JWT_EXPIRES_IN,
  });
  res.json({ token, user });
});

// --- Authentication: applied to whole path prefixes ---------------------
// Everything under these prefixes needs a valid token, including routes added later.
app.use(["/api/me", "/api/books", "/api/stats", "/api/authors"], requireAuth);

app.get("/api/me", (req, res) => {
  res.json(req.user);
});

// --- Authors (shared by all users) ---------------------------------------

app.get("/api/authors", async (req, res) => {
  const authors = await Author.find().sort({ name: 1 }).collation(CASE_INSENSITIVE);
  res.json(authors);
});

app.get("/api/authors/:id", validateId, async (req, res) => {
  const author = await Author.findById(req.params.id);
  if (!author) return sendError(res, 404, "Author not found");
  res.json(author);
});

app.post("/api/authors", requireBody, async (req, res) => {
  const author = await Author.create(pickFields(req.body, AUTHOR_FIELDS));
  res.status(201).location(`/api/authors/${author.id}`).json(author);
});

// changing or deleting an author is for administrators only
app.patch("/api/authors/:id", requireRole("admin"), validateId, requireBody, async (req, res) => {
  const changes = pickFields(req.body, AUTHOR_FIELDS);
  if (Object.keys(changes).length === 0) {
    return sendError(res, 400, "Send at least one of: name, born");
  }
  const author = await Author.findById(req.params.id);
  if (!author) return sendError(res, 404, "Author not found");
  author.set(changes);
  await author.save();
  res.json(author);
});

app.delete("/api/authors/:id", requireRole("admin"), validateId, async (req, res) => {
  const author = await Author.findById(req.params.id);
  if (!author) return sendError(res, 404, "Author not found");
  // referential integrity is our job: books of ANY user count
  if (await Book.exists({ author: author._id })) {
    return sendError(res, 409, "Cannot delete an author who still has books");
  }
  await author.deleteOne();
  res.status(204).end();
});

// --- Books (every query includes the owner) ---------------------------

const SORT_FIELDS = ["title", "year", "rating", "createdAt"];

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Validates the query string and turns it into a filter, sort and page
function parseListQuery(query) {
  const names = ["genre", "read", "author", "tag", "q", "sort", "order", "limit", "page"];
  for (const name of names) {
    if (name in query && typeof query[name] !== "string") {
      return { error: `query parameter "${name}" must be given exactly once` };
    }
  }

  const { genre, read, author, tag, q, sort = "createdAt", order = "asc" } = query;
  const { limit = "10", page = "1" } = query;
  const filter = {};

  if (genre !== undefined) {
    if (!GENRES.includes(genre)) return { error: `genre must be one of: ${GENRES.join(", ")}` };
    filter.genre = genre;
  }
  if (read !== undefined) {
    if (read !== "true" && read !== "false") return { error: 'read must be "true" or "false"' };
    filter.read = read === "true";
  }
  if (author !== undefined) {
    if (!isObjectId(author)) return { error: "author must be a valid author id" };
    filter.author = author;
  }
  if (tag !== undefined) {
    if (tag.trim() === "") return { error: "tag must not be empty" };
    filter.tags = tag.trim().toLowerCase();
  }
  if (q !== undefined && q.trim() !== "") {
    filter.title = { $regex: escapeRegex(q.trim()), $options: "i" };
  }
  if (!SORT_FIELDS.includes(sort)) return { error: `sort must be one of: ${SORT_FIELDS.join(", ")}` };
  if (order !== "asc" && order !== "desc") return { error: 'order must be "asc" or "desc"' };

  const limitNumber = /^\d+$/.test(limit) ? Number(limit) : NaN;
  if (!(limitNumber >= 1 && limitNumber <= 50)) return { error: "limit must be an integer from 1 to 50" };
  const pageNumber = /^\d{1,9}$/.test(page) ? Number(page) : NaN;
  if (!(pageNumber >= 1)) return { error: "page must be an integer of 1 or more" };

  return { filter, sort, direction: order === "desc" ? -1 : 1, limit: limitNumber, page: pageNumber };
}

app.get("/api/books", async (req, res) => {
  const { error, filter, sort, direction, limit, page } = parseListQuery(req.query);
  if (error) return sendError(res, 400, error);

  const mine = { ...filter, owner: req.user._id }; // only the caller's books
  const pageQuery = Book.find(mine)
    .sort({ [sort]: direction, _id: 1 }) // _id keeps paging stable for equal values
    .skip((page - 1) * limit)
    .limit(limit)
    .populate("author", "name");
  if (sort === "title") pageQuery.collation(CASE_INSENSITIVE);

  // the page and the total of the SAME filter, at the same time
  const [books, total] = await Promise.all([pageQuery, Book.countDocuments(mine)]);
  res.set("X-Total-Count", String(total)).json(books);
});

// A book that does not exist and a book of another user look the same: 404
app.get("/api/books/:id", validateId, async (req, res) => {
  const book = await Book.findOne({ _id: req.params.id, owner: req.user._id }).populate("author", "name");
  if (!book) return sendError(res, 404, "Book not found");
  res.json(book);
});

app.post("/api/books", requireBody, async (req, res) => {
  const data = pickFields(req.body, BOOK_FIELDS);
  const authorError = await checkAuthor(data.author);
  if (authorError) return sendError(res, 400, authorError);

  // the owner is the authenticated user, whatever the body says
  const book = await Book.create({ ...data, owner: req.user._id });
  await book.populate("author", "name");
  res.status(201).location(`/api/books/${book.id}`).json(book);
});

// find -> change -> save(), so the whole document is validated.
// "owner" is not in BOOK_FIELDS, so it cannot be changed here.
async function updateBook(req, res, changes) {
  const book = await Book.findOne({ _id: req.params.id, owner: req.user._id });
  if (!book) return sendError(res, 404, "Book not found");
  const authorError = await checkAuthor(changes.author);
  if (authorError) return sendError(res, 400, authorError);

  book.set(changes);
  await book.save();
  await book.populate("author", "name");
  res.json(book);
}

app.put("/api/books/:id", validateId, requireBody, async (req, res) => {
  const body = req.body;
  // a PUT replaces the book: omitted optional fields return to their defaults,
  // omitted required fields become undefined and fail validation
  await updateBook(req, res, {
    title: body.title,
    author: body.author,
    year: body.year,
    genre: body.genre ?? "other",
    read: body.read ?? false,
    rating: body.rating ?? null,
    tags: body.tags ?? [],
  });
});

app.patch("/api/books/:id", validateId, requireBody, async (req, res) => {
  const changes = pickFields(req.body, BOOK_FIELDS);
  if (Object.keys(changes).length === 0) {
    return sendError(res, 400, `Send at least one of: ${BOOK_FIELDS.join(", ")}`);
  }
  await updateBook(req, res, changes);
});

app.delete("/api/books/:id", validateId, async (req, res) => {
  const book = await Book.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
  if (!book) return sendError(res, 404, "Book not found");
  res.status(204).end();
});

// --- Statistics: computed by the database from the caller's books only ---

app.get("/api/stats", async (req, res) => {
  const [result] = await Book.aggregate([
    { $match: { owner: req.user._id } },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              read: { $sum: { $cond: ["$read", 1, 0] } },
              averageRating: { $avg: "$rating" }, // ignores null ratings
            },
          },
        ],
        byGenre: [{ $group: { _id: "$genre", count: { $sum: 1 } } }, { $sort: { _id: 1 } }],
      },
    },
  ]);
  const { total = 0, read = 0, averageRating = null } = result.totals[0] ?? {};
  res.json({
    total,
    read,
    unread: total - read,
    averageRating: averageRating === null ? null : Math.round(averageRating * 100) / 100,
    byGenre: Object.fromEntries(result.byGenre.map((g) => [g._id, g.count])),
  });
});

// --- 404 fallback for /api (registered after all routes, Express 5 safe) ---

app.use("/api", (req, res) => {
  sendError(res, 404, "Not found");
});

// --- Error-handling middleware (four parameters, registered last) ---

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return sendError(res, 400, "Malformed JSON in request body");
  }
  if (err.type === "entity.too.large") {
    return sendError(res, 413, "Request body is too large");
  }
  const known = translateDbError(err);
  if (known) return res.status(known.status).json(known.body);

  console.error(err); // full error stays on the server
  sendError(res, 500, "Something went wrong");
});

// --- Start: connect and build the indexes BEFORE listening -------------

try {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  await Promise.all([Author.init(), Book.init(), User.init()]);
} catch (error) {
  console.error(`Could not connect to MongoDB: ${error.message}`);
  console.error("Is it running? Try: docker compose up -d");
  process.exit(1);
}

app.listen(PORT, () => {
  console.log(`API running at http://localhost:${PORT} (allowed origin: ${CLIENT_ORIGIN})`);
});
