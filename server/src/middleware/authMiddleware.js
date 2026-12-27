import { resolveUserFromToken } from "../services/authService.js";
import { ApiError } from "../utils/ApiError.js";

function extractBearerToken(req) {
  const header = req.get("authorization");
  if (header === undefined) return { present: false, token: null };
  if (typeof header !== "string") return { present: true, token: null };

  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  return { present: true, token: match ? match[1] : null };
}

async function authenticate(req) {
  const { present, token } = extractBearerToken(req);

  if (!present) {
    throw new ApiError(401, "AUTH_REQUIRED", "Sign in to access this resource.");
  }
  if (!token) {
    throw new ApiError(401, "INVALID_TOKEN", "The authorization header is invalid. Please sign in again.");
  }

  req.user = await resolveUserFromToken(token);
}

/**
 * Requires a valid `Authorization: Bearer <token>` header and attaches the
 * current user to `req.user` (id, name, email only).
 */
export async function requireAuth(req, res, next) {
  try {
    await authenticate(req);
    next();
  } catch (error) {
    next(error);
  }
}

/**
 * Attaches `req.user` when a bearer token is supplied; leaves the request as a
 * guest when no Authorization header is present. A supplied invalid or expired
 * token is rejected with 401 instead of being silently treated as a guest.
 */
export async function optionalAuth(req, res, next) {
  try {
    const { present } = extractBearerToken(req);
    if (!present) {
      next();
      return;
    }
    await authenticate(req);
    next();
  } catch (error) {
    next(error);
  }
}
