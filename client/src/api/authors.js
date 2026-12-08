import { request } from "./request.js";

export async function listAuthors(signal) {
  const { data } = await request("/authors", { signal });
  return data;
}

export async function createAuthor(author) {
  const { data } = await request("/authors", { method: "POST", body: author });
  return data;
}

export async function updateAuthor(id, changes) {
  const { data } = await request(`/authors/${id}`, { method: "PATCH", body: changes });
  return data;
}

export async function deleteAuthor(id) {
  await request(`/authors/${id}`, { method: "DELETE" });
}
