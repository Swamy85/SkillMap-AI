import User from "../models/User.js";
import { isObjectIdLike } from "../utils/objectId.js";

function toIso(value) {
  if (value instanceof Date) return value.toISOString();
  return value ?? null;
}

function toUser(doc, { includePassword = false } = {}) {
  if (!doc) return null;
  const user = {
    id: String(doc._id),
    name: doc.name,
    email: doc.email,
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt)
  };
  if (includePassword) user.passwordHash = doc.passwordHash ?? null;
  return user;
}

export async function create({ name, email, passwordHash }) {
  const doc = await User.create({ name, email, passwordHash });
  return toUser(doc.toObject());
}

export async function findByEmail(email, { withPassword = false } = {}) {
  const query = User.findOne({ email });
  if (withPassword) query.select("+passwordHash");
  const doc = await query.lean();
  return toUser(doc, { includePassword: withPassword });
}

export async function findById(id, { withPassword = false } = {}) {
  if (!isObjectIdLike(id)) return null;
  const query = User.findById(id);
  if (withPassword) query.select("+passwordHash");
  const doc = await query.lean();
  return toUser(doc, { includePassword: withPassword });
}

export async function updateName(id, name) {
  if (!isObjectIdLike(id)) return null;
  const doc = await User.findByIdAndUpdate(id, { $set: { name } }, { new: true, runValidators: true }).lean();
  return toUser(doc);
}

export async function updatePasswordHash(id, passwordHash) {
  if (!isObjectIdLike(id)) return null;
  const doc = await User.findByIdAndUpdate(id, { $set: { passwordHash } }, { new: true, runValidators: true }).lean();
  return toUser(doc);
}

export async function deleteById(id) {
  if (!isObjectIdLike(id)) return false;
  const result = await User.deleteOne({ _id: id });
  return result.deletedCount === 1;
}
