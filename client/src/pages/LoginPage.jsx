import { useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../AuthContext.jsx";
import ErrorMessage from "../components/ErrorMessage.jsx";

// One page for both: a toggle switches between "log in" and "create an account"
export default function LoginPage() {
  const { user, notice, login, register } = useAuth();
  const location = useLocation();
  const [mode, setMode] = useState("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Back to the page that was asked for (or the books)
  const destination = location.state?.from?.pathname ?? "/";
  if (user) return <Navigate to={destination} replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (mode === "login") await login(email, password);
      else await register(email, password);
      // a session now exists: the redirect above runs on the next render
    } catch (err) {
      setError(err); // the server's message: "Invalid email or password", "... already exists"
      setSubmitting(false);
    }
  }

  function switchMode() {
    setMode(mode === "login" ? "register" : "login");
    setError(null);
  }

  return (
    <div className="app login-page">
      <h1>Reading List</h1>
      {notice && <p role="status" className="notice">{notice}</p>}

      <form className="book-form" onSubmit={handleSubmit}>
        <h2>{mode === "login" ? "Log in" : "Create an account"}</h2>
        <input
          type="email"
          placeholder="Email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input
          type="password"
          placeholder="Password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <ErrorMessage error={error} />
        <div className="form-buttons">
          <button type="submit" disabled={submitting}>
            {submitting ? "Please wait..." : mode === "login" ? "Log in" : "Register"}
          </button>
          <button type="button" disabled={submitting} onClick={switchMode}>
            {mode === "login" ? "I need an account" : "I already have an account"}
          </button>
        </div>
      </form>
    </div>
  );
}
