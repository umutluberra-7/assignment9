import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import * as authApi from './api/auth.js';
import { setAuthToken } from './api/request.js';

const STORAGE_KEY = 'readinglist.session';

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

  const logout = useCallback(() => saveSession(null), [saveSession]);

  const value = useMemo(
    () => ({
      user: session?.user ?? null,
      token: session?.token ?? null,
      login,
      register,
      logout,
    }),
    [session, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}