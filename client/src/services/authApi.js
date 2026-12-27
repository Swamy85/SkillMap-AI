import { AnalysisRequestError, buildAuthHeaders, getApiBaseUrl } from "./analysisApi.js";

const TOKEN_STORAGE_KEY = "skillmap.auth.token";
const USER_STORAGE_KEY = "skillmap.auth.user";

function getStorage() {
  try {
    return typeof window !== "undefined" && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Reads the cached session from localStorage. The token is still verified
 * against /auth/me on app start; the cached user only avoids UI flicker.
 */
export function loadStoredSession() {
  const storage = getStorage();
  if (!storage) return { token: null, user: null };

  try {
    const token = storage.getItem(TOKEN_STORAGE_KEY);
    if (!token) return { token: null, user: null };

    const rawUser = storage.getItem(USER_STORAGE_KEY);
    let user = null;
    if (rawUser) {
      try {
        const parsed = JSON.parse(rawUser);
        if (parsed && typeof parsed === "object" && typeof parsed.id === "string" && typeof parsed.email === "string") {
          user = parsed;
        }
      } catch {
        user = null;
      }
    }

    return { token, user };
  } catch {
    return { token: null, user: null };
  }
}

export function saveStoredSession({ token, user }) {
  const storage = getStorage();
  if (!storage) return;

  try {
    if (token) storage.setItem(TOKEN_STORAGE_KEY, token);
    else storage.removeItem(TOKEN_STORAGE_KEY);

    if (user) storage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    else storage.removeItem(USER_STORAGE_KEY);
  } catch {
    // Storage can be unavailable (private mode / quota); the in-memory session still works.
  }
}

export function clearStoredSession() {
  const storage = getStorage();
  if (!storage) return;

  try {
    storage.removeItem(TOKEN_STORAGE_KEY);
    storage.removeItem(USER_STORAGE_KEY);
  } catch {
    // Ignore storage failures while signing out.
  }
}

function isValidUser(user) {
  return Boolean(user && typeof user === "object" && typeof user.id === "string" && typeof user.email === "string");
}

async function authRequest({
  path,
  method = "GET",
  body,
  token = null,
  signal,
  baseUrl = getApiBaseUrl(),
  fetchImpl = fetch
}) {
  const headers = { Accept: "application/json", ...buildAuthHeaders(token) };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetchImpl(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal
    });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new AnalysisRequestError("Could not reach the authentication service. Check your connection and try again.", {
      code: "NETWORK_ERROR",
      retryable: true
    });
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new AnalysisRequestError(payload?.message || `The request failed (HTTP ${response.status}).`, {
      code: payload?.error?.code || "REQUEST_FAILED",
      status: response.status,
      retryable: payload?.error?.retryable ?? response.status >= 500
    });
  }

  return payload;
}

function parseAuthPayload(payload) {
  const data = payload?.data;
  if (!data || typeof data.token !== "string" || !data.token || !isValidUser(data.user)) {
    throw new AnalysisRequestError("The authentication service returned an unexpected response. Please try again.", {
      code: "INVALID_RESPONSE",
      retryable: true
    });
  }

  return {
    token: data.token,
    expiresIn: data.expiresIn ?? null,
    user: data.user
  };
}

export async function registerRequest({
  name,
  email,
  password,
  signal,
  baseUrl = getApiBaseUrl(),
  fetchImpl = fetch
}) {
  const payload = await authRequest({
    path: "/auth/register",
    method: "POST",
    body: { name, email, password },
    signal,
    baseUrl,
    fetchImpl
  });
  return parseAuthPayload(payload);
}

export async function loginRequest({
  email,
  password,
  signal,
  baseUrl = getApiBaseUrl(),
  fetchImpl = fetch
}) {
  const payload = await authRequest({
    path: "/auth/login",
    method: "POST",
    body: { email, password },
    signal,
    baseUrl,
    fetchImpl
  });
  return parseAuthPayload(payload);
}

function requireAuthToken(token) {
  const normalized = typeof token === "string" ? token.trim() : "";
  if (!normalized) {
    throw new AnalysisRequestError("Sign in to continue.", {
      code: "AUTH_REQUIRED",
      status: 401,
      retryable: false
    });
  }
  return normalized;
}

function parseUserPayload(payload) {
  if (!payload?.data || !isValidUser(payload.data.user)) {
    throw new AnalysisRequestError("The authentication service returned an unexpected response. Please try again.", {
      code: "INVALID_RESPONSE",
      retryable: true
    });
  }
  return payload.data.user;
}

export async function getCurrentUserRequest({
  token,
  signal,
  baseUrl = getApiBaseUrl(),
  fetchImpl = fetch
}) {
  const normalizedToken = requireAuthToken(token);

  const payload = await authRequest({
    path: "/auth/me",
    method: "GET",
    token: normalizedToken,
    signal,
    baseUrl,
    fetchImpl
  });

  return parseUserPayload(payload);
}

export async function updateProfileRequest({
  token,
  name,
  signal,
  baseUrl = getApiBaseUrl(),
  fetchImpl = fetch
}) {
  const normalizedToken = requireAuthToken(token);

  const payload = await authRequest({
    path: "/auth/me",
    method: "PATCH",
    body: { name },
    token: normalizedToken,
    signal,
    baseUrl,
    fetchImpl
  });

  return parseUserPayload(payload);
}

export async function changePasswordRequest({
  token,
  currentPassword,
  newPassword,
  signal,
  baseUrl = getApiBaseUrl(),
  fetchImpl = fetch
}) {
  const normalizedToken = requireAuthToken(token);

  const payload = await authRequest({
    path: "/auth/change-password",
    method: "POST",
    body: { currentPassword, newPassword },
    token: normalizedToken,
    signal,
    baseUrl,
    fetchImpl
  });

  return parseUserPayload(payload);
}

export async function deleteAccountRequest({
  token,
  password,
  signal,
  baseUrl = getApiBaseUrl(),
  fetchImpl = fetch
}) {
  const normalizedToken = requireAuthToken(token);

  const payload = await authRequest({
    path: "/auth/me",
    method: "DELETE",
    body: { password },
    token: normalizedToken,
    signal,
    baseUrl,
    fetchImpl
  });

  if (!payload?.data || typeof payload.data.id !== "string" || !payload.data.id) {
    throw new AnalysisRequestError("The authentication service returned an unexpected response. Please try again.", {
      code: "INVALID_RESPONSE",
      retryable: true
    });
  }

  return payload.data;
}

/**
 * Best-effort server logout. JWTs are stateless, so the client is responsible
 * for discarding the token.
 */
export async function logoutRequest({
  token,
  signal,
  baseUrl = getApiBaseUrl(),
  fetchImpl = fetch
}) {
  const normalizedToken = typeof token === "string" ? token.trim() : "";
  if (!normalizedToken) return;

  await authRequest({
    path: "/auth/logout",
    method: "POST",
    token: normalizedToken,
    signal,
    baseUrl,
    fetchImpl
  });
}
