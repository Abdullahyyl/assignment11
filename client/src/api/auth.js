import { request } from "./request.js";

// Resolves to { token, user }
export async function login(email, password) {
  const { data } = await request("/auth/login", { method: "POST", body: { email, password } });
  return data;
}

// Resolves to the new user. Registration does not log in: AuthContext does that.
export async function register(email, password) {
  const { data } = await request("/auth/register", { method: "POST", body: { email, password } });
  return data;
}

export async function getMe(signal) {
  const { data } = await request("/me", { signal });
  return data;
}
