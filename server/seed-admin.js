import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import { User } from './models/User.js';

// Administrator accounts are created ONLY by this script, never through the API.
const MONGODB_URI = process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/readinglist';
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;

if (!ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error('ADMIN_EMAIL and ADMIN_PASSWORD must be set in server/.env (see .env.example).');
  process.exit(1);
}
if (ADMIN_PASSWORD.length < 8 || Buffer.byteLength(ADMIN_PASSWORD, 'utf8') > 72) {
  console.error('ADMIN_PASSWORD must be at least 8 characters and at most 72 bytes.');
  process.exit(1);
}

try {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 3000 });
  await User.init(); // unique email index ready
  const email = ADMIN_EMAIL.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  // Create OR replace: if the email exists it becomes admin with the new password.
  // Updating (not deleting) keeps the same _id, so books it owns stay its own.
  const admin = await User.findOneAndUpdate(
    { email },
    { email, passwordHash, role: 'admin' },
    { upsert: true, returnDocument: 'after', runValidators: true }
  );
  console.log(`Administrator ${admin.email} is ready (id ${admin.id}).`);
} catch (err) {
  console.error(`seed-admin failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect(); // always disconnect so the script ends
}