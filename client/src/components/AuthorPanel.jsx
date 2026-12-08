import { useState } from "react";
import ErrorMessage from "./ErrorMessage.jsx";

// Everyone can list and add authors. Only an administrator sees the buttons to
// edit or delete them (the server enforces this too and answers 403 otherwise).
// onAdd and onUpdate resolve to true when the server confirmed.
export default function AuthorPanel({ authors, error, busy, isAdmin, onAdd, onUpdate, onDelete }) {
  const [name, setName] = useState("");
  const [born, setBorn] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState("");
  const [editBorn, setEditBorn] = useState("");

  async function handleSubmit(event) {
    event.preventDefault();
    const author = born === "" ? { name } : { name, born: Number(born) };
    if (await onAdd(author)) {
      setName("");
      setBorn("");
    }
  }

  function startEdit(author) {
    setEditingId(author.id);
    setEditName(author.name);
    setEditBorn(author.born ? String(author.born) : "");
  }

  async function saveEdit(author) {
    const changes = { name: editName };
    if (editBorn !== "") changes.born = Number(editBorn);
    if (await onUpdate(author, changes)) setEditingId(null);
  }

  return (
    <section className="panel">
      <h2>Authors</h2>
      <ul className="author-list">
        {authors.map((author) =>
          editingId === author.id ? (
            <li key={author.id} className="author-edit">
              <input value={editName} onChange={(e) => setEditName(e.target.value)} />
              <input
                type="number"
                placeholder="Born"
                value={editBorn}
                onChange={(e) => setEditBorn(e.target.value)}
              />
              <button type="button" disabled={busy} onClick={() => saveEdit(author)}>
                Save
              </button>
              <button type="button" disabled={busy} onClick={() => setEditingId(null)}>
                Cancel
              </button>
            </li>
          ) : (
            <li key={author.id}>
              <span>
                {author.name}
                {author.born ? ` (${author.born})` : ""}
              </span>
              {isAdmin && (
                <span className="author-buttons">
                  <button type="button" disabled={busy} onClick={() => startEdit(author)}>
                    Edit
                  </button>
                  <button type="button" disabled={busy} onClick={() => onDelete(author)}>
                    Delete
                  </button>
                </span>
              )}
            </li>
          ),
        )}
      </ul>

      <form onSubmit={handleSubmit} className="author-form">
        <input placeholder="Author name" value={name} onChange={(e) => setName(e.target.value)} />
        <input
          type="number"
          placeholder="Born (optional)"
          value={born}
          onChange={(e) => setBorn(e.target.value)}
        />
        <button type="submit" disabled={busy}>
          Add author
        </button>
      </form>
      <ErrorMessage error={error} />
    </section>
  );
}
