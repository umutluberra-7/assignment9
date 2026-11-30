import { send, request, toQueryString } from './request.js';

// Returns { books, total }: total comes from the X-Total-Count header
export async function getBooks(params = {}, signal) {
  const response = await send(`/api/books${toQueryString(params)}`, { signal });
  const books = await response.json();
  const total = Number(response.headers.get('X-Total-Count') ?? books.length);
  return { books, total };
}

export const createBook = (book) =>
  request('/api/books', { method: 'POST', body: book });

export const replaceBook = (id, book) =>
  request(`/api/books/${encodeURIComponent(id)}`, { method: 'PUT', body: book });

export const updateBook = (id, changes) =>
  request(`/api/books/${encodeURIComponent(id)}`, { method: 'PATCH', body: changes });

export const deleteBook = (id) =>
  request(`/api/books/${encodeURIComponent(id)}`, { method: 'DELETE' });

export const getStats = (signal) => request('/api/stats', { signal });

export const GENRES = ['fiction', 'non-fiction', 'science', 'history', 'fantasy', 'other'];