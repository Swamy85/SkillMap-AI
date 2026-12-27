const OBJECT_ID_PATTERN = /^[a-fA-F0-9]{24}$/;

/**
 * Strict 24-hex-character check used for MongoDB ObjectIds and the in-memory
 * test store ids, so malformed ids are rejected before any database query.
 */
export function isObjectIdLike(value) {
  return typeof value === "string" && OBJECT_ID_PATTERN.test(value);
}
