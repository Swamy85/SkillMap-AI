import { getMemoryState, memoryNow, nextMemoryId } from "./memoryStore.js";

function toUser(record, { withPassword = false } = {}) {
  if (!record) return null;
  const user = {
    id: record.id,
    name: record.name,
    email: record.email,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
  if (withPassword) user.passwordHash = record.passwordHash;
  return user;
}

export async function create({ name, email, passwordHash }) {
  const state = getMemoryState();

  if (state.users.some((user) => user.email === email)) {
    const error = new Error("An account with this email already exists.");
    error.code = "DUPLICATE_EMAIL";
    throw error;
  }

  const timestamp = memoryNow().toISOString();
  const record = {
    id: nextMemoryId(),
    name,
    email,
    passwordHash,
    createdAt: timestamp,
    updatedAt: timestamp
  };

  state.users.push(record);
  return toUser(record);
}

export async function findByEmail(email, { withPassword = false } = {}) {
  const record = getMemoryState().users.find((user) => user.email === email);
  return toUser(record, { withPassword });
}

export async function findById(id, { withPassword = false } = {}) {
  const record = getMemoryState().users.find((user) => user.id === id);
  return toUser(record, { withPassword });
}

export async function updateName(id, name) {
  const record = getMemoryState().users.find((user) => user.id === id);
  if (!record) return null;
  record.name = name;
  record.updatedAt = memoryNow().toISOString();
  return toUser(record);
}

export async function updatePasswordHash(id, passwordHash) {
  const record = getMemoryState().users.find((user) => user.id === id);
  if (!record) return null;
  record.passwordHash = passwordHash;
  record.updatedAt = memoryNow().toISOString();
  return toUser(record);
}

export async function deleteById(id) {
  const state = getMemoryState();
  const index = state.users.findIndex((user) => user.id === id);
  if (index === -1) return false;
  state.users.splice(index, 1);
  return true;
}
