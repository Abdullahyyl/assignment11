import { useEffect, useState } from "react";
import { useAuth } from "../AuthContext.jsx";
import {
  listBooks,
  getStats,
  createBook,
  replaceBook,
  patchBook,
  deleteBook,
} from "../api/books.js";
import { listAuthors, createAuthor, updateAuthor, deleteAuthor } from "../api/authors.js";
import Filters from "../components/Filters.jsx";
import BookList from "../components/BookList.jsx";
import BookForm from "../components/BookForm.jsx";
import StatsPanel from "../components/StatsPanel.jsx";
import AuthorPanel from "../components/AuthorPanel.jsx";
import Pagination from "../components/Pagination.jsx";
import ErrorMessage from "../components/ErrorMessage.jsx";

const PAGE_SIZE = 10;
const INITIAL_FILTERS = { q: "", author: "", genre: "", read: "", sort: "", order: "asc" };

export default function BooksPage() {
  const { user, logout } = useAuth();
  const isAdmin = user.role === "admin";
  // filters and page change together, so one request is sent for both
  const [query, setQuery] = useState({ filters: INITIAL_FILTERS, page: 1 });
  const [books, setBooks] = useState(null); // null = not loaded yet
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [stats, setStats] = useState(null);
  const [statsError, setStatsError] = useState(null);
  const [authors, setAuthors] = useState([]);
  const [authorError, setAuthorError] = useState(null);
  const [authorBusy, setAuthorBusy] = useState(false);
  // bumped after a confirmed change so the data is requested again
  const [reloadKey, setReloadKey] = useState(0);
  const [authorsKey, setAuthorsKey] = useState(0);

  const [editing, setEditing] = useState(null);
  const [formKey, setFormKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [actionError, setActionError] = useState(null);

  const { filters, page } = query;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // A changed filter goes back to the first page
  const setFilters = (next) => setQuery({ filters: next, page: 1 });
  const setPage = (next) => setQuery((current) => ({ ...current, page: next }));

  // The cleanup aborts the previous request so an old response never wins
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    listBooks({ ...query.filters, page: query.page, limit: PAGE_SIZE }, controller.signal)
      .then((result) => {
        // e.g. the last book of this page was deleted: go back one page
        if (result.books.length === 0 && query.page > 1) {
          setQuery({ filters: query.filters, page: query.page - 1 });
          return;
        }
        setBooks(result.books);
        setTotal(result.total);
        setLoading(false);
      })
      .catch((error) => {
        if (error.name === "AbortError") return; // cancelled on purpose
        setLoadError(error.message);
        setLoading(false);
      });
    return () => controller.abort();
  }, [query, reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    getStats(controller.signal)
      .then((data) => {
        setStats(data);
        setStatsError(null);
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        setStatsError(error.message);
      });
    return () => controller.abort();
  }, [reloadKey]);

  useEffect(() => {
    const controller = new AbortController();
    listAuthors(controller.signal)
      .then(setAuthors)
      .catch((error) => {
        if (error.name === "AbortError") return;
        setAuthorError(error);
      });
    return () => controller.abort();
  }, [authorsKey]);

  const refresh = () => setReloadKey((key) => key + 1);

  // The screen only changes after the server has confirmed: we wait for the
  // request, then ask the server for fresh data.
  async function handleFormSubmit(data) {
    setSubmitting(true);
    setFormError(null);
    try {
      if (editing) {
        await replaceBook(editing.id, data); // PUT: complete replacement
        setEditing(null);
      } else {
        await createBook(data);
      }
      setFormKey((key) => key + 1);
      refresh();
    } catch (error) {
      setFormError(error);
    } finally {
      setSubmitting(false);
    }
  }

  async function runOnBook(book, action) {
    setBusyId(book.id);
    setActionError(null);
    try {
      await action();
      refresh();
    } catch (error) {
      setActionError(error);
    } finally {
      setBusyId(null);
    }
  }

  // PATCH: only the changed fields. Unchecking "read" also clears the rating.
  function handleToggleRead(book) {
    const changes = book.read ? { read: false, rating: null } : { read: true };
    return runOnBook(book, () => patchBook(book.id, changes));
  }

  function handleRate(book, value) {
    const rating = value === "" ? null : Number(value);
    return runOnBook(book, () => patchBook(book.id, { rating }));
  }

  function handleDelete(book) {
    return runOnBook(book, async () => {
      await deleteBook(book.id);
      if (editing?.id === book.id) setEditing(null);
    });
  }

  async function runOnAuthors(action) {
    setAuthorBusy(true);
    setAuthorError(null);
    try {
      await action();
      setAuthorsKey((key) => key + 1);
      return true;
    } catch (error) {
      setAuthorError(error); // e.g. 409: the author still has books
      return false;
    } finally {
      setAuthorBusy(false);
    }
  }

  const handleAddAuthor = (author) => runOnAuthors(() => createAuthor(author));

  // administrators only: the server answers 403 to anyone else
  const handleUpdateAuthor = (author, changes) =>
    runOnAuthors(async () => {
      await updateAuthor(author.id, changes);
      refresh(); // the books show the author's name
    });

  const handleDeleteAuthor = (author) =>
    runOnAuthors(async () => {
      await deleteAuthor(author.id);
      if (filters.author === author.id) setFilters({ ...filters, author: "" });
    });

  function handleEdit(book) {
    setFormError(null);
    setEditing(book);
    setFormKey((key) => key + 1);
  }

  function handleCancelEdit() {
    setEditing(null);
    setFormError(null);
    setFormKey((key) => key + 1);
  }

  return (
    <div className="app">
      <header className="topbar">
        <h1>Reading List</h1>
        <div className="session">
          <span>
            {user.email} ({user.role})
          </span>
          <button type="button" onClick={logout}>
            Log out
          </button>
        </div>
      </header>

      <div className="layout">
        <main>
          <Filters filters={filters} authors={authors} onChange={setFilters} />
          <ErrorMessage error={actionError} />
          <BookList
            books={books}
            loading={loading}
            error={loadError}
            busyId={busyId}
            onToggleRead={handleToggleRead}
            onRate={handleRate}
            onEdit={handleEdit}
            onDelete={handleDelete}
          />
          <Pagination page={page} pageCount={pageCount} disabled={loading} onChange={setPage} />
        </main>

        <div className="side">
          <StatsPanel stats={stats} error={statsError} />
          <BookForm
            key={formKey}
            book={editing}
            authors={authors}
            submitting={submitting}
            error={formError}
            onSubmit={handleFormSubmit}
            onCancel={handleCancelEdit}
          />
          <AuthorPanel
            authors={authors}
            error={authorError}
            busy={authorBusy}
            isAdmin={isAdmin}
            onAdd={handleAddAuthor}
            onUpdate={handleUpdateAuthor}
            onDelete={handleDeleteAuthor}
          />
        </div>
      </div>
    </div>
  );
}
