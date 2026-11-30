// Shared request helper used by books.js and authors.js.
// Components never build URLs or call fetch themselves.

const BASE_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');

// Error that keeps the HTTP status and the server's "details" (one message per field)
export class ApiError extends Error {
  constructor(message, status, details = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

// Sends the request and checks response.ok; returns the Response itself
// (so callers can read headers such as X-Total-Count)
export async function send(path, { method = 'GET', body, signal } = {}) {
  const options = { method, signal };
  if (body !== undefined) {
    options.headers = { 'Content-Type': 'application/json' };
    options.body = JSON.stringify(body);
  }

  const response = await fetch(`${BASE_URL}${path}`, options);

  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new ApiError(
      data.error ?? `Request failed with HTTP ${response.status}`,
      response.status,
      data.details ?? []
    );
  }
  return response;
}

// Same as send(), but returns the parsed JSON body (null for 204)
export async function request(path, options) {
  const response = await send(path, options);
  return response.status === 204 ? null : response.json();
}

// Builds "?genre=fiction&q=..." safely with encoding; empty values are skipped
export function toQueryString(params) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  });
  const text = search.toString();
  return text ? `?${text}` : '';
}