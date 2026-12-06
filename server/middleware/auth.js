import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { User } from '../models/User.js';

// Every 401 is generic and carries WWW-Authenticate: Bearer
const unauthorized = (res) => {
  res.set('WWW-Authenticate', 'Bearer');
  return res.status(401).json({ error: 'Authentication required' });
};

// Reads "Authorization: Bearer <token>", verifies it, loads the user, sets req.user.
// Client mistakes -> 401. Anything else (e.g. database down) -> next(err) -> 500.
export const requireAuth = async (req, res, next) => {
  const [scheme, token] = (req.get('Authorization') ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    return unauthorized(res);
  }

  let payload;
  try {
    // algorithms is PINNED: a token signed with any other algorithm is rejected
    payload = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (err) {
    // TokenExpiredError and NotBeforeError are subclasses of JsonWebTokenError
    if (err instanceof jwt.JsonWebTokenError) {
      return unauthorized(res); // malformed, tampered or expired
    }
    return next(err);
  }

  if (!mongoose.isObjectIdOrHexString(payload.sub)) {
    return unauthorized(res);
  }

  try {
    const user = await User.findById(payload.sub);
    if (!user) {
      return unauthorized(res); // the user was deleted after the token was issued
    }
    req.user = user; // the role comes from the DATABASE, not from the token
    return next();
  } catch (err) {
    return next(err); // a database error is NOT a 401
  }
};
// A FUNCTION THAT RETURNS A MIDDLEWARE: requireRole('admin') -> (req, res, next) => ...
// Must run AFTER requireAuth, because it reads req.user.
// 403: we know who you are (authenticated), but your role may not do this.
export const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ error: `This action requires the role: ${roles.join(' or ')}` });
  }
  return next();
};