import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose'; // NEW
import { Author } from './models/Author.js'; // NEW
import { Book, GENRES } from './models/Book.js';
import { User } from './models/User.js';
import { requestLogger } from './middleware/logger.js';
import { validateId } from './middleware/validateId.js';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { requireAuth, requireRole } from './middleware/auth.js';

const PORT = process.env.PORT ?? 3000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN ?? 'http://localhost:5173';
const MONGODB_URI = process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/readinglist'; // NEW

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN ?? '1h';

// The server refuses to start without a strong secret: a short or missing
// secret would let anyone forge tokens. Checked BEFORE connecting and listening.
if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('FATAL: JWT_SECRET is missing or shorter than 32 characters. Set it in server/.env (see .env.example).');
  process.exit(1);
}

const app = express();

// All errors have the shape { error: "message" }
const sendError = (res, status, message) => res.status(status).json({ error: message });
// A malformed id is a 400, a well-formed id that matches nothing is a 404.
// isObjectIdOrHexString accepts only ObjectIds or 24-character hex strings
// (isValidObjectId would also accept any 12-character string).
const isValidId = (id) => mongoose.isObjectIdOrHexString(id);

// Copy only the allowed fields that are present in the body (id is never copied)
const pickFields = (body, fields) => {
  const source = body && typeof body === 'object' ? body : {};
  return Object.fromEntries(
    fields.filter((field) => field in source).map((field) => [field, source[field]])
  );
};

// ONE helper that translates database errors into HTTP answers.
// Anything it does not recognise is re-thrown -> error middleware -> 500.
const handleDbError = (res, err) => {
  if (err.name === 'ValidationError') {
    return res.status(400).json({
      error: 'Validation failed',
      details: Object.values(err.errors).map((e) => e.message),
    });
  }
  if (err.name === 'CastError') {
    return sendError(res, 400, `Invalid value for ${err.path}`);
  }
  if (err.code === 11000) {
    const fields = Object.keys(err.keyValue ?? {}).filter((f) => f !== 'owner').join(' and ');
    return sendError(res, 409, `A record with the same ${fields} already exists`);
  }
  throw err;
};
// 1. Logger first, so every request is logged (also 401s and preflights)
app.use(requestLogger);
// exposedHeaders: lets the browser (React client) read these response headers
app.use(cors({ origin: CLIENT_ORIGIN, exposedHeaders: ['X-Total-Count', 'Location'] }));

// To read JSON bodies, BEFORE THE ROUTES
app.use(express.json());

// ---------- AUTH (public routes, registered BEFORE any requireAuth) ----------
const BCRYPT_COST = 12;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72; // bcrypt ignores everything after 72 bytes

// POST /api/auth/register - anyone may create an account (always role "user")
app.post('/api/auth/register', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return sendError(res, 400, 'email and password are required and must be strings');
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return sendError(res, 400, `password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    return sendError(res, 400, `password must be at most ${MAX_PASSWORD_BYTES} bytes`);
  }
  try {
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    // Only email and hash are used: a "role" (or anything else) in the body is ignored
    const user = new User({ email, passwordHash });
    await user.save(); // duplicate email -> 11000 from the unique index -> 409
    res.location('/api/me');
    return res.status(201).json(user);
  } catch (err) {
    return handleDbError(res, err);
  }
});

// Hash of a string nobody knows: compared when the email is unknown, so an
// unknown email takes as long as a wrong password (no timing leak)
const DUMMY_HASH = await bcrypt.hash('dummy-password-never-used', BCRYPT_COST);

// Every 401 carries WWW-Authenticate: Bearer
const sendUnauthorized = (res, message = 'Authentication required') => {
  res.set('WWW-Authenticate', 'Bearer');
  return sendError(res, 401, message);
};

// The payload holds ONLY the user id (sub) and the role
const signToken = (user) =>
  jwt.sign({ sub: user.id, role: user.role }, JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: JWT_EXPIRES_IN,
  });

// POST /api/auth/login - check the credentials and issue a token
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return sendError(res, 400, 'email and password are required and must be strings');
  }
  // Emails are stored in lower case, so lower-casing makes the comparison case-insensitive
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash');
  // bcrypt.compare ALWAYS runs (with the dummy hash if the user does not exist)
  const passwordOk = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !passwordOk) {
    return sendUnauthorized(res, 'Invalid email or password'); // same answer for both cases
  }
  return res.status(200).json({ token: signToken(user), user }); // toJSON removes the hash
});


// ---------- PROTECTED PREFIXES ----------
// requireAuth is applied to whole path prefixes, so a route added later under
// these paths is protected automatically. Public routes are registered ABOVE.
app.use('/api/me', requireAuth);
app.use('/api/books', requireAuth);
app.use('/api/authors', requireAuth);
app.use('/api/stats', requireAuth);

// GET /api/me - the user the token belongs to
app.get('/api/me', (req, res) => res.status(200).json(req.user));
// ---------- AUTHORS ----------
const AUTHOR_FIELDS = ['name', 'born'];

// GET /api/authors - all authors sorted by name
app.get('/api/authors', async (req, res) => {
  const authors = await Author.find().sort({ name: 1 });
  return res.status(200).json(authors);
});

// GET /api/authors/:id - one author
app.get('/api/authors/:id', validateId, async (req, res) => { 
  const author = await Author.findById(req.params.id);
  if (!author) {
    return sendError(res, 404, `Author with id ${req.params.id} not found`);
  }
  return res.status(200).json(author);
});

// POST /api/authors - create an author
app.post('/api/authors', async (req, res) => {
  try {
    const author = new Author(pickFields(req.body, AUTHOR_FIELDS));
    await author.save();
    res.location(`/api/authors/${author.id}`);
    return res.status(201).json(author);
  } catch (err) {
    return handleDbError(res, err);
  }
});

// PATCH /api/authors/:id - change only the fields sent (find -> change -> save)
app.patch('/api/authors/:id', requireRole('admin'), validateId, async (req, res) => {
  try {
    const author = await Author.findById(req.params.id);
    if (!author) {
      return sendError(res, 404, `Author with id ${req.params.id} not found`);
    }
    author.set(pickFields(req.body, AUTHOR_FIELDS));
    await author.save();
    return res.status(200).json(author);
  } catch (err) {
    return handleDbError(res, err);
  }
});

// DELETE /api/authors/:id - only an author who has no books
app.delete('/api/authors/:id', requireRole('admin'), validateId, async (req, res) => { 
  const author = await Author.findById(req.params.id);
  if (!author) {
    return sendError(res, 404, `Author with id ${req.params.id} not found`);
  }
  // MongoDB does not protect references, so we check ourselves
  const bookCount = await Book.countDocuments({ author: author._id });
  if (bookCount > 0) {
    return sendError(res, 409, `Cannot delete ${author.name}: they still have ${bookCount} book(s)`);
  }
  await author.deleteOne();
  return res.status(204).end();
});


// ---------- BOOKS ----------
const BOOK_FIELDS = ['title', 'author', 'year', 'genre', 'read', 'rating', 'tags'];

// The populated author is shown only as { id, name }
const AUTHOR_POPULATE = { path: 'author', select: 'name' };

// The author of a book must be an existing author (returns an error message or null)
const checkAuthorExists = async (authorId) => {
  if (authorId === undefined || authorId === null) return null; // "required" comes from the schema
  if (!isValidId(authorId)) return `author "${authorId}" is not a valid id`;
  const exists = await Author.exists({ _id: authorId });
  return exists ? null : `author ${authorId} does not exist`;
};

// ---------- QUERY OPTIONS FOR GET /api/books ----------
const SORT_FIELDS = ['title', 'year', 'rating', 'createdAt'];

// Escape regex special characters so the user's text is matched literally
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Returns { error } or { filter, sort, limit, page }
const parseBookQuery = (query) => {
  for (const [key, value] of Object.entries(query)) {
    if (Array.isArray(value)) return { error: `"${key}" may only be given once` };
  }
  const { genre, read, author, tag, q, sort = 'createdAt', order = 'asc', limit = '10', page = '1' } = query;
  const filter = {};

  if (genre !== undefined) {
    if (!GENRES.includes(genre)) return { error: `genre must be one of: ${GENRES.join(', ')}` };
    filter.genre = genre;
  }
  if (read !== undefined) {
    if (read !== 'true' && read !== 'false') return { error: 'read must be true or false' };
    filter.read = read === 'true';
  }
  if (author !== undefined) {
    if (!isValidId(author)) return { error: `author "${author}" is not a valid id` };
    filter.author = author;
  }
  if (tag !== undefined) {
    if (tag.trim() === '') return { error: 'tag must not be empty' };
    filter.tags = tag.trim().toLowerCase();
  }
  if (q !== undefined && q.trim() !== '') {
    filter.title = { $regex: escapeRegex(q.trim()), $options: 'i' };
  }
  if (!SORT_FIELDS.includes(sort)) return { error: `sort must be one of: ${SORT_FIELDS.join(', ')}` };
  if (order !== 'asc' && order !== 'desc') return { error: 'order must be asc or desc' };
  if (!/^\d+$/.test(limit) || Number(limit) < 1 || Number(limit) > 50) {
    return { error: 'limit must be an integer from 1 to 50' };
  }
  if (!/^\d+$/.test(page) || Number(page) < 1) return { error: 'page must be an integer of at least 1' };

  const direction = order === 'asc' ? 1 : -1;
  return {
    filter,
    sort: { [sort]: direction, _id: direction }, // _id keeps the order stable between pages
    limit: Number(limit),
    page: Number(page),
  };
};


// GET /api/books - list with query options (only the caller's books)
app.get('/api/books', async (req, res) => {
  const parsed = parseBookQuery(req.query);
  if (parsed.error) {
    return sendError(res, 400, parsed.error);
  }
  const { sort, limit, page } = parsed;
  // The owner is ALWAYS part of the filter: a user only ever sees their own books
  const filter = { ...parsed.filter, owner: req.user._id };
  // The page and the count run AT THE SAME TIME, with the SAME filter
  const [books, total] = await Promise.all([
    Book.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).populate(AUTHOR_POPULATE),
    Book.countDocuments(filter),
  ]);
  res.set('X-Total-Count', String(total)); // total matches before paging
  return res.status(200).json(books);
});

// GET /api/books/:id - one book, author populated
app.get('/api/books/:id', validateId, async (req, res) => {
  // Another user's book is "not found": the client cannot tell the two cases apart
  const book = await Book.findOne({ _id: req.params.id, owner: req.user._id }).populate(AUTHOR_POPULATE);
  if (!book) {
    return sendError(res, 404, `Book with id ${req.params.id} not found`);
  }
  return res.status(200).json(book);
});

// POST /api/books - create a book
app.post('/api/books', async (req, res) => {
  try {
    const data = pickFields(req.body, BOOK_FIELDS);
    const authorError = await checkAuthorExists(data.author);
    if (authorError) {
      return sendError(res, 400, authorError);
    }
    // The owner comes from the token; an "owner" in the body is never copied (not in BOOK_FIELDS)
    const book = new Book({ ...data, owner: req.user._id });
    await book.save(); // schema validation + unique index (11000 -> 409)
    await book.populate(AUTHOR_POPULATE);
    res.location(`/api/books/${book.id}`);
    return res.status(201).json(book);
  } catch (err) {
    return handleDbError(res, err);
  }
});

// PUT /api/books/:id - replace a book with a complete body (find -> change -> save)
app.put('/api/books/:id', validateId, async (req, res) => {
  try {
    const book = await Book.findOne({ _id: req.params.id, owner: req.user._id });
    if (!book) {
      return sendError(res, 404, `Book with id ${req.params.id} not found`);
    }
    const data = pickFields(req.body, BOOK_FIELDS);
    const authorError = await checkAuthorExists(data.author);
    if (authorError) {
      return sendError(res, 400, authorError);
    }
    // Complete body: optional fields that are omitted go back to their defaults
    book.set({ genre: 'other', read: false, rating: null, tags: [], ...data });
    // Required fields that are missing are cleared, so "required" fails -> 400
    for (const field of ['title', 'author', 'year']) {
      if (!(field in data)) book.set(field, undefined);
    }
    await book.save(); // the whole book is validated
    await book.populate(AUTHOR_POPULATE);
    return res.status(200).json(book);
  } catch (err) {
    return handleDbError(res, err);
  }
});


// PATCH /api/books/:id - change only the fields sent (find -> change -> save)
app.patch('/api/books/:id', validateId, async (req, res) => {
  try {
    const book = await Book.findOne({ _id: req.params.id, owner: req.user._id });
    if (!book) {
      return sendError(res, 404, `Book with id ${req.params.id} not found`);
    }
    const data = pickFields(req.body, BOOK_FIELDS);
    const authorError = await checkAuthorExists(data.author);
    if (authorError) {
      return sendError(res, 400, authorError);
    }
    book.set(data);
    await book.save(); // validates the WHOLE book, so the rating rule sees "read" too
    await book.populate(AUTHOR_POPULATE);
    return res.status(200).json(book);
  } catch (err) {
    return handleDbError(res, err);
  }
});

// DELETE /api/books/:id - delete a book
app.delete('/api/books/:id', validateId, async (req, res) => {
  const deleted = await Book.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
  if (!deleted) {
    return sendError(res, 404, `Book with id ${req.params.id} not found`);
  }
  return res.status(204).end(); // 204: status only, no body
});
// GET /api/stats - computed by the database from the CALLER'S OWN books ($match + $group)
app.get('/api/stats', async (req, res) => {
  const [totalsResult, genreResult] = await Promise.all([
    Book.aggregate([
      { $match: { owner: req.user._id } }, // only the caller's books
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          read: { $sum: { $cond: ['$read', 1, 0] } },
          averageRating: { $avg: '$rating' }, // $avg ignores null ratings
        },
      },
    ]),
    Book.aggregate([
      { $match: { owner: req.user._id } }, // only the caller's books
      { $group: { _id: '$genre', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  const totals = totalsResult[0] ?? { total: 0, read: 0, averageRating: null };
  return res.status(200).json({
    total: totals.total,
    read: totals.read,
    unread: totals.total - totals.read,
    averageRating: totals.averageRating === null ? null : Math.round(totals.averageRating * 10) / 10,
    byGenre: Object.fromEntries(genreResult.map((g) => [g._id, g.count])),
  });
});

// Demonstration route: throws inside an async handler.
// Express 5 forwards the rejected promise to the error middleware -> 500.
app.get('/api/crash', async (req, res) => {
  throw new Error('Deliberate crash to test the error-handling middleware');
});

// 404 fallback for anything else under /api (no Express 4 '*' wildcard)
app.use('/api', (req, res) => {
  sendError(res, 404, 'Not found');
});

// Error-handling middleware: 4 parameters, registered AFTER all routes
app.use((err, req, res, next) => {
  if (res.headersSent) {
    console.error(err);
    return next(err);
  }
  // Malformed JSON from express.json()
  if (err.type === 'entity.parse.failed') {
    return sendError(res, 400, `Malformed JSON in request body: ${err.message}`);
  }
  console.error(err);
  return sendError(res, 500, 'Something went wrong');
});

// NEW: connect to MongoDB BEFORE listening; exit if the database is not reachable
try {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 3000 });
  // syncIndexes also DROPS indexes that are no longer in the schema (old book index)
  await Promise.all([Author.syncIndexes(), Book.syncIndexes(), User.syncIndexes()]);
  console.log(`Connected to MongoDB at ${MONGODB_URI}`);
} catch (err) {
  console.error(`Could not connect to MongoDB at ${MONGODB_URI}: ${err.message}`);
  process.exit(1);
}
app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT} (allowed origin: ${CLIENT_ORIGIN})`);
});