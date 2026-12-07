# Reading List — Assignment 11 (Authentication and Authorization)

The Reading List application is now **multi-user**. Users register and log in, the API recognises them through a **JSON Web Token** sent in an `Authorization: Bearer` header, every user sees and changes **only their own books**, and changing or deleting **authors** is reserved for **administrators**.

The previous assignment is tagged `assignment10-final`; the commits for this assignment come after that tag.

---

## 1. Installation and running

### Requirements
- Node.js (current LTS), npm
- Docker (MongoDB runs through `compose.yaml`)

### Database
```bash
docker compose up -d
docker ps
```
MongoDB listens on `127.0.0.1:27017`.

### Server (port 3000)
```bash
cd server
cp .env.example .env
npm install
```
Edit `server/.env`:

| Variable | Meaning |
| --- | --- |
| `PORT` | API port (default `3000`) |
| `CLIENT_ORIGIN` | The only origin allowed by CORS (`http://localhost:5173`) |
| `MONGODB_URI` | MongoDB connection string |
| `JWT_SECRET` | HS256 secret, **at least 32 characters**. Generate one with `node -p "crypto.randomBytes(48).toString('hex')"` |
| `JWT_EXPIRES_IN` | Token lifetime **with a unit**, e.g. `1h`, `15m`, `20s` |
| `SEED_PASSWORD` | Password of every account created by `npm run seed` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | The administrator created by `npm run seed-admin` |

```bash
npm run seed         # empties books, authors and users; creates alice, bob, an admin, 5 authors, 10 books
npm run seed-admin   # creates (or replaces) the administrator from ADMIN_EMAIL / ADMIN_PASSWORD
npm run dev          # node --watch --env-file=.env server.js
```
If `JWT_SECRET` is missing or shorter than 32 characters, the server prints a `FATAL` message and exits with code 1 **before** connecting or listening.

Seeded accounts: `alice@example.com` and `bob@example.com` (role `user`) and `admin@example.com` (role `admin`), all with `SEED_PASSWORD`. Running `npm run seed-admin` afterwards gives the administrator the password from `ADMIN_PASSWORD`. Administrator accounts are **only** created by these scripts, never through the API.

`bcrypt` (not `bcryptjs`) is used; it installed without problems.

### Client (port 5173)
```bash
cd client
cp .env.example .env     # VITE_API_URL=http://localhost:3000
npm install
npm run dev
```
Open http://localhost:5173 — visitors without a session are sent to `/login`.

---

## 2. File organization

```
server/
  models/User.js           email (unique, lower case), passwordHash (select: false), role
  models/Book.js           + required owner (ref User); unique index { owner, title, author }
  models/Author.js         unchanged
  models/toJSON.js         shared transform: _id -> id, removes __v and passwordHash
  middleware/logger.js     requestLogger
  middleware/validateId.js validateId
  middleware/auth.js       requireAuth, requireRole(...roles)
  server.js                configuration check, middleware order, all routes
  seed.js, seed-admin.js   seeding scripts (passwords from the environment)
client/src/
  api/request.js           shared fetch helper: adds the Bearer token, calls the unauthorized handler on 401
  api/auth.js              login, register, getMe
  api/books.js, authors.js resource calls (components never call fetch)
  AuthContext.jsx          AuthProvider + useAuth: user, token, notice, login, register, logout
  ProtectedRoute.jsx       redirects to /login and remembers the requested page
  pages/LoginPage.jsx      login / registration with a mode toggle
  pages/BooksPage.jsx      the previous application + signed-in user, log out, role-aware author panel
curl-evidence-a11.sh/.txt  the script that produced the curl evidence and its output
```

---

## 3. Middleware order

| # | Middleware | Why here |
| --- | --- | --- |
| 1 | `requestLogger` | First, so every request is logged — also preflights and 401s. Logs method, URL, status and duration on `finish`; never the body or the `Authorization` header. |
| 2 | `cors(...)` | Before `requireAuth`: the browser's `OPTIONS` preflight carries no token and must be answered with CORS headers. |
| 3 | `express.json()` | Before every route that reads a body (including login and register). |
| 4 | `POST /api/auth/register`, `POST /api/auth/login` | Public routes, registered **above** the `requireAuth` lines. |
| 5 | `app.use(prefix, requireAuth)` for `/api/me`, `/api/books`, `/api/authors`, `/api/stats` | Protection by **path prefix**: any route added later under these paths is protected automatically. |
| 6 | Routes, with `requireRole('admin')` then `validateId` on `PATCH/DELETE /api/authors/:id`, `validateId` on all other `:id` routes | The role check comes before the id check so a non-admin gets `403` without learning anything about the id. |
| 7 | `app.use('/api', ...)` 404 fallback | Unknown `/api` routes answer JSON `404`. |
| 8 | Error handler `(err, req, res, next)` | Last: malformed JSON → `400`, everything else (also a database error inside `requireAuth`) → `500` JSON. |

---

## 4. Authorization summary

- **401** (generic `{"error":"Authentication required"}` + `WWW-Authenticate: Bearer`): no token, malformed, tampered or expired token, or a token whose user no longer exists. A database error while loading the user is passed to `next(err)` → `500`.
- **403**: authenticated, but the role may not do it (`requireRole('admin')` on author changes).
- **404**: a book that does not exist **or** belongs to someone else — every book query contains `owner: req.user._id`, so both cases look identical.
- The owner is always taken from the token (`req.user._id`); `owner` is not in the list of fields copied from the body, so it is ignored on create and cannot be changed by `PUT`/`PATCH`.
- `/api/stats` starts both aggregations with `{ $match: { owner: req.user._id } }`.
- Deleting an author who still has books (of **any** user) is still `409`.
- The role used for decisions comes from the **database** user loaded by `requireAuth`, not from the token payload.

---

## 5. Testing evidence

### 5.1 curl

All requests were produced by `bash curl-evidence-a11.sh > curl-evidence-a11.txt` (server running). The script re-seeds the database, reads the passwords from `server/.env` (so no password is written in the repository) and runs 19 requests:

| # | Request | Status |
| --- | --- | --- |
| 1 | Register (no hash in the response) | 201 |
| 2 | Register with `"role":"admin"` → still `user` | 201 |
| 3 | Duplicate email (unique index, code 11000) | 409 |
| 4 | Invalid email | 400 |
| 5 | Password too short | 400 |
| 6 | Login (upper-case email) | 200 |
| 7 | Wrong password | 401 |
| 8 | Unknown email (identical to 7) | 401 |
| 9 | `GET /api/me` with a token | 200 |
| 10 | `GET /api/me` without a token | 401 |
| 11 | Tampered token | 401 |
| 12 | Expired token | 401 |
| 13 | Bob asks for Alice's book | 404 |
| 14 | Alice creates a book with Bob's id as `owner` → owner is Alice | 201 |
| 15 | Normal user deletes an author | 403 |
| 16 | Admin deletes an author who still has books | 409 |
| 17 | Admin deletes an author without books | 204 |
| 18 | `GET /api/stats` for Alice | 200 |
| 19 | `GET /api/stats` for Bob (different result) | 200 |

**How the tampered token was produced (11):** Alice's real token was split at the dots, the payload was base64url-decoded, `role` was changed to `admin`, the payload was encoded again and joined with the **original** header and signature. It was sent to `DELETE /api/authors/:id`.

**How the expired token was produced (12):** a correctly signed token for Alice was created with `jwt.sign(..., { algorithm: 'HS256', expiresIn: '1s' })` using the secret from `server/.env`, and sent two seconds later. (The same can be seen in the browser by setting `JWT_EXPIRES_IN=20s`.)

**Response 16 (409):** Frank Herbert still has books of Alice and Bob, so even the administrator gets `409`; response 17 shows the administrator's `204` for an author without books.

Full output (status line, headers and body):

```text

==================================================================
### 1. 201 Register (the response contains no passwordHash)
==================================================================
HTTP/1.1 201 Created
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Location: /api/me
Content-Type: application/json; charset=utf-8
Content-Length: 153
ETag: W/"99-VQmiiCKGi/g9dZ6lo4VbM0iHBJU"
Date: Mon, 07 Dec 2026 15:42:02 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"email":"carol@example.com","role":"user","createdAt":"2026-12-07T15:42:02.476Z","updatedAt":"2026-12-07T15:42:02.476Z","id":"6b16d3ca38b75db5e5699568"}
==================================================================
### 2. 201 Register with "role":"admin" in the body -> still a normal user
==================================================================
HTTP/1.1 201 Created
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Location: /api/me
Content-Type: application/json; charset=utf-8
Content-Length: 152
ETag: W/"98-/M2vQYFoDNnklkFEOOYTvUatidY"
Date: Mon, 07 Dec 2026 15:42:02 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"email":"dave@example.com","role":"user","createdAt":"2026-12-07T15:42:02.933Z","updatedAt":"2026-12-07T15:42:02.933Z","id":"6b16d3ca38b75db5e5699569"}
==================================================================
### 3. 409 Duplicate email (from the unique index)
==================================================================
HTTP/1.1 409 Conflict
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 55
ETag: W/"37-uvtSUE4YzkNk4uHdI8qU42HDwLI"
Date: Mon, 07 Dec 2026 15:42:03 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"A record with the same email already exists"}
==================================================================
### 4. 400 Invalid email
==================================================================
HTTP/1.1 400 Bad Request
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 79
ETag: W/"4f-eZqF39T4o8KHu4Lh3r8Zw1nvHKw"
Date: Mon, 07 Dec 2026 15:42:03 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Validation failed","details":["email must be a valid email address"]}
==================================================================
### 5. 400 Password too short
==================================================================
HTTP/1.1 400 Bad Request
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 50
ETag: W/"32-y9k1mIJNpTXmeqLFYmQC47P58VE"
Date: Mon, 07 Dec 2026 15:42:03 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"password must be at least 8 characters"}
==================================================================
### 6. 200 Login (email in upper case: compared case-insensitively)
==================================================================
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 364
ETag: W/"16c-qoNuTNS6J0T9vzxesS5lJNUSybY"
Date: Mon, 07 Dec 2026 15:42:04 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"token":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI2YjE2ZDNjYTM4Yjc1ZGI1ZTU2OTk1NjgiLCJyb2xlIjoidXNlciIsImlhdCI6MTc5NjY1ODEyNCwiZXhwIjoxNzk2NjYxNzI0fQ.f_YNtrw_z-Q-Ht-pCGYKGC1phOdM4xaJNWrT4a9aXDw","user":{"email":"carol@example.com","role":"user","createdAt":"2026-12-07T15:42:02.476Z","updatedAt":"2026-12-07T15:42:02.476Z","id":"6b16d3ca38b75db5e5699568"}}
==================================================================
### 7. 401 Login with a wrong password
==================================================================
HTTP/1.1 401 Unauthorized
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 37
ETag: W/"25-3YG4LRpklFolV4uVOnUIRm2hZA0"
Date: Mon, 07 Dec 2026 15:42:04 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Invalid email or password"}
==================================================================
### 8. 401 Login with an unknown email (identical to 7)
==================================================================
HTTP/1.1 401 Unauthorized
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 37
ETag: W/"25-3YG4LRpklFolV4uVOnUIRm2hZA0"
Date: Mon, 07 Dec 2026 15:42:05 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Invalid email or password"}
==================================================================
### 9. 200 GET /api/me with a token
==================================================================
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 153
ETag: W/"99-/fgcKwZj4oKydcGAGFW1DYcbjsw"
Date: Mon, 07 Dec 2026 15:42:05 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"email":"alice@example.com","role":"user","createdAt":"2026-12-07T15:41:59.480Z","updatedAt":"2026-12-07T15:41:59.480Z","id":"6b16d3c72b1cbeba4e92d714"}
==================================================================
### 10. 401 GET /api/me without a token
==================================================================
HTTP/1.1 401 Unauthorized
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 35
ETag: W/"23-5acMW0iwqotvKDNixkkFKwa08HY"
Date: Mon, 07 Dec 2026 15:42:05 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Authentication required"}
==================================================================
### 11. 401 Tampered token (payload role changed to admin, old signature) used to delete an author
==================================================================
Tampered payload: {"sub":"6b16d3c72b1cbeba4e92d714","role":"admin","iat":1796658120,"exp":1796661720}
HTTP/1.1 401 Unauthorized
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 35
ETag: W/"23-5acMW0iwqotvKDNixkkFKwa08HY"
Date: Mon, 07 Dec 2026 15:42:05 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Authentication required"}
==================================================================
### 12. 401 Expired token (signed with expiresIn '1s', sent 2 seconds later)
==================================================================
HTTP/1.1 401 Unauthorized
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 35
ETag: W/"23-5acMW0iwqotvKDNixkkFKwa08HY"
Date: Mon, 07 Dec 2026 15:42:07 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Authentication required"}
==================================================================
### 13. 404 Bob asks for one of Alice's books
==================================================================
HTTP/1.1 404 Not Found
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 59
ETag: W/"3b-YgfuDDzbummUm3Yk6Z1VMwUIO8Q"
Date: Mon, 07 Dec 2026 15:42:07 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Book with id 6b16d3c72b1cbeba4e92d71c not found"}
==================================================================
### 14. 201 Alice creates a book with Bob's id as "owner" -> owner is Alice (6b16d3c72b1cbeba4e92d714)
==================================================================
HTTP/1.1 201 Created
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Location: /api/books/6b16d3cf38b75db5e569956c
Content-Type: application/json; charset=utf-8
Content-Length: 300
ETag: W/"12c-ZfXnwK5OpgJRwP9LXyuV8JckdG0"
Date: Mon, 07 Dec 2026 15:42:07 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"title":"Dune Messiah","author":{"name":"Frank Herbert","id":"6b16d3c72b1cbeba4e92d717"},"owner":"6b16d3c72b1cbeba4e92d714","year":1969,"genre":"other","read":false,"rating":null,"tags":[],"createdAt":"2026-12-07T15:42:07.522Z","updatedAt":"2026-12-07T15:42:07.522Z","id":"6b16d3cf38b75db5e569956c"}
==================================================================
### 15. 403 Normal user (Alice) deletes an author
==================================================================
HTTP/1.1 403 Forbidden
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 48
ETag: W/"30-7V18oP1GwcTFPdXqJQNtLe8wFAY"
Date: Mon, 07 Dec 2026 15:42:07 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"This action requires the role: admin"}
==================================================================
### 16. 409 Administrator deletes an author who still has books (of any user)
==================================================================
HTTP/1.1 409 Conflict
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 66
ETag: W/"42-Zhe0TnHRUhK3+E0/3f4jzVGZ96s"
Date: Mon, 07 Dec 2026 15:42:07 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Cannot delete Frank Herbert: they still have 4 book(s)"}
==================================================================
### 17. 204 Administrator deletes an author without books
==================================================================
HTTP/1.1 204 No Content
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Date: Mon, 07 Dec 2026 15:42:07 GMT
Connection: keep-alive
Keep-Alive: timeout=5


==================================================================
### 18. 200 GET /api/stats for Alice
==================================================================
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 109
ETag: W/"6d-t+/Q+RQXuNup6n+h9crwbJrXsmw"
Date: Mon, 07 Dec 2026 15:42:07 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"total":6,"read":4,"unread":2,"averageRating":4.5,"byGenre":{"fantasy":2,"fiction":2,"other":1,"science":1}}
==================================================================
### 19. 200 GET /api/stats for Bob (different result)
==================================================================
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 97
ETag: W/"61-M9AaM9KcuIEYeU3kCe+h7kY6uA0"
Date: Mon, 07 Dec 2026 15:42:07 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"total":5,"read":1,"unread":4,"averageRating":3,"byGenre":{"fiction":2,"history":2,"science":1}}

```

### 5.2 mongosh (inside the container)

```bash
docker exec assignment9-mongo-1 mongosh readinglist --quiet --eval "db.users.findOne()"
```
```js
{
  _id: ObjectId('6b16d3c72b1cbeba4e92d714'),
  email: 'alice@example.com',
  passwordHash: '$2b$12$3f1KCXcgE5z4TPUO0mH15.w8Cc6nDIgEJD5rA5CB9cZHgLwqd4QRi',
  role: 'user',
  __v: 0,
  createdAt: ISODate('2026-12-07T15:41:59.480Z'),
  updatedAt: ISODate('2026-12-07T15:41:59.480Z')
}
```
What is stored: the lower-case email, the role and a **bcrypt hash**. `$2b$` is the bcrypt version, `12` is the cost factor, the next 22 characters are the random **salt** and the rest is the hash. What is **not** stored: the password itself — there is no `password` field anywhere. The hash is in the database but never leaves the API (`select: false` and the `toJSON` transform).

```bash
docker exec assignment9-mongo-1 mongosh readinglist --quiet --eval "db.books.findOne()"
```
```js
{
  _id: ObjectId('6b16d3c72b1cbeba4e92d71c'),
  title: 'Dune',
  author: ObjectId('6b16d3c72b1cbeba4e92d717'),
  owner: ObjectId('6b16d3c72b1cbeba4e92d714'),
  year: 1965,
  genre: 'fiction',
  read: true,
  rating: 5,
  tags: [ 'classic', 'space' ],
  __v: 0,
  createdAt: ISODate('2026-12-07T15:41:59.491Z'),
  updatedAt: ISODate('2026-12-07T15:41:59.491Z')
}
```
Both `author` and `owner` are stored as **ObjectId references**, not as copies of the author or user. `owner` is Alice's `_id` from the user above. The API turns `author` into `{ id, name }` with `populate`; the owner is never populated (the client does not need the user's data).

### 5.3 Preflight

Every API call from the client carries `Authorization: Bearer …`, which is not a "simple" header, so the browser first sends an `OPTIONS` preflight. In the server log every such call appears twice:

```
OPTIONS /api/books?limit=5&page=1 204 1ms
GET /api/books?limit=5&page=1 200 29ms
```

In Safari's Web Inspector (Network tab, filter `books`) the real request `GET http://localhost:3000/api/books?limit=5&page=1`, started by `request.js:44`, shows:

```text
Request
  Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI2YjE2…
  Origin: http://localhost:5173
  Sec-Fetch-Mode: cors
  Sec-Fetch-Site: same-site
Response (304 Not Modified, the ETag matched)
  Access-Control-Allow-Origin: http://localhost:5173
  Access-Control-Expose-Headers: X-Total-Count,Location
  X-Total-Count: 6
```

Safari does not list the `OPTIONS` preflight as a separate row, but the server log shows it immediately before every such request (`OPTIONS … 204`). The same preflight, reproduced with curl:

```bash
curl -s --include -X OPTIONS http://localhost:3000/api/books \
  -H "Origin: http://localhost:5173" \
  -H "Access-Control-Request-Method: GET" \
  -H "Access-Control-Request-Headers: authorization"
```
```text
HTTP/1.1 204 No Content
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin, Access-Control-Request-Headers
Access-Control-Allow-Methods: GET,HEAD,PUT,PATCH,POST,DELETE
Access-Control-Allow-Headers: authorization
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Length: 0
```
`Access-Control-Allow-Origin` allows our origin, `Access-Control-Allow-Headers: authorization` allows the token header and `Access-Control-Allow-Methods` allows the method. The preflight is answered by `cors` **before** `requireAuth`, so it needs no token.

---

## 6. Reasoning questions

**1. Order.** I moved `app.use(cors(...))` below the `requireAuth` lines and tried to log in. The first request that failed was `POST /api/auth/login`; Safari's console showed *"Origin http://localhost:5173 is not allowed by Access-Control-Allow-Origin. Status code: 200"* and *"Fetch API cannot load http://localhost:3000/api/auth/login due to access control checks"*. The login route is registered above the new `cors` line, so its response had no `Access-Control-Allow-Origin` header and the browser refused to give it to the page. Interestingly the server log showed `POST /api/auth/login 200`: the server did the work, only the browser blocked the answer. Every protected call would fail too, because its `OPTIONS` preflight (which never carries a token) would reach `requireAuth` and get a `401` without CORS headers.

**2. Hashing.** SHA-256 is designed to be fast, so an attacker with a stolen database can try billions of guesses per second; bcrypt is deliberately slow, salts every hash and has a cost factor that can be raised as computers get faster. On my computer hashing took **109 ms with cost 10, 434 ms with cost 12 and 1750 ms with cost 14** — each +1 doubles the time, so cost 14 makes every guess 16 times more expensive than cost 10. The same cost is paid by my login route for every attempt: 1.75 s per login would be slow for users and an easy way to overload the server, so I use 12 (about 0.4 s).

**3. Tampering.** I changed `role` to `admin` in the payload of Alice's token and kept the old signature (request 11). The API answered `401 Authentication required`: the signature is an HMAC of header **and** payload with the secret, so after any change `jwt.verify` recomputes a different value and throws `JsonWebTokenError: invalid signature`. `jwt.decode` would simply base64-decode the payload and return `{ role: 'admin' }` without checking anything, so anybody could make themselves admin — it must never be used for decisions. (My API additionally takes the role from the database user, not from the token.)

**4. Status codes.**
- **401** — `GET /api/me` without a token. `403` would be wrong because the server does not know who is asking (403 means "I know you, but no"); `404` would be wrong because the resource exists and the client should be told to authenticate.
- **403** — Alice (role `user`) sends `DELETE /api/authors/:id`. `401` would be wrong because her token is valid and logging in again would not help; `404` would be wrong because the author exists and she can even read it with `GET`.
- **404** — Bob asks for one of Alice's books. `403` would confirm that a book with this id exists and belongs to someone else; `401` would be wrong because Bob is authenticated. For Bob, Alice's books simply do not exist.

**5. Login messages.** A wrong password and an unknown email give exactly the same response: status `401`, body `{"error":"Invalid email or password"}`, `WWW-Authenticate: Bearer` and even the same ETag. Over five repetitions both took about **0.439–0.442 s**, because for an unknown email `bcrypt.compare` still runs against a dummy hash. Emails can still leak elsewhere: `POST /api/auth/register` answers `409` for an existing email, and without rate limiting an attacker can try many emails or passwords .

**6. Logout.** I copied the token from `localStorage`, clicked *Log out* and sent the old token with curl to `GET /api/me`: it still returned **200** with Alice's data. Logging out only deletes the token in the browser; the server keeps no list of tokens and accepts any correctly signed token until its `exp`. To really invalidate it the server would need state: a denylist of revoked token ids (`jti`) until they expire, a `tokenVersion` on the user that is increased on logout and checked in `requireAuth`, or short-lived access tokens combined with revocable refresh tokens .

**7. Token storage.** The client keeps `{ token, user }` in `localStorage` (and the token in memory in `request.js`). Any JavaScript running on the page can read `localStorage`, so an **XSS** vulnerability would let an attacker steal the token and use it from anywhere until it expires. An `httpOnly` cookie cannot be read by JavaScript, which protects the token from XSS theft, but the browser then sends it automatically with every request to the API, which brings **CSRF**: another site could make the user's browser send requests with the cookie, so `SameSite` cookies and/or CSRF tokens (and `credentials` + an exact CORS origin) would be needed.

---

## 7. Self-study notes

- **72 bytes.** bcrypt is based on the Blowfish key schedule, which only uses the first 72 bytes of the key; everything after them is ignored, so two long passwords with the same first 72 bytes would get the same hash. I reject passwords longer than 72 **bytes** with `Buffer.byteLength(password, 'utf8') > 72` (not `password.length`, because characters such as `ğ` or emoji take several bytes).
- **Timing difference.** If the email is unknown, the login route would normally answer immediately while a wrong password costs a bcrypt comparison — the time difference reveals which emails exist. At start-up I create `DUMMY_HASH = await bcrypt.hash(..., 12)` and always run `bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH)`.
- **Strong secret.** `crypto.randomBytes(48).toString('hex')` gives 96 hexadecimal characters (384 random bits). The server refuses to start with a secret shorter than 32 characters.
- **`jwt.verify`.** I pass `{ algorithms: ['HS256'] }` so a token that claims another algorithm (for example `none`) is rejected. Its errors: `TokenExpiredError` (has `expiredAt`), `NotBeforeError`, both subclasses of `JsonWebTokenError` (bad signature, malformed token, wrong algorithm). `requireAuth` turns any `JsonWebTokenError` into `401` and passes every other error to `next(err)`.
- **`WWW-Authenticate`.** RFC 9110 says a `401` response must include this header to tell the client **how** to authenticate; `Bearer` means "send a token in the Authorization header". Every 401 of my API (including the login 401) sets it.
- **Expired token for tests.** `jwt.sign(payload, secret, { expiresIn: '1s' })` and waiting two seconds (used in the evidence script), or `JWT_EXPIRES_IN=20s` in `.env` to test the client. A unit is required: `expiresIn: '3600'` (a string without a unit) would be read as milliseconds.
- **Refresh tokens (explained, not implemented).** The access token is kept short-lived (minutes). The server also issues a long-lived refresh token that it stores (or stores a hash of), usually in an `httpOnly` cookie; when the access token expires, the client sends the refresh token to get a new one. Because refresh tokens live on the server, they can be revoked on logout, which fixes the problem in question 6 without checking the database on every request.

---

## 8. Challenges

- **Old index and old data.** The previous unique index `{ title, author }` stayed in MongoDB after I changed the schema; `Model.init()` does not remove indexes, so I switched to `syncIndexes()`, which also drops indexes that are no longer in the schema. Old books had no owner, so they disappeared from every list until I re-seeded.
- **"Session expired" message disappeared.** My first version called `navigate('/login', { state: { notice } })` in the 401 handler, but clearing the session also made `ProtectedRoute` redirect to `/login` without the message, and that redirect won. I moved the message into `AuthContext` and let only `ProtectedRoute` redirect.
- **macOS bash 3.2.** In the evidence script `source <(grep … .env)` silently loaded nothing (process substitution with `source` does not work in bash 3.2), so every login failed; `eval "$(grep … .env)"` fixed it.
- **Small traps.** Running a script before saving the file, `JWT_EXPIRES_IN` needing a unit, comments with `#` and apostrophes breaking zsh commands, and Safari's developer tools (Cmd + Option + C) having different names from Chrome's.
