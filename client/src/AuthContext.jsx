import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import * as authApi from './api/auth.js';
import { setAuthToken, setUnauthorizedHandler } from './api/request.js';

const STORAGE_KEY = 'readinglist.session';
const EXPIRED_MESSAGE = 'Your session has expired. Please log in again.';

// Only { token, user } is stored: never the password
function loadSession() {
  try {
    const session = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (typeof session?.token !== 'string' || !session.user) return null;
    return { token: session.token, user: session.user };
  } catch {
    return null;
  }
}

// Read ONCE when this module loads, so the request helper has the token
// BEFORE the first request of a reloaded page is sent
const initialSession = loadSession();
setAuthToken(initialSession?.token ?? null);

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(initialSession);
  // A short message for the login page, e.g. after the session expired
  const [notice, setNotice] = useState(null);

  // One place that keeps the state, localStorage and the request helper in sync
  const saveSession = useCallback((next) => {
    setAuthToken(next?.token ?? null);
    if (next) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ token: next.token, user: next.user }));
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
    setSession(next);
  }, []);

  const login = useCallback(
    async (email, password) => {
      const { token, user } = await authApi.login(email, password);
      setNotice(null);
      saveSession({ token, user });
      return user;
    },
    [saveSession]
  );

  // Register, then log in with the same credentials
  const register = useCallback(
    async (email, password) => {
      await authApi.register(email, password);
      return login(email, password);
    },
    [login]
  );

  const logout = useCallback(() => {
    setNotice(null);
    saveSession(null);
  }, [saveSession]);

  // When the API answers 401 for a token we SENT (expired, user deleted...):
  // drop the session and leave a message. ProtectedRoute then redirects to
  // /login (remembering the page), and LoginPage shows the message.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setNotice(EXPIRED_MESSAGE);
      saveSession(null);
    });
    return () => setUnauthorizedHandler(null);
  }, [saveSession]);

  const value = useMemo(
    () => ({
      user: session?.user ?? null,
      token: session?.token ?? null,
      notice,
      login,
      register,
      logout,
    }),
    [session, notice, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}