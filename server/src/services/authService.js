import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { getJwtExpiresInSeconds, getJwtSecret } from "../config/authConfig.js";
import { analysisRepository, userRepository } from "../repositories/index.js";
import {
  changePasswordSchema,
  deleteAccountSchema,
  loginSchema,
  registerSchema,
  updateProfileSchema
} from "../schemas/authSchemas.js";
import { ApiError } from "../utils/ApiError.js";
import { isObjectIdLike } from "../utils/objectId.js";

const BCRYPT_ROUNDS = 10;
const JWT_ISSUER = "skillmap-ai";
const JWT_ALGORITHM = "HS256";

function firstIssueMessage(error, fallback) {
  return error?.issues?.[0]?.message || fallback;
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function toPublicUser(user) {
  if (!user) return null;
  return {
    id: String(user.id),
    name: user.name,
    email: user.email,
    createdAt: user.createdAt ?? null
  };
}

export function hashPassword(password) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export function verifyPassword(password, passwordHash) {
  return bcrypt.compare(password, passwordHash);
}

export function signAuthToken(user, { expiresInSeconds = getJwtExpiresInSeconds() } = {}) {
  const secret = getJwtSecret();
  return jwt.sign({}, secret, {
    subject: String(user.id),
    issuer: JWT_ISSUER,
    expiresIn: expiresInSeconds,
    algorithm: JWT_ALGORITHM
  });
}

function buildAuthPayload(user) {
  const expiresIn = getJwtExpiresInSeconds();
  return {
    token: signAuthToken(user, { expiresInSeconds: expiresIn }),
    expiresIn,
    user: toPublicUser(user)
  };
}

/**
 * Verifies a bearer token's signature, issuer, and expiry, and returns the
 * decoded payload. Throws typed 401 errors (or 500 AUTH_NOT_CONFIGURED).
 */
export function verifyAuthToken(token) {
  const secret = getJwtSecret();

  let payload;
  try {
    payload = jwt.verify(token, secret, { issuer: JWT_ISSUER, algorithms: [JWT_ALGORITHM] });
  } catch (error) {
    if (error?.name === "TokenExpiredError") {
      throw new ApiError(401, "TOKEN_EXPIRED", "Your session has expired. Please sign in again.");
    }
    throw new ApiError(401, "INVALID_TOKEN", "Your session is invalid. Please sign in again.");
  }

  if (!isPlainObject(payload) || typeof payload.sub !== "string" || !isObjectIdLike(payload.sub)) {
    throw new ApiError(401, "INVALID_TOKEN", "Your session is invalid. Please sign in again.");
  }

  return payload;
}

/**
 * Verifies a token and loads the current user record, so tokens for deleted
 * accounts are rejected even if the signature is still valid.
 */
export async function resolveUserFromToken(token) {
  const payload = verifyAuthToken(token);
  const user = await userRepository.findById(payload.sub);
  if (!user) {
    throw new ApiError(401, "INVALID_TOKEN", "Your session is no longer valid. Please sign in again.");
  }
  return toPublicUser(user);
}

export async function registerUser(body) {
  if (!isPlainObject(body)) {
    throw new ApiError(400, "INVALID_REGISTRATION", "Provide a name, email, and password to create an account.");
  }

  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(
      400,
      "INVALID_REGISTRATION",
      firstIssueMessage(parsed.error, "Check your registration details and try again.")
    );
  }

  // Fail fast if auth is misconfigured before creating an account.
  getJwtSecret();

  const { name, email, password } = parsed.data;
  const existing = await userRepository.findByEmail(email);
  if (existing) {
    throw new ApiError(409, "EMAIL_ALREADY_REGISTERED", "An account with this email already exists.");
  }

  const passwordHash = await hashPassword(password);

  let user;
  try {
    user = await userRepository.create({ name, email, passwordHash });
  } catch (error) {
    if (error?.code === 11000 || error?.code === "DUPLICATE_EMAIL") {
      throw new ApiError(409, "EMAIL_ALREADY_REGISTERED", "An account with this email already exists.");
    }
    throw error;
  }

  return buildAuthPayload(user);
}

export async function loginUser(body) {
  if (!isPlainObject(body)) {
    throw new ApiError(400, "INVALID_LOGIN_REQUEST", "Provide your email and password to sign in.");
  }

  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(400, "INVALID_LOGIN_REQUEST", firstIssueMessage(parsed.error, "Check your sign-in details."));
  }

  getJwtSecret();

  const { email, password } = parsed.data;
  const invalidCredentials = () =>
    new ApiError(401, "INVALID_CREDENTIALS", "Incorrect email or password.");

  const user = await userRepository.findByEmail(email, { withPassword: true });
  if (!user || !user.passwordHash) throw invalidCredentials();

  const matches = await verifyPassword(password, user.passwordHash);
  if (!matches) throw invalidCredentials();

  return buildAuthPayload(user);
}

async function loadUserWithPassword(userId) {
  const user = await userRepository.findById(userId, { withPassword: true });
  if (!user || !user.passwordHash) {
    throw new ApiError(401, "INVALID_TOKEN", "Your session is no longer valid. Please sign in again.");
  }
  return user;
}

export async function updateUserProfile({ userId, body }) {
  if (!isPlainObject(body)) {
    throw new ApiError(400, "INVALID_PROFILE_UPDATE", "Provide a name to update your profile.");
  }

  const parsed = updateProfileSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(
      400,
      "INVALID_PROFILE_UPDATE",
      firstIssueMessage(parsed.error, "Check your profile details and try again.")
    );
  }

  const updated = await userRepository.updateName(userId, parsed.data.name);
  if (!updated) {
    throw new ApiError(401, "INVALID_TOKEN", "Your session is no longer valid. Please sign in again.");
  }

  return { user: toPublicUser(updated) };
}

export async function changeUserPassword({ userId, body }) {
  if (!isPlainObject(body)) {
    throw new ApiError(400, "INVALID_PASSWORD_CHANGE", "Provide your current password and a new password.");
  }

  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(
      400,
      "INVALID_PASSWORD_CHANGE",
      firstIssueMessage(parsed.error, "Check your password details and try again.")
    );
  }

  const { currentPassword, newPassword } = parsed.data;
  const user = await loadUserWithPassword(userId);

  const matches = await verifyPassword(currentPassword, user.passwordHash);
  if (!matches) {
    throw new ApiError(400, "INVALID_CURRENT_PASSWORD", "Your current password is incorrect.");
  }

  const passwordHash = await hashPassword(newPassword);
  const updated = await userRepository.updatePasswordHash(userId, passwordHash);
  if (!updated) {
    throw new ApiError(401, "INVALID_TOKEN", "Your session is no longer valid. Please sign in again.");
  }

  return { user: toPublicUser(updated) };
}

export async function deleteUserAccount({ userId, body }) {
  if (!isPlainObject(body)) {
    throw new ApiError(400, "INVALID_ACCOUNT_DELETION", "Provide your password to delete your account.");
  }

  const parsed = deleteAccountSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(
      400,
      "INVALID_ACCOUNT_DELETION",
      firstIssueMessage(parsed.error, "Check your password and try again.")
    );
  }

  const user = await loadUserWithPassword(userId);
  const matches = await verifyPassword(parsed.data.password, user.passwordHash);
  if (!matches) {
    throw new ApiError(400, "INVALID_CURRENT_PASSWORD", "Your password is incorrect.");
  }

  await analysisRepository.deleteByUser(userId);
  const deleted = await userRepository.deleteById(userId);
  if (!deleted) {
    throw new ApiError(401, "INVALID_TOKEN", "Your session is no longer valid. Please sign in again.");
  }

  return { id: userId };
}
