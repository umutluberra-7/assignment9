import mongoose from 'mongoose';
import { Book } from './models/Book.js';

await mongoose.connect(process.env.MONGODB_URI);
const book = await Book.findOne(); // any book
const originalYear = book.year;

const a = await Book.findByIdAndUpdate(book._id, { year: 3000 }, { returnDocument: 'after' });
console.log('No options -> saved year:', a.year);

try {
  await Book.findByIdAndUpdate(book._id, { year: 3001 }, { returnDocument: 'after', runValidators: true });
  console.log('runValidators -> accepted');
} catch (err) {
  console.log('runValidators ->', err.name, '-', err.message);
}

await Book.findByIdAndUpdate(book._id, { year: originalYear }); // put it back
await mongoose.disconnect();