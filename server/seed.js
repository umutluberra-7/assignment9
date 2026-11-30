import mongoose from 'mongoose';
import { Author } from './models/Author.js';
import { Book } from './models/Book.js';

const MONGODB_URI = process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/readinglist';

try {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 3000 });
  await Promise.all([Author.init(), Book.init()]);

  // Empty both collections so the script can run again and again
  await Book.deleteMany({});
  await Author.deleteMany({});

  const [herbert, leGuin, sagan, beard, tolkien] = await Author.insertMany([
    { name: 'Frank Herbert', born: 1920 },
    { name: 'Ursula K. Le Guin', born: 1929 },
    { name: 'Carl Sagan', born: 1934 },
    { name: 'Mary Beard', born: 1955 },
    { name: 'J. R. R. Tolkien', born: 1892 },
  ]);

  const books = await Book.insertMany([
    { title: 'Dune', author: herbert._id, year: 1965, genre: 'fiction', read: true, rating: 5, tags: ['classic', 'space'] },
    { title: 'Children of Dune', author: herbert._id, year: 1976, genre: 'fiction' },
    { title: 'A Wizard of Earthsea', author: leGuin._id, year: 1968, genre: 'fantasy', read: true, rating: 4, tags: ['magic', 'classic'] },
    { title: 'The Left Hand of Darkness', author: leGuin._id, year: 1969, genre: 'fiction', tags: ['award'] },
    { title: 'Cosmos', author: sagan._id, year: 1980, genre: 'science', read: true, rating: 5, tags: ['space', 'astronomy'] },
    { title: 'Pale Blue Dot', author: sagan._id, year: 1994, genre: 'science' },
    { title: 'SPQR', author: beard._id, year: 2015, genre: 'history', read: true },
    { title: 'Women & Power', author: beard._id, year: 2017, genre: 'history' },
    { title: 'The Hobbit', author: tolkien._id, year: 1937, genre: 'fantasy', read: true, rating: 4, tags: ['classic'] },
  ]);

  console.log(`Seeded 5 authors and ${books.length} books`);
} catch (err) {
  console.error(`Seeding failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect(); // always disconnect so the script ends
}