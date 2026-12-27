import { randomBytes } from "node:crypto";

// In-memory backing store used only in tests (NODE_ENV=test) or when
// ANALYSIS_STORE=memory. Production always uses the MongoDB repositories.
const state = {
  users: [],
  analyses: []
};

let lastTimestamp = 0;

export function getMemoryState() {
  return state;
}

export function nextMemoryId() {
  return randomBytes(12).toString("hex");
}

/**
 * Monotonic timestamp so records created in the same millisecond still sort in
 * creation order (newest first in history listings).
 */
export function memoryNow() {
  const now = Date.now();
  lastTimestamp = now > lastTimestamp ? now : lastTimestamp + 1;
  return new Date(lastTimestamp);
}

export function resetMemoryStore() {
  state.users.length = 0;
  state.analyses.length = 0;
}
