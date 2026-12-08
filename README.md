# Reading List - Express + MongoDB (Mongoose) + React

Assignment 11: the Reading List application with user accounts. Every user has their own books, authors are shared, and only administrators may change or delete authors. Passwords are hashed with bcrypt and requests are authenticated with a JWT. The previous version (no accounts) is tagged `assignment10-final`.

## Install and run

You need Node.js (current LTS) and Docker.

**1. Database** (repository root):

```
docker compose up -d        # MongoDB 8 on 127.0.0.1:27017, data in a named volume
docker compose down         # stop (the data stays); add -v to delete the data
```

**2. Server** (port 3000):

```
cd server
npm install
cp .env.example .env     # Windows PowerShell: Copy-Item .env.example .env
```

Then edit `.env`. Generate a secret with:

```
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Also choose `SEED_PASSWORD` and `ADMIN_PASSWORD`. After that:

```
npm run seed             # empties books, authors and users and inserts sample data
npm run seed-admin       # creates (or updates) the administrator ADMIN_EMAIL
npm start                # or: npm run dev
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | port of the API |
| `CLIENT_ORIGIN` | `http://localhost:5173` | the single origin allowed by CORS |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/readinglist` | connection string |
| `JWT_SECRET` | none (required) | signs the tokens; at least 32 characters, otherwise the server exits |
| `JWT_EXPIRES_IN` | `1h` | lifetime of a token (`30m`, `1h`, or a number of seconds) |
| `SEED_PASSWORD` | none | password of the sample accounts (8 to 72 bytes) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | none | used by `npm run seed-admin` |

`npm run seed` creates `alice@example.com` and `bob@example.com` (normal users) and `admin@example.com` (administrator), all with `SEED_PASSWORD`. It deletes all users first, so run `seed-admin` after it. Registration always creates a normal user.

**3. Client** (port 5173):

```
cd client
npm install
cp .env.example .env
npm run dev
```

`VITE_API_URL` (example `http://localhost:3000/api`) is the base URL of the API. `.env` files are never committed.

## File organization

```
compose.yaml               MongoDB service
server/
  models/User.js           email, passwordHash (select: false), role
  models/Author.js         author schema and the shared toJSON transform
  models/Book.js           book schema with owner, unique per owner
  middleware/logger.js     one line per request: method, URL, status, duration
  middleware/auth.js       requireAuth and requireRole
  middleware/validateId.js 400 for an id that is not an ObjectId
  config.js                settings from the environment, secret check
  server.js                routes, error translation, connect-then-listen
  seed.js, seed-admin.js   sample data and the administrator
client/
  src/api/                 request.js (adds the token), auth.js, books.js, authors.js
  src/AuthContext.jsx      session, login, register, logout, useAuth
  src/ProtectedRoute.jsx   sends visitors without a session to /login
  src/pages/               LoginPage, BooksPage
  src/components/          filters, book list and form, author panel, stats
```

## Middleware order

| Order | Middleware | Reason |
| --- | --- | --- |
| 1 | `requestLogger` | it must see every request, also the ones refused later |
| 2 | `cors` | the preflight request has no token, and error answers also need the CORS headers |
| 3 | `express.json()` | the body must be parsed before a route reads it |
| 4 | public routes (register, login) | they must work without a token, so they come before `requireAuth` |
| 5 | `requireAuth` on `/api/me`, `/api/books`, `/api/stats`, `/api/authors` | a prefix also protects routes added later |
| 6 | per route: `requireRole`, `validateId`, `requireBody` | the permission is checked before the input |
| 7 | `/api` 404 fallback | only reached when no route matched |
| 8 | error handler (4 arguments) | one place that turns errors into 400, 409, 413 or 500 |

## API summary

| Route | Who | Success | Errors |
| --- | --- | --- | --- |
| `POST /api/auth/register` | anyone | 201 | 400, 409 |
| `POST /api/auth/login` | anyone | 200 `{ token, user }` | 400, 401 |
| `GET /api/me` | logged in | 200 | 401 |
| `GET /api/authors`, `GET /api/authors/:id` | logged in | 200 | 401, 404 |
| `POST /api/authors` | logged in | 201 | 400, 401, 409 |
| `PATCH` / `DELETE /api/authors/:id` | admin | 200 / 204 | 401, 403, 404, 409 |
| `/api/books` and `/api/books/:id` | the owner | 200 / 201 / 204 | 400, 401, 404, 409 |
| `GET /api/stats` | logged in (own books) | 200 | 401 |

## curl evidence

Captured against a freshly seeded database (the server ran on another port, shown here as 3000). Less important headers (`Date`, `ETag`, `Content-Length`, `Vary`, CORS and similar) are removed. `<alice>`, `<bob>` and `<admin>` stand for the token returned by the login of that account.

```
$ curl --include -X POST http://localhost:3000/api/auth/register -H 'Content-Type: application/json' -d '{"email":"Carol@Example.com","password":"carol-pass-1","role":"admin"}'
HTTP/1.1 201 Created
Content-Type: application/json; charset=utf-8

{"email":"carol@example.com","role":"user","createdAt":"2026-12-07T18:06:06.767Z","updatedAt":"2026-12-07T18:06:06.767Z","id":"6b16f58e7000089f8365905f"}


$ curl --include -X POST http://localhost:3000/api/auth/register -H 'Content-Type: application/json' -d '{"email":"carol@example.com","password":"another-pass-2"}'
HTTP/1.1 409 Conflict
Content-Type: application/json; charset=utf-8

{"error":"An account with this email already exists"}


$ curl --include -X POST http://localhost:3000/api/auth/register -H 'Content-Type: application/json' -d '{"email":"not-an-email","password":"short"}'
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8

{"error":"Validation failed","details":["email must be a valid email address","password must be at least 8 characters"]}


$ curl --include -X POST http://localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"ALICE@example.com","password":"<SEED_PASSWORD>"}'
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"token":"eyJhbGciOiJIUzI1NiIs...(shortened)","user":{"email":"alice@example.com","role":"user","createdAt":"2026-12-07T18:06:01.665Z","updatedAt":"2026-12-07T18:06:01.665Z","id":"6b16f58988a97923a78e1309"}}


$ curl --include -X POST http://localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"alice@example.com","password":"wrong-pass-1"}'
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8

{"error":"Invalid email or password"}


$ curl --include -X POST http://localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"nobody@example.com","password":"wrong-pass-1"}'
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8

{"error":"Invalid email or password"}


$ curl --include http://localhost:3000/api/me -H 'Authorization: Bearer <alice>'
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"email":"alice@example.com","role":"user","createdAt":"2026-12-07T18:06:01.665Z","updatedAt":"2026-12-07T18:06:01.665Z","id":"6b16f58988a97923a78e1309"}


$ curl --include http://localhost:3000/api/books
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8

{"error":"Authentication required"}


$ curl --include http://localhost:3000/api/me -H 'Authorization: Bearer <alice token with role edited to admin>'
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8

{"error":"Authentication required"}


$ curl --include http://localhost:3000/api/me -H 'Authorization: Bearer <token made with JWT_EXPIRES_IN=2, used 3 seconds later>'
HTTP/1.1 401 Unauthorized
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8

{"error":"Authentication required"}


$ curl --include http://localhost:3000/api/books/6b16f58988a97923a78e1316 -H 'Authorization: Bearer <alice>'
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8

{"error":"Book not found"}


$ curl --include -X POST http://localhost:3000/api/books -H 'Authorization: Bearer <alice>' -H 'Content-Type: application/json' -d '{"title":"Children of Dune","author":"6b16f58988a97923a78e130c","year":1976,"owner":"6b16f58988a97923a78e130a"}'
HTTP/1.1 201 Created
Location: /api/books/6b16f5997000089f83659061
Content-Type: application/json; charset=utf-8

{"title":"Children of Dune","owner":"6b16f58988a97923a78e1309","author":{"name":"Frank Herbert","id":"6b16f58988a97923a78e130c"},"year":1976,"genre":"other","read":false,"rating":null,"tags":[],"createdAt":"2026-12-07T18:06:17.454Z","updatedAt":"2026-12-07T18:06:17.454Z","id":"6b16f5997000089f83659061"}


# alice id: 6b16f58988a97923a78e1309   bob id: 6b16f58988a97923a78e130a

$ curl --include -X DELETE http://localhost:3000/api/authors/6b16f58988a97923a78e130c -H 'Authorization: Bearer <alice>'
HTTP/1.1 403 Forbidden
Content-Type: application/json; charset=utf-8

{"error":"You do not have permission to do this"}


$ curl --include -X DELETE http://localhost:3000/api/authors/6b16f58988a97923a78e130c -H 'Authorization: Bearer <admin>'
HTTP/1.1 409 Conflict
Content-Type: application/json; charset=utf-8

{"error":"Cannot delete an author who still has books"}


$ curl --include -X DELETE http://localhost:3000/api/authors/6b16f5997000089f83659062 -H 'Authorization: Bearer <admin>'
HTTP/1.1 204 No Content


$ curl --include http://localhost:3000/api/stats -H 'Authorization: Bearer <alice>'
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"total":6,"read":2,"unread":4,"averageRating":4.5,"byGenre":{"fantasy":2,"fiction":2,"other":1,"science":1}}


$ curl --include http://localhost:3000/api/stats -H 'Authorization: Bearer <bob>'
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8

{"total":5,"read":2,"unread":3,"averageRating":4,"byGenre":{"fantasy":2,"fiction":1,"history":2}}
```

What to notice:

- The extra `"role":"admin"` at registration was ignored, and no response contains a password hash.
- The wrong password and the unknown email answers are identical.
- The edited token was made by changing `role` in the payload and keeping the old signature. The expired token was made by a second server started with `JWT_EXPIRES_IN=2`.
- Alice asked for one of Bob's books and got `404`.
- Alice sent Bob's id as `owner`, but the new book belongs to Alice.
- The admin gets `409` for an author who still has books, and `204` for an author without books.
- `/api/stats` is different for Alice and Bob.

## mongosh evidence

Run with `docker compose exec mongo mongosh readinglist`.

```
> db.users.findOne()
{
  _id: ObjectId('6b16f58988a97923a78e1309'),
  email: 'alice@example.com',
  passwordHash: '$2b$12$knLUBK...(shortened)',
  role: 'user',
  __v: 0,
  createdAt: ISODate('2026-12-07T18:06:01.665Z'),
  updatedAt: ISODate('2026-12-07T18:06:01.665Z')
}
```

Only a bcrypt hash is stored (`$2b$12$`: algorithm and cost 12, then salt and hash), never the password.

```
> db.books.findOne()
{
  _id: ObjectId('6b16f58988a97923a78e1311'),
  title: 'Dune',
  owner: ObjectId('6b16f58988a97923a78e1309'),
  author: ObjectId('6b16f58988a97923a78e130c'),
  year: 1965,
  genre: 'fiction',
  read: true,
  rating: 5,
  tags: [ 'classic', 'space' ],
  __v: 0,
  createdAt: ISODate('2026-12-07T18:06:01.674Z'),
  updatedAt: ISODate('2026-12-07T18:06:01.674Z')
}
```

`owner` is the id of the user above. Every book query includes it, and the unique index is `{ owner, title, author }`.

## CORS preflight in the browser

From the Network tab (recorded in Microsoft Edge): because the request has an `Authorization` header, the browser first sends `OPTIONS /api/books` with `Origin: http://localhost:5173`, `Access-Control-Request-Method: GET` and `Access-Control-Request-Headers: authorization`, and no token. The server answers `204`, and only then the browser sends the `GET`, which returns `200`. The same preflight with curl:

```
$ curl --include -X OPTIONS http://localhost:3000/api/books -H 'Origin: http://localhost:5173' -H 'Access-Control-Request-Method: GET' -H 'Access-Control-Request-Headers: authorization'
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Allow-Methods: GET,POST,PUT,PATCH,DELETE
Access-Control-Allow-Headers: Content-Type,Authorization
Access-Control-Max-Age: 600
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Length: 0
```

## Reasoning questions

### 1. Order of `cors` and `requireAuth` (experiment)

In a copy of the server I moved `cors` below `requireAuth`. The browser console then showed:

```
Access to fetch at 'http://localhost:3998/api/books' from origin 'http://localhost:5173' has been blocked
by CORS policy: Response to preflight request doesn't pass access control check: No
'Access-Control-Allow-Origin' header is present on the requested resource.
```

The server log had `OPTIONS /api/books 401`. The browser sends the preflight without the `Authorization` header, so `requireAuth` refused it before `cors` could answer, and the real `GET` was never sent. Login was also blocked, because the public route answered before `cors` added its header. With `cors` first, the preflight gets `204` and the request works.

### 2. bcrypt and SHA-256 (experiment)

On my computer one SHA-256 took about 0.001 ms. One bcrypt hash took about 59 ms at cost 10, 250 ms at cost 12 and 860 ms at cost 14. A fast hash is bad for passwords, because an attacker with a stolen database can try a huge number of guesses per second. bcrypt is slow on purpose and the cost can be raised later. It also adds a random salt: hashing `same-password` twice gave two different strings, so equal passwords do not look equal and a precomputed table does not help. I use cost 12: a login takes about a quarter of a second, which a user hardly notices.

### 3. A changed role in the token (experiment)

I decoded Alice's token, changed `role` to `admin` and put it back without a new signature. `jwt.decode` happily returned `role: 'admin'`, but `jwt.verify` failed with `JsonWebTokenError: invalid signature`, and the API answered `401`. The payload is only encoded, not encrypted: anyone can read and edit it. The signature is what shows that the server made it. So `decode` must never be used for decisions. My `requireRole` also reads the role from the database user, so a changed role in the database is effective at once.

### 4. 401, 403 and 404

- **401:** the server does not know who you are, for example `GET /api/books` without a token or with an expired one.
- **403:** it knows who you are, but your role is not allowed, for example Alice deleting an author.
- **404:** Alice asking for Bob's book. A `403` would confirm that the id exists, so another user's book looks exactly like a missing one.

### 5. Login messages and timing (experiment)

A wrong password and an unknown email give the same status, header and message, so the answer does not tell which emails are registered. The time can leak it too. In a copy of the server without the dummy hash, a wrong password took about 200-265 ms, but an unknown email only 4-27 ms. With the dummy hash both took about 205-230 ms. Registration still says that an email is already taken (`409`), so this does not hide accounts completely.

### 6. Logout (experiment)

I used a token after "logging out" in the client, and `GET /api/me` still answered `200`. Logout only removes the token from the browser; the server keeps no list of tokens, so a copied token works until it expires. This is why the lifetime is short. To really revoke tokens the server would need to store something, for example a deny list or a token version number on the user. A deleted user is refused at once, because `requireAuth` loads the user on every request.

### 7. Where to keep the token

I keep it in `localStorage`. It is simple, survives a reload and is not sent automatically, so another website cannot make the browser use it (no CSRF). The risk is XSS: any script running on my page can read it. A cookie with `httpOnly` cannot be read by scripts, but the browser sends it automatically, so it needs CSRF protection (`SameSite`, a CSRF token), and XSS can still send requests while the page is open. For this assignment I accept the `localStorage` risk, avoid `dangerouslySetInnerHTML` and use short lifetimes. For a real service I would prefer an `httpOnly`, `Secure`, `SameSite` cookie.

## Self-study notes

- **72-byte limit:** bcrypt only uses the first 72 bytes. I checked that a 72-character password also matched after adding more text to it. So registration rejects longer passwords. Bytes are counted with `Buffer.byteLength`, because one character can take several bytes.
- **Dummy hash:** the server makes one hash of random text at start and compares against it when the email does not exist.
- **Secret generation:** `crypto.randomBytes(48).toString('base64url')` gives a long random secret. A short or readable secret could be guessed offline from one token.
- **`jwt.verify`:** I pass `algorithms: ["HS256"]`, so a token with `alg: none` or another algorithm is refused. `TokenExpiredError` and `NotBeforeError` are kinds of `JsonWebTokenError`, so one check turns them all into `401`. Other errors go to the error handler.
- **`WWW-Authenticate`:** a `401` should say how to authenticate, so my answers include `WWW-Authenticate: Bearer`.
- **Expired tokens for testing:** start a server with `JWT_EXPIRES_IN=2`, log in and wait three seconds, or sign a token with a negative `expiresIn` in a script.
- **Refresh tokens (not built):** a short-lived access token is used for requests, and a longer-lived refresh token only gets new access tokens. The refresh token is stored by the server, so it can be revoked.

## Challenges

- After a reload the first requests start before the effects of the provider run, so the token has to be given to the request helper while the state is created.
- A `401` can arrive late for an old token. The request helper only ends the session if the token it sent is still the current one.
- The old unique index on title and author stayed in the database, so the seed script calls `syncIndexes()`.
- `npm run seed` deletes all users, so `seed-admin` has to be run after it.
