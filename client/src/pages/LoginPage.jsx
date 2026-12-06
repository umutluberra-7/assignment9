import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../AuthContext.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';

export default function LoginPage() {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [mode, setMode] = useState('login'); // 'login' or 'register'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(''); // only in component state, never stored
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Where to go after logging in: the page the visitor originally asked for
  const from = location.state?.from ?? '/';
  // A short message passed by the app, e.g. "Your session has expired"
  const notice = location.state?.notice;

  if (user) return <Navigate to={from} replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register(email, password);
      }
      navigate(from, { replace: true });
    } catch (err) {
      setError(err); // the server's message (and details) are shown below
      setSubmitting(false);
    }
  }

  function switchMode() {
    setMode((m) => (m === 'login' ? 'register' : 'login'));
    setError(null);
  }

  return (
    <div className="app">
      <h1>📚 Reading List</h1>
      <form className="card" onSubmit={handleSubmit}>
        <h2>{mode === 'login' ? 'Log in' : 'Create an account'}</h2>
        {notice && <p className="error">{notice}</p>}
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            required
          />
        </label>
        {error && <ErrorMessage error={error} />}
        <button type="submit" disabled={submitting}>
          {submitting ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Register'}
        </button>
        <p>
          {mode === 'login' ? 'No account yet?' : 'Already have an account?'}{' '}
          <button type="button" onClick={switchMode} disabled={submitting}>
            {mode === 'login' ? 'Register' : 'Log in'}
          </button>
        </p>
      </form>
    </div>
  );
}