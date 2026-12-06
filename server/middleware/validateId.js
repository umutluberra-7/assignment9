import mongoose from 'mongoose';

// A malformed :id is a 400 before the route handler even runs.
// isObjectIdOrHexString accepts only ObjectIds or 24-character hex strings.
export const validateId = (req, res, next) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) {
    return res.status(400).json({ error: `"${req.params.id}" is not a valid id` });
  }
  next();
};