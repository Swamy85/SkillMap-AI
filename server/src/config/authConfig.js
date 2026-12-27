import { ApiError } from "../utils/ApiError.js";

export const DEFAULT_JWT_EXPIRES_IN = "7d";
const DEFAULT_JWT_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60;
const UNIT_SECONDS = Object.freeze({
  s: 1,
  m: 60,
  h: 60 * 60,
  d: 24 * 60 * 60,
  w: 7 * 24 * 60 * 60
});

/**
 * Reads the JWT signing secret at call time so tests and runtime configuration
 * are always respected without re-importing modules. A missing secret fails
 * closed with a configuration error instead of signing tokens with a default.
 */
export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (typeof secret !== "string" || secret.trim().length === 0) {
    throw new ApiError(500, "AUTH_NOT_CONFIGURED", "Authentication is not configured on the server.");
  }
  return secret;
}

/**
 * Parses JWT_EXPIRES_IN values such as "7d", "12h", "30m", or a number of
 * seconds. Unset or unparseable values fall back to the 7-day default.
 */
export function resolveJwtExpiresInSeconds(raw = process.env.JWT_EXPIRES_IN) {
  if (raw === undefined || raw === null || String(raw).trim() === "") {
    return DEFAULT_JWT_EXPIRES_IN_SECONDS;
  }

  const value = String(raw).trim().toLowerCase();

  if (/^\d+$/.test(value)) {
    const seconds = Number(value);
    return Number.isFinite(seconds) && seconds > 0 ? seconds : DEFAULT_JWT_EXPIRES_IN_SECONDS;
  }

  const match = /^(\d+)([smhdw])$/.exec(value);
  if (!match) return DEFAULT_JWT_EXPIRES_IN_SECONDS;

  const seconds = Number(match[1]) * UNIT_SECONDS[match[2]];
  return Number.isFinite(seconds) && seconds > 0 ? seconds : DEFAULT_JWT_EXPIRES_IN_SECONDS;
}

export function getJwtExpiresInSeconds() {
  return resolveJwtExpiresInSeconds(process.env.JWT_EXPIRES_IN);
}
