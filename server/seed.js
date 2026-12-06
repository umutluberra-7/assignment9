import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { Author } from './models/Author.js';
import { Book } from './models/Book.js';
import { User } from './models/User.js';

const MONGODB_URI = process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/readinglist';
// Passwords come from the environment, never from the source code
const { SEED_PASSWORD } = process.env;

if (!SEED_PASSWORD || SEED_PASSWORD.length < 8 || Buffer.byteLength(SEED_PASSWORD, 'utf8') > 72) {
  console.error('SEED_PASSWORD must be set in server/.env (8 characters to 72 bytes).');
  process.exit(1);
}

try {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 3000 });
  await Promise.all([Author.syncIndexes(), Book.syncIndexes(), User.syncIndexes()]);

  // Empty all three collections so the script can run again and again
  await Book.deleteMany({});
  await Author.deleteMany({});
  await User.deleteMany({});

  // Every seeded account uses SEED_PASSWORD, hashed with bcrypt (cost 12)
  const hash = () => bcrypt.hash(SEED_PASSWORD, 12);
  const [alice, bob, admin] = await User.insertMany([
    { email: 'alice@example.com', passwordHash: await hash(), role: 'user' },
    { email: 'bob@example.com', passwordHash: await hash(), role: 'user' },
    { email: 'admin@example.com', passwordHash: await hash(), role: 'admin' },
  ]);

  const [herbert, leGuin, sagan, beard, tolkien] = await Author.insertMany([
    { name: 'Frank Herbert', born: 1920 },
    { name: 'Ursula K. Le Guin', born: 1929 },
    { name: 'Carl Sagan', born: 1934 },
    { name: 'Mary Beard', born: 1955 },
    { name: 'J. R. R. Tolkien', born: 1892 },
  ]);

  const books = await Book.insertMany([
    // Alice's books
    { owner: alice._id, title: 'Dune', author: herbert._id, year: 1965, genre: 'fiction', read: true, rating: 5, tags: ['classic', 'space'] },
    { owner: alice._id, title: 'Children of Dune', author: herbert._id, year: 1976, genre: 'fiction' },
    { owner: alice._id, title: 'A Wizard of Earthsea', author: leGuin._id, year: 1968, genre: 'fantasy', read: true, rating: 4, tags: ['magic', 'classic'] },
    { owner: alice._id, title: 'Cosmos', author: sagan._id, year: 1980, genre: 'science', read: true, rating: 5, tags: ['space', 'astronomy'] },
    { owner: alice._id, title: 'The Hobbit', author: tolkien._id, year: 1937, genre: 'fantasy', read: true, rating: 4, tags: ['classic'] },
    // Bob's books ("Dune" again: allowed, because uniqueness is PER OWNER)
    { owner: bob._id, title: 'Dune', author: herbert._id, year: 1965, genre: 'fiction' },
    { owner: bob._id, title: 'The Left Hand of Darkness', author: leGuin._id, year: 1969, genre: 'fiction', tags: ['award'] },
    { owner: bob._id, title: 'Pale Blue Dot', author: sagan._id, year: 1994, genre: 'science' },
    { owner: bob._id, title: 'SPQR', author: beard._id, year: 2015, genre: 'history', read: true, rating: 3 },
    { owner: bob._id, title: 'Women & Power', author: beard._id, year: 2017, genre: 'history' },
  ]);

  console.log(
    `Seeded 3 users (${alice.email}, ${bob.email}, admin ${admin.email}), 5 authors and ${books.length} books`
  );
} catch (err) {
  console.error(`Seeding failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect(); // always disconnect so the script ends
}