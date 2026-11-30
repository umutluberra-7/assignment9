# Reading List — Assignment 10 (MongoDB + Mongoose)

> **Assignment 10 starts after the `assignment9-final` tag.** Every commit after that tag belongs to this assignment.
> The database runs locally with **Docker Compose** (no Atlas).
> The Compose file is called `compose.yaml` (the name used in the project structure of the assignment and the default name Docker Compose looks for).

---

## 1. How to install and run

### Requirements
- Node.js (current LTS)
- Docker Desktop (for `docker compose`)

### Database (MongoDB 8 in Docker)
From the repository root:

```bash
docker compose up -d        # starts MongoDB on 127.0.0.1:27017 (this computer only)
docker compose ps           # STATUS should be "Up"
```

The data lives in the named volume `mongo-data`, so it survives `docker compose down` (but not `docker compose down -v`).

### Server (Express 5 + Mongoose) — port 3000

```bash
cd server
npm install
cp .env.example .env        # then edit the values if needed
npm run seed                # empties both collections, inserts 5 authors and 9 books
npm run dev                 # node --watch --env-file=.env server.js
```

Environment variables (`server/.env`, documented in `server/.env.example`):

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | Port of the API |
| `CLIENT_ORIGIN` | `http://localhost:5173` | The only origin allowed by CORS |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/readinglist` | MongoDB connection string |

The server connects to MongoDB **before** it listens (`serverSelectionTimeoutMS: 3000`) and runs `Author.init()` and `Book.init()` so the indexes exist before the first request. If MongoDB is not reachable it prints `Could not connect to MongoDB at ...` and exits with code 1.

### Client (React + Vite) — port 5173

```bash
cd client
npm install
cp .env.example .env        # VITE_API_URL=http://localhost:3000
npm run dev
```

Open http://localhost:5173.

---

## 2. File organization

```
/ (repository root)
 ├─ compose.yaml               MongoDB 8, port 127.0.0.1:27017, named volume mongo-data
 ├─ server/
 │   ├─ models/
 │   │   ├─ toJSON.js          shared toJSON transform (_id -> id, no _id, no __v)
 │   │   ├─ Author.js          Author schema + unique index on name
 │   │   └─ Book.js            Book schema, rating validator, tags, unique (title, author) index
 │   ├─ server.js              Express app, routes, error helper, connect-before-listen
 │   ├─ seed.js                npm run seed
 │   ├─ .env.example
 │   └─ package.json           "type": "module", start / dev / seed scripts
 ├─ client/
 │   ├─ src/
 │   │   ├─ api/
 │   │   │   ├─ request.js     shared fetch helper (ApiError with status + details)
 │   │   │   ├─ books.js       books + stats requests (reads X-Total-Count)
 │   │   │   └─ authors.js     authors requests
 │   │   ├─ components/        BookList, BookItem, BookForm, Filters, StatsPanel,
 │   │   │                     AuthorPanel, Pager, ErrorMessage
 │   │   ├─ App.jsx
 │   │   └─ main.jsx
 │   └─ .env.example
 └─ README.md
```

`booksStore.js` and `validate.js` from Assignment 9 were removed in their own commit: the schemas now hold the validation rules and the routes talk to MongoDB.

---

## 3. Testing evidence (`curl --include`)

The server was started with `npm run dev` after `npm run seed`. Author ids used below: Frank Herbert `6b0d9b8b3e49915500ed2f2a`, Carl Sagan `6b0d9b8b3e49915500ed2f2c`.

### 3.1 `200` list with several query parameters (`X-Total-Count`)

```
$ curl -i "http://localhost:3000/api/books?genre=fiction&sort=year&order=desc&limit=2"
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
X-Total-Count: 3
Content-Type: application/json; charset=utf-8
Content-Length: 565
Date: Mon, 30 Nov 2026 17:25:47 GMT

[{"title":"Children of Dune","author":{"name":"Frank Herbert","id":"6b0d9b8b3e49915500ed2f2a"},"year":1976,"genre":"fiction","read":false,"rating":null,"tags":[],"createdAt":"2026-11-30T15:51:39.180Z","updatedAt":"2026-11-30T15:51:39.180Z","id":"6b0d9b8b3e49915500ed2f30"},{"title":"The Left Hand of Darkness","author":{"name":"Ursula K. Le Guin","id":"6b0d9b8b3e49915500ed2f2b"},"year":1969,"genre":"fiction","read":false,"rating":null,"tags":["award"],"createdAt":"2026-11-30T15:51:39.180Z","updatedAt":"2026-11-30T15:51:39.180Z","id":"6b0d9b8b3e49915500ed2f32"}]
```

Three fiction books match, two are on this page: the count is for the same filter, before paging.

### 3.2 `201` for a new book (with `Location`)

```
$ curl -i -X POST http://localhost:3000/api/books -H "Content-Type: application/json" \
  -d '{"title":"Dune Messiah","author":"6b0d9b8b3e49915500ed2f2a","year":1969,"genre":"fiction","tags":["Space"," Sequel "]}'
HTTP/1.1 201 Created
Access-Control-Allow-Origin: http://localhost:5173
Location: /api/books/6b0dad1f3af78c752a275f5c
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 17:06:39 GMT

{"title":"Dune Messiah","author":{"name":"Frank Herbert","id":"6b0d9b8b3e49915500ed2f2a"},"year":1969,"genre":"fiction","read":false,"rating":null,"tags":["space","sequel"],"createdAt":"2026-11-30T17:06:39.468Z","updatedAt":"2026-11-30T17:06:39.468Z","id":"6b0dad1f3af78c752a275f5c"}
```

The tags were trimmed and lower-cased by the schema.

### 3.3 `200` for one book (populated author)

```
$ curl -i http://localhost:3000/api/books/6b0dad1f3af78c752a275f5c
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 17:08:45 GMT

{"title":"Dune Messiah","author":{"name":"Frank Herbert","id":"6b0d9b8b3e49915500ed2f2a"},"year":1969,"genre":"fiction","read":false,"rating":null,"tags":["space","sequel"],"createdAt":"2026-11-30T17:06:39.468Z","updatedAt":"2026-11-30T17:06:39.468Z","id":"6b0dad1f3af78c752a275f5c"}
```

### 3.4 `409` for a duplicate book (title compared case-insensitively)

```
$ curl -i -X POST http://localhost:3000/api/books -H "Content-Type: application/json" \
  -d '{"title":"DUNE MESSIAH","author":"6b0d9b8b3e49915500ed2f2a","year":1969}'
HTTP/1.1 409 Conflict
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 17:06:47 GMT

{"error":"A record with the same title and author already exists"}
```

### 3.5 `400` for a rating on a book that is not read

```
$ curl -i -X POST http://localhost:3000/api/books -H "Content-Type: application/json" \
  -d '{"title":"Test","author":"6b0d9b8b3e49915500ed2f2a","year":2000,"read":false,"rating":4}'
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 17:06:52 GMT

{"error":"Validation failed","details":["a rating is allowed only when read is true"]}
```

### 3.6 `400` for an invalid body (with `details`)

```
$ curl -i -X POST http://localhost:3000/api/authors -H "Content-Type: application/json" -d '{"name":"","born":3000}'
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 15:57:20 GMT

{"error":"Validation failed","details":["name is required","born must be an integer between 1000 and the current year"]}
```

```
$ curl -i -X PUT http://localhost:3000/api/books/6b0d9b8b3e49915500ed2f34 -H "Content-Type: application/json" \
  -d '{"title":"Pale Blue Dot","author":"6b0d9b8b3e49915500ed2f2c"}'
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 17:13:56 GMT

{"error":"Validation failed","details":["year is required"]}
```

### 3.7 `400` for an author id that does not exist

```
$ curl -i -X POST http://localhost:3000/api/books -H "Content-Type: application/json" \
  -d '{"title":"Test","author":"507f1f77bcf86cd799439011","year":2000}'
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 17:06:57 GMT

{"error":"author 507f1f77bcf86cd799439011 does not exist"}
```

### 3.8 `400` for a malformed id and `404` for a well-formed id that matches nothing

```
$ curl -i http://localhost:3000/api/books/abc
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 17:33:57 GMT

{"error":"\"abc\" is not a valid id"}
```

```
$ curl -i http://localhost:3000/api/authors/507f1f77bcf86cd799439011
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 15:57:31 GMT

{"error":"Author with id 507f1f77bcf86cd799439011 not found"}
```

### 3.9 `409` for deleting an author who still has books

```
$ curl -i -X DELETE http://localhost:3000/api/authors/6b0d9b8b3e49915500ed2f2c
HTTP/1.1 409 Conflict
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 15:58:44 GMT

{"error":"Cannot delete Carl Sagan: they still have 2 book(s)"}
```

### 3.10 `204` for a delete, then `404` for the same delete

```
$ curl -i -X DELETE http://localhost:3000/api/books/6b0dad1f3af78c752a275f5c
HTTP/1.1 204 No Content
Access-Control-Allow-Origin: http://localhost:5173
Date: Mon, 30 Nov 2026 17:08:49 GMT

$ curl -i -X DELETE http://localhost:3000/api/books/6b0dad1f3af78c752a275f5c
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 17:08:54 GMT

{"error":"Book with id 6b0dad1f3af78c752a275f5c not found"}
```

### 3.11 `PATCH` with only one field: the rating rule still works

```
$ curl -i -X PATCH http://localhost:3000/api/books/6b0d9b8b3e49915500ed2f2f -H "Content-Type: application/json" -d '{"read":false}'
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 17:13:47 GMT

{"error":"Validation failed","details":["a rating is allowed only when read is true"]}
```

"Dune" has a rating of 5, so it cannot become unread while it keeps the rating, even though only `read` was sent.

### 3.12 `PUT` returns omitted optional fields to their defaults

```
$ curl -i -X PUT http://localhost:3000/api/books/6b0d9b8b3e49915500ed2f34 -H "Content-Type: application/json" \
  -d '{"title":"Pale Blue Dot","author":"6b0d9b8b3e49915500ed2f2c","year":1994,"genre":"science"}'
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 17:14:00 GMT

{"title":"Pale Blue Dot","author":{"name":"Carl Sagan","id":"6b0d9b8b3e49915500ed2f2c"},"year":1994,"genre":"science","read":false,"rating":null,"tags":[],"createdAt":"2026-11-30T15:51:39.180Z","updatedAt":"2026-11-30T17:14:00.496Z","id":"6b0d9b8b3e49915500ed2f34"}
```

Just before, the book had `read: true, rating: 4`; the PUT body did not contain them, so they returned to `false` and `null`.

### 3.13 Malformed JSON and unknown route

```
$ curl -i -X POST http://localhost:3000/api/books -H "Content-Type: application/json" -d '{bozuk json'
HTTP/1.1 400 Bad Request
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 17:34:06 GMT

{"error":"Malformed JSON in request body: Expected property name or '}' in JSON at position 1 (line 1 column 2)"}
```

```
$ curl -i http://localhost:3000/api/yok
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8
Date: Mon, 30 Nov 2026 17:34:14 GMT

{"error":"Not found"}
```

### 3.14 `GET /api/stats` before and after a change

See Appendix A at the end of this README.

---

## 4. `mongosh` evidence (inside the container)

See Appendix B at the end of this README.

**What it shows:**
- `db.books.findOne()`: in the **book** document the author is stored only as an `ObjectId` (the author's `_id`), not as a name. The name is added by `populate` when the API answers. `_id`, `__v`, `createdAt` and `updatedAt` are stored as they are; the `toJSON` transform changes `_id` into `id` and hides `__v` only in the JSON responses.
- `db.authors.findOne()`: a normal document with `name`, `born`, timestamps, `_id` and `__v`.
- `db.books.getIndexes()`: besides the default `_id_` index there is `title_1_author_1` with `unique: true` and `collation: { locale: 'en', strength: 2 }`. Strength 2 compares letters without case, so "Dune" and "DUNE" with the same author are the same key and the second insert fails with error `11000`.

---

## 5. Sorting by `rating`: where unrated books appear

Books without a rating store `rating: null`. In MongoDB's sort order `null` is smaller than every number, so with `sort=rating&order=asc` (the default order) the unrated books come **first**, and with `order=desc` they come **last**. We kept this behaviour instead of adding a special rule; it is documented here so the client's result is not surprising. An `_id` tie-breaker is added to every sort so books with the same rating keep a stable order across pages.

---

## 6. Reasoning questions

**1. Persistence.** After restarting only the server, all books were still there, because they are stored in MongoDB and no longer in the server's memory. After `docker compose down` and `docker compose up -d` the data was also still there: `down` removes the container but not the **named volume** `mongo-data`, which is mounted at `/data/db` in `compose.yaml`. After `docker compose down -v` and `up -d` the collections were empty, because `-v` deletes the named volume, and with it the database files.

**2. `unique`.** Creating the same book twice gave a `MongoServerError` with **code `11000`** (duplicate key error) on the index `title_1_author_1`. `unique` is not a validator: Mongoose only uses it to build a unique **index**, and the check happens inside MongoDB when the document is written, not in Mongoose's validation step. Our `handleDbError` helper sees `err.code === 11000` and answers `409` with `{ "error": ... }`; there is no manual search before the insert.

**3. Update validators.** With `findByIdAndUpdate(id, { year: 3000 })` and no options the update was accepted and the book was saved with a year in the future, because update queries do not run schema validators by default. With `{ runValidators: true }` the update was rejected with a `ValidationError`. Even then, validators in update queries only see the fields in the update, and `this` is not the document, so a rule that depends on two fields (rating needs `read: true`) cannot be checked reliably. With find → change → `save()` the whole document is validated, so the rating rule also works when only `read` or only `rating` is sent.

**4. Not found vs invalid.** A malformed id (for example `abc`) cannot be converted to an ObjectId; given to Mongoose in a query it throws a `CastError`. A well-formed id (24 hex characters) that matches nothing is a valid query that simply returns `null`. Our API checks the id first with `mongoose.isObjectIdOrHexString` and answers `400` for a malformed id, and answers `404` when `findById` returns `null`.

**5. Embedding vs referencing.** Tags are small strings that belong only to one book, are always read together with the book and are never edited on their own, so embedding them is simple and needs no extra query. An author is a separate thing shared by many books, has its own data (`born`) and can be renamed in one place, so the book stores only a reference. If tags became their own entity with a description and a shared rename for all books, we would reference them; if every book had a different author who was never reused, we could embed the author.

**6. Integrity and `populate`.** With the check removed, an author with books could be deleted; requesting one of those books then returned `"author": null`, because `populate` found no document for the stored ObjectId while the book still points to it (a dangling reference). MongoDB has no foreign keys, so our code must count the author's books and answer `409`. For a list of ten books, `populate` does **not** send ten queries: Mongoose sends one query for the books and then **one** query `authors.find({ _id: { $in: [...] } })` for all the author ids, and fills them in. With `mongoose.set('debug', true)` both queries appear in the terminal.

**7. Secrets and configuration.** The connection string is in `server/.env` (not committed, listed in `.gitignore`), in `server/.env.example` (committed, placeholder value without a password) and as the default value in `server.js` and `seed.js` (committed, local address without a password). A classmate copies `.env.example` to `.env` and changes `MONGODB_URI`; a hosted database (for example Atlas) uses the same variable set in its environment, so no code changes are needed.

---

## 7. Self-study notes

- **Case-insensitive uniqueness.** The `{ title: 1, author: 1 }` index is created with `collation: { locale: 'en', strength: 2 }`. Strength 2 compares base letters and accents but ignores case. Tested with `"Dune Messiah"` then `"DUNE MESSIAH"` for the same author → `409` (section 3.4).
- **Statistics with the aggregation pipeline.** `/api/stats` uses two `$group` stages (run with `Promise.all`): one with `_id: null` for `total`, `read` (`$sum` of `$cond`) and `averageRating` (`$avg` ignores `null` ratings and returns `null` when nothing is rated), and one grouped by `$genre` for `byGenre`. The database does the counting, so the server never loads every book into JavaScript.
- **`isValidObjectId` vs `isObjectIdOrHexString`.** `isValidObjectId` returns `true` for anything that *can* be cast to an ObjectId, which includes any 12-character string (for example `"aaaaaaaaaaaa"`). `isObjectIdOrHexString` returns `true` only for an ObjectId or a 24-character hex string, so we use it for the `400` check.
- **Query logging.** `mongoose.set('debug', true)` prints every query Mongoose sends. It shows that a populated list is two queries (books, then one `$in` query for authors).
- **`lean()`.** `lean()` returns plain JavaScript objects instead of Mongoose documents. They are faster, but they have no `toJSON` method, so our transform does not run and `_id` and `__v` would leak to the client. We therefore do not use `lean()` for responses.
- **MongoDB logs.** `docker compose logs mongo` (or `docker compose logs -f mongo` to follow) shows the server logs, for example new connections from the API and index builds.

---

## 8. Challenges

- Docker was not installed at first; after installing Docker Desktop, the terminal inside VS Code had been opened before the installation and did not find `docker` until a new terminal was opened.
- I forgot to import `GENRES` from the Book model after adding the query options, which produced a `500` (`ReferenceError`) on the list route; the error middleware kept the answer as JSON and the server log showed the real cause.
- Making the rating rule work for `PATCH` when only `read` is sent: an update query cannot see the other fields, so the routes use find → change → `save()`.
- `PUT` must reset omitted optional fields; the route sets the defaults first and clears missing required fields so the schema reports them as `required`.
- The client could not read `X-Total-Count` until the header was listed in CORS `exposedHeaders`.

## Appendix A: GET /api/stats before and after a change

```
$ curl -i http://localhost:3000/api/stats
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 109
ETag: W/"6d-LclH8QO3Fnh67989xdSuiIG6M68"
Date: Mon, 30 Nov 2026 20:19:31 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"total":8,"read":5,"unread":3,"averageRating":4,"byGenre":{"fantasy":2,"fiction":3,"history":2,"science":1}}

$ curl -i -X PATCH http://localhost:3000/api/books/6b0d9b8b3e49915500ed2f30 -d {"rating":4}
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 267
ETag: W/"10b-QJSUXYaYn+m1a0e511uYXex2f0k"
Date: Mon, 30 Nov 2026 20:19:31 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"title":"Children of Dune","author":{"name":"Frank Herbert","id":"6b0d9b8b3e49915500ed2f2a"},"year":1976,"genre":"fiction","read":true,"rating":4,"tags":[],"createdAt":"2026-11-30T15:51:39.180Z","updatedAt":"2026-11-30T20:19:31.974Z","id":"6b0d9b8b3e49915500ed2f30"}

$ curl -i http://localhost:3000/api/stats
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 111
ETag: W/"6f-cT3lM+Pa3Rvq1oY4Z2t3HbtDcRs"
Date: Mon, 30 Nov 2026 20:19:31 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"total":8,"read":5,"unread":3,"averageRating":4.3,"byGenre":{"fantasy":2,"fiction":3,"history":2,"science":1}}
```

## Appendix B: mongosh output (inside the container)

```
> db.books.findOne()
{
  _id: ObjectId('6b0d9b8b3e49915500ed2f2f'),
  title: 'Dune',
  author: ObjectId('6b0d9b8b3e49915500ed2f2a'),
  year: 1965,
  genre: 'fiction',
  read: true,
  rating: 5,
  tags: [ 'classic', 'space' ],
  __v: 0,
  createdAt: ISODate('2026-11-30T15:51:39.180Z'),
  updatedAt: ISODate('2026-11-30T15:51:39.180Z')
}

> db.authors.findOne()
{
  _id: ObjectId('6b0d9b8b3e49915500ed2f2a'),
  name: 'Frank Herbert',
  born: 1920,
  __v: 0,
  createdAt: ISODate('2026-11-30T15:51:39.176Z'),
  updatedAt: ISODate('2026-11-30T15:51:39.176Z')
}

> db.books.getIndexes()
[
  { v: 2, key: { _id: 1 }, name: '_id_' },
  {
    v: 2,
    key: { title: 1, author: 1 },
    name: 'title_1_author_1',
    unique: true,
    collation: {
      locale: 'en',
      caseLevel: false,
      caseFirst: 'off',
      strength: 2,
      numericOrdering: false,
      alternate: 'non-ignorable',
      maxVariable: 'punct',
      normalization: false,
      backwards: false,
      version: '57.1'
    }
  }
]
```
