import mongoose from 'mongoose';
import { toJSONTransform } from './toJSON.js';

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'email is required'],
      trim: true,
      lowercase: true, // stored in lower case -> case-insensitive login
      unique: true, // duplicate -> MongoDB error 11000 -> 409
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'email must be a valid email address'],
    },
    passwordHash: {
      type: String,
      required: true,
      select: false, // excluded from queries unless asked for with .select('+passwordHash')
    },
    role: {
      type: String,
      enum: { values: ['user', 'admin'], message: 'role must be user or admin' },
      default: 'user',
    },
  },
  { timestamps: true, toJSON: { transform: toJSONTransform } }
);

export const User = mongoose.model('User', userSchema);