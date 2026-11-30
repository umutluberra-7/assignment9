import { useState } from 'react';
import ErrorMessage from './ErrorMessage.jsx';

// Add an author, or delete one (the server answers 409 if they still have books)
export default function AuthorPanel({ authors, onCreate, onDelete }) {
  const [name, setName] = useState('');
  const [born, setBorn] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onCreate(born === '' ? { name } : { name, born: Number(born) });
      setName('');
      setBorn('');
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(author) {
    if (!window.confirm(`Delete author “${author.name}”?`)) return;
    setError(null);
    setBusyId(author.id);
    try {
      await onDelete(author);
    } catch (err) {
      setError(err); // e.g. 409: the author still has books
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="card">
      <h2>Authors</h2>
      <form className="author-form" onSubmit={handleSubmit}>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Born<input type="number" value={born} onChange={(e) => setBorn(e.target.value)} /></label>
        <button type="submit" disabled={submitting}>{submitting ? 'Adding…' : 'Add author'}</button>
      </form>
      <ErrorMessage error={error} />
      <ul className="author-list">
        {authors.map((a) => (
          <li key={a.id}>
            <span>{a.name}{a.born ? ` (${a.born})` : ''}</span>
            <button type="button" className="danger" disabled={busyId === a.id} onClick={() => handleDelete(a)}>
              Delete
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}