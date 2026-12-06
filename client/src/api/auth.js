import { request } from './request.js';

// POST /api/auth/login -> { token, user }
export const login = (email, password) =>
  request('/api/auth/login', { method: 'POST', body: { email, password } });

// POST /api/auth/register -> the new user (no token)
export const register = (email, password) =>
  request('/api/auth/register', { method: 'POST', body: { email, password } });

// GET /api/me -> the user the token belongs to
export const getMe = (signal) => request('/api/me', { signal });