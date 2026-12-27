/**
 * Returns a safe internal redirect target. External URLs, protocol-relative
 * URLs, and auth pages are rejected to prevent open redirects and loops.
 */
export function getSafeRedirect(value, fallback = "/home") {
  if (typeof value !== "string") return fallback;

  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (trimmed === "/login" || trimmed.startsWith("/login?") || trimmed === "/register" || trimmed.startsWith("/register?")) {
    return fallback;
  }

  return trimmed;
}
