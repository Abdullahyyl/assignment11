// npm run seed: empties books, authors and users and inserts sample data.
// Safe to run repeatedly. The password of every account comes from SEED_PASSWORD.
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import { Author } from "./models/Author.js";
import { Book } from "./models/Book.js";
import { User } from "./models/User.js";
import { BCRYPT_COST, MAX_PASSWORD_BYTES, MIN_PASSWORD_LENGTH } from "./config.js";

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/readinglist";
const SEED_PASSWORD = process.env.SEED_PASSWORD ?? "";

if (SEED_PASSWORD.length < MIN_PASSWORD_LENGTH || Buffer.byteLength(SEED_PASSWORD) > MAX_PASSWORD_BYTES) {
  console.error(`Set SEED_PASSWORD in .env (${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_BYTES} bytes).`);
  process.exit(1);
}

const users = [
  { email: "alice@example.com", role: "user" },
  { email: "bob@example.com", role: "user" },
  { email: "admin@example.com", role: "admin" },
];

const authors = [
  { name: "Frank Herbert", born: 1920 },
  { name: "J.R.R. Tolkien", born: 1892 },
  { name: "Stephen Hawking", born: 1942 },
  { name: "Yuval Noah Harari", born: 1976 },
  { name: "Brandon Sanderson", born: 1975 },
];

// "owner" is an e-mail and "by" an author name: both are replaced by ids before inserting.
// Alice and Bob both own "Dune": the unique rule is per owner.
const books = [
  { owner: "alice@example.com", title: "Dune", by: "Frank Herbert", year: 1965, genre: "fiction", read: true, rating: 5, tags: ["classic", "space"] },
  { owner: "alice@example.com", title: "Dune Messiah", by: "Frank Herbert", year: 1969, genre: "fiction", tags: ["space"] },
  { owner: "alice@example.com", title: "The Hobbit", by: "J.R.R. Tolkien", year: 1937, genre: "fantasy", read: true, rating: 4, tags: ["classic", "adventure"] },
  { owner: "alice@example.com", title: "A Brief History of Time", by: "Stephen Hawking", year: 1988, genre: "science" },
  { owner: "alice@example.com", title: "Mistborn", by: "Brandon Sanderson", year: 2006, genre: "fantasy" },
  { owner: "bob@example.com", title: "Dune", by: "Frank Herbert", year: 1965, genre: "fiction" },
  { owner: "bob@example.com", title: "Sapiens", by: "Yuval Noah Harari", year: 2011, genre: "history", read: true, rating: 3 },
  { owner: "bob@example.com", title: "Homo Deus", by: "Yuval Noah Harari", year: 2015, genre: "history", tags: ["future"] },
  { owner: "bob@example.com", title: "The Way of Kings", by: "Brandon Sanderson", year: 2010, genre: "fantasy", read: true, rating: 5, tags: ["epic"] },
  { owner: "bob@example.com", title: "Elantris", by: "Brandon Sanderson", year: 2005, genre: "fantasy" },
];

try {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  await Promise.all([Author.init(), Book.init(), User.init()]);
  await Promise.all([Book.deleteMany({}), Author.deleteMany({}), User.deleteMany({})]);
  // drops an index from an older version of the schema (the unique title+author one)
  await Book.syncIndexes();

  const passwordHash = await bcrypt.hash(SEED_PASSWORD, BCRYPT_COST); // one hash, same password for all
  const createdUsers = await User.insertMany(users.map((user) => ({ ...user, passwordHash })));
  const createdAuthors = await Author.insertMany(authors);
  const userId = new Map(createdUsers.map((user) => [user.email, user._id]));
  const authorId = new Map(createdAuthors.map((author) => [author.name, author._id]));

  const createdBooks = await Book.insertMany(
    books.map(({ owner, by, ...book }) => ({ ...book, owner: userId.get(owner), author: authorId.get(by) })),
  );
  console.log(
    `Seeded ${createdUsers.length} users, ${createdAuthors.length} authors and ${createdBooks.length} books`,
  );
} catch (error) {
  console.error(`Seeding failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
