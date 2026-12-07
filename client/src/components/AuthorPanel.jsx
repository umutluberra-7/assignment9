import { useState } from 'react';
import ErrorMessage from './ErrorMessage.jsx';

// Add an author (any user). Rename or delete one (admins only: canManage).
// Hiding the buttons only MIRRORS the server's rule: if a non-admin request
// is sent anyway, the server answers 403 and its message is shown here.
export default function AuthorPanel({ authors, canManage, onCreate, onUpdate, onDelete }) {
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

  // Runs one admin action on one author; the server's error (403, 409, 400) is shown
  async function runAction(author, action) {
    setError(null);
    setBusyId(author.id);
    try {
      await action();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId(null);
    }
  }

  function handleRename(author) {
    const newName = window.prompt('New name for this author:', author.name);
    if (newName === null || newName.trim() === '' || newName === author.name) return;
    runAction(author, () => onUpdate(author, { name: newName }));
  }

  function handleDelete(author) {
    if (!window.confirm(`Delete author “${author.name}”?`)) return;
    runAction(author, () => onDelete(author)); // e.g. 409: the author still has books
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
            {canManage && (
              <span>
                <button type="button" disabled={busyId === a.id} onClick={() => handleRename(a)}>
                  Rename
                </button>{' '}
                <button type="button" className="danger" disabled={busyId === a.id} onClick={() => handleDelete(a)}>
                  Delete
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}