import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { login as loginRequest, register as registerRequest, getMe } from "./api/auth.js";
import { setToken, setUnauthorizedHandler } from "./api/request.js";

const STORAGE_KEY = "readinglist.session";
const AuthContext = createContext(null);

// Only the token and the user object are stored: never the password
function loadSession() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (typeof saved?.token === "string" && typeof saved?.user?.email === "string") {
      return { token: saved.token, user: saved.user };
    }
  } catch {
    // no storage, or not valid JSON: start without a session
  }
  return null;
}

function saveSession(session) {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage is blocked: the session only lasts until the page is closed
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => {
    const saved = loadSession();
    // The request helper must know the token BEFORE the first request of the page.
    // Effects of child components run before the effects of this provider, so it is
    // set here, while the state is created.
    setToken(saved?.token ?? null);
    return saved;
  });
  const [notice, setNotice] = useState("");

  const logout = useCallback(() => {
    setToken(null);
    saveSession(null);
    setSession(null);
  }, []);

  const startSession = useCallback((next) => {
    setToken(next.token);
    saveSession(next);
    setSession(next);
    setNotice("");
  }, []);

  // The API answered 401 to a token we sent: the session is over
  useEffect(() => {
    setUnauthorizedHandler(() => {
      logout();
      setNotice("Your session has expired. Please log in again.");
    });
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // After a reload, ask the server who we are: a dead token ends the session now
  // (through the 401 handler) and the role shown is the current one.
  const token = session?.token;
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    getMe(controller.signal)
      .then((user) => {
        setSession((current) => {
          if (!current || current.token !== token) return current;
          const next = { token: current.token, user };
          saveSession(next);
          return next;
        });
      })
      .catch(() => {
        // 401 is handled by the request helper; other errors can wait for the next request
      });
    return () => controller.abort();
  }, [token]);

  const login = useCallback(
    async (email, password) => {
      const result = await loginRequest(email, password);
      startSession({ token: result.token, user: result.user });
    },
    [startSession],
  );

  const register = useCallback(
    async (email, password) => {
      await registerRequest(email, password);
      await login(email, password);
    },
    [login],
  );

  const value = useMemo(
    () => ({
      user: session?.user ?? null,
      token: session?.token ?? null,
      notice,
      clearNotice: () => setNotice(""),
      login,
      register,
      logout,
    }),
    [session, notice, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside an AuthProvider");
  return value;
}
