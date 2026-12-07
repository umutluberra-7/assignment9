import { request } from './request.js';

export const getAuthors = (signal) => request('/api/authors', { signal });

export const createAuthor = (author) =>
  request('/api/authors', { method: 'POST', body: author });

export const deleteAuthor = (id) =>
  request(`/api/authors/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const updateAuthor = (id, changes) =>
  request(`/api/authors/${encodeURIComponent(id)}`, { method: 'PATCH', body: changes });