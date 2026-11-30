import mongoose from 'mongoose';
import { toJSONTransform } from './toJSON.js';

const authorSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'name is required'],
      trim: true,
      minLength: [1, 'name must be 1 to 100 characters'],
      maxLength: [100, 'name must be 1 to 100 characters'],
      unique: true,
    },
    born: {
      type: Number,
      min: [1000, 'born must be between 1000 and the current year'],
      validate: {
        validator: (value) =>
          value == null ||
          (Number.isInteger(value) && value <= new Date().getFullYear()),
        message: 'born must be an integer between 1000 and the current year',
      },
    },
  },
  {
    timestamps: true,
    toJSON: { transform: toJSONTransform },
  }
);

export const Author = mongoose.model('Author', authorSchema);