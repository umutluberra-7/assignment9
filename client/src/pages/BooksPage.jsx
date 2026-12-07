import { useEffect, useState } from 'react';
import { getBooks, getStats, createBook, replaceBook, updateBook, deleteBook } from '../api/books.js';
import { getAuthors, createAuthor, updateAuthor, deleteAuthor } from '../api/authors.js';
import Filters from '../components/Filters.jsx';
import BookList from '../components/BookList.jsx';
import BookForm from '../components/BookForm.jsx';
import StatsPanel from '../components/StatsPanel.jsx';
import AuthorPanel from '../components/AuthorPanel.jsx';
import Pager from '../components/Pager.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';
import { useAuth } from '../AuthContext.jsx';

const INITIAL_FILTERS = { q: '', genre: '', read: '', author: '', sort: '', order: 'asc' };
const PAGE_SIZE = 5;

export default function BooksPage() {
  const { user, logout } = useAuth();
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [page, setPage] = useState(1);
  const [books, setBooks] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState(null);
  const [listVersion, setListVersion] = useState(0);

  const [stats, setStats] = useState(null);
  const [statsError, setStatsError] = useState(null);
  const [statsVersion, setStatsVersion] = useState(0);

  const [authors, setAuthors] = useState([]);
  const [authorsError, setAuthorsError] = useState(null);
  const [authorsVersion, setAuthorsVersion] = useState(0);

  const [editing, setEditing] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState(null);

  // A filter change starts again from page 1
  function handleFiltersChange(next) {
    setFilters(next);
    setPage(1);
  }

  // List: a new server request whenever a control or the page changes
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setListError(null);

    // Short delay so typing does not send one request per key
    const timer = setTimeout(async () => {
      try {
        const params = {
          q: filters.q.trim(),
          genre: filters.genre,
          read: filters.read,
          author: filters.author,
          sort: filters.sort,
          order: filters.sort ? filters.order : '',
          limit: PAGE_SIZE,
          page,
        };
        const { books: list, total: count } = await getBooks(params, controller.signal);
        setBooks(list);
        setTotal(count);
        setLoading(false);
      } catch (err) {
        if (err.name === 'AbortError') return; // a newer request replaced this one
        setListError(err.message);
        setLoading(false);
      }
    }, 250);

    // Cleanup: cancel the timer and any request still running
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [filters, page, listVersion]);

  // Statistics
  useEffect(() => {
    const controller = new AbortController();
    setStatsError(null);
    getStats(controller.signal)
      .then(setStats)
      .catch((err) => {
        if (err.name !== 'AbortError') setStatsError(err.message);
      });
    return () => controller.abort();
  }, [statsVersion]);

  // Authors (for the selects and the author panel)
  useEffect(() => {
    const controller = new AbortController();
    setAuthorsError(null);
    getAuthors(controller.signal)
      .then(setAuthors)
      .catch((err) => {
        if (err.name !== 'AbortError') setAuthorsError(err.message);
      });
    return () => controller.abort();
  }, [authorsVersion]);

  const refreshAll = () => {
    setListVersion((v) => v + 1);
    setStatsVersion((v) => v + 1);
  };

  // Add (POST) and edit (PUT): errors are shown by BookForm
  async function handleCreate(data) {
    await createBook(data);
    refreshAll();
  }

  async function handleReplace(data) {
    await replaceBook(editing.id, data);
    setEditing(null);
    refreshAll();
  }

  // Toggle read / rate (PATCH) and delete
  async function runRowAction(book, action) {
    setActionError(null);
    setBusyId(book.id);
    try {
      await action();
      setStatsVersion((v) => v + 1);
    } catch (err) {
      setActionError(err);
    } finally {
      setBusyId(null);
    }
  }

  const handleToggleRead = (book) =>
    runRowAction(book, async () => {
      // Un-reading must also clear the rating, otherwise the server answers 400
      const changes = book.read ? { read: false, rating: null } : { read: true };
      const updated = await updateBook(book.id, changes);
      // Only after the server confirms: new array with the updated book
      setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      if (filters.read !== '') setListVersion((v) => v + 1);
    });

  const handleRate = (book, rating) =>
    runRowAction(book, async () => {
      const updated = await updateBook(book.id, { rating });
      setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      if (filters.sort === 'rating') setListVersion((v) => v + 1);
    });

  const handleDelete = (book) => {
    if (!window.confirm(`Delete “${book.title}”?`)) return;
    runRowAction(book, async () => {
      await deleteBook(book.id);
      if (editing?.id === book.id) setEditing(null);
      // Deleting the last book of a page: go back one page instead of showing an empty page
      if (books.length === 1 && page > 1) {
        setPage((p) => p - 1);
      } else {
        setListVersion((v) => v + 1);
      }
    });
  };

  // Authors: the screen changes only after the server confirms
  async function handleCreateAuthor(author) {
    await createAuthor(author);
    setAuthorsVersion((v) => v + 1);
  }
  async function handleUpdateAuthor(author, changes) {
    await updateAuthor(author.id, changes); // throws on 403, AuthorPanel shows the message
    setAuthorsVersion((v) => v + 1);
    setListVersion((v) => v + 1); // books show the author's name
  }
  async function handleDeleteAuthor(author) {
    await deleteAuthor(author.id); // throws on 409, AuthorPanel shows the message
    setAuthorsVersion((v) => v + 1);
    if (filters.author === author.id) handleFiltersChange({ ...filters, author: '' });
  }

  return (
    <div className="app">
      <h1>📚 Reading List</h1>
      <div className="card session">
        Signed in as <strong>{user.email}</strong> ({user.role}){' '}
        <button type="button" onClick={logout}>Log out</button>
      </div>
      <StatsPanel stats={stats} error={statsError} />
      <div className="layout">
        <main>
          <Filters filters={filters} authors={authors} onChange={handleFiltersChange} />
          {actionError && <div className="card"><ErrorMessage error={actionError} /></div>}
          <BookList
            books={books}
            loading={loading}
            error={listError}
            busyId={busyId}
            onToggleRead={handleToggleRead}
            onRate={handleRate}
            onEdit={setEditing}
            onDelete={handleDelete}
          />
          {!listError && <Pager page={page} total={total} limit={PAGE_SIZE} onPageChange={setPage} />}
        </main>
        <aside>
          {editing ? (
            <BookForm key={editing.id} book={editing} authors={authors} onSubmit={handleReplace} onCancel={() => setEditing(null)} />
          ) : (
            <BookForm key="new" book={null} authors={authors} onSubmit={handleCreate} />
          )}
          {authorsError && <p className="card error">Authors: {authorsError}</p>}
          <AuthorPanel
            authors={authors}
            canManage={user.role === 'admin'}
            onCreate={handleCreateAuthor}
            onUpdate={handleUpdateAuthor}
            onDelete={handleDeleteAuthor}
          />
        </aside>
      </div>
    </div>
  );
}