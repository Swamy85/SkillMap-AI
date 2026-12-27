import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { resolveJwtExpiresInSeconds } from "../src/config/authConfig.js";
import { resetMemoryStore } from "../src/repositories/memoryStore.js";
import { userRepository } from "../src/repositories/index.js";
import {
  createPdfBuffer,
  createValidAIResponse,
  createValidRoadmapResponse,
  SAMPLE_JOB_DESCRIPTION,
  SAMPLE_RESUME_LINES
} from "./helpers/fixtures.js";
import { sendOllamaContent, startStubOllama } from "./helpers/stubOllama.js";
import { parseNdjson, postAnalysis, postRoadmap, requestJson, startTestServer } from "./helpers/testServer.js";

const JWT_SECRET = "test-secret-for-skillmap-auth-tests-1234567890";
const JWT_ISSUER = "skillmap-ai";
const pdfBuffer = createPdfBuffer(SAMPLE_RESUME_LINES);

let server;
let stub;

function configureAI() {
  process.env.AI_PROVIDER = "ollama";
  process.env.OLLAMA_BASE_URL = stub.baseUrl;
  process.env.OLLAMA_MODEL = "stub-model";
  process.env.AI_TIMEOUT_MS = "5000";
  delete process.env.OLLAMA_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_MODEL;
}

async function setupStub(handler) {
  if (stub) await stub.close();
  stub = await startStubOllama(handler);
  configureAI();
  return stub;
}

function respondWithAnalysis(payload = createValidAIResponse()) {
  return setupStub(({ res }) => sendOllamaContent(res, JSON.stringify(payload)));
}

function respondWithRoadmap(skills = ["HTML", "CSS", "TypeScript", "Git", "Next.js", "Jest"]) {
  return setupStub(({ res }) => sendOllamaContent(res, JSON.stringify(createValidRoadmapResponse(skills))));
}

function createStrongResumeAIResponse() {
  const response = createValidAIResponse({ job: false });
  for (const key of [
    "technicalSkills",
    "programmingLanguages",
    "frameworks",
    "databases",
    "cloudTechnologies",
    "developmentTools",
    "softSkills"
  ]) {
    response.resume[key] = [];
  }
  response.resume.programmingLanguages = [
    {
      name: "JavaScript",
      evidence: "Skills: JavaScript, TypeScript",
      evidenceLocation: "Skills",
      confidence: 0.95,
      proficiencyLevel: "advanced",
      proficiencyScore: 90
    }
  ];
  response.resume.education = [];
  response.resume.experience = [];
  response.resume.projects = [];
  response.resume.certifications = [];
  return response;
}

async function register(overrides = {}) {
  const payload = {
    name: "Ada Lovelace",
    email: "ada@example.com",
    password: "analytical-engine-1843",
    ...overrides
  };
  const result = await requestJson(server.baseUrl, "/auth/register", { method: "POST", body: payload });
  return { ...result, payload };
}

async function registerSecond() {
  return register({ name: "Grace Hopper", email: "grace@example.com", password: "compiler-bug-1952" });
}

function expiredTokenFor(subject) {
  return jwt.sign({}, JWT_SECRET, { subject, issuer: JWT_ISSUER, expiresIn: -10, algorithm: "HS256" });
}

function createSavedJobAnalysis(token) {
  return postAnalysis(server.baseUrl, {
    file: pdfBuffer,
    fileName: "jane-doe.pdf",
    fileType: "application/pdf",
    mode: "job",
    jobDescription: SAMPLE_JOB_DESCRIPTION,
    token
  });
}

const validRoadmapBody = {
  mode: "resume",
  analysis: {
    mode: "resume",
    resume: {
      extractedSkills: [
        {
          name: "React",
          category: "framework",
          confidence: 0.9,
          estimatedProficiency: { level: "advanced", score: 85 }
        }
      ]
    },
    job: null
  }
};

before(async () => {
  server = await startTestServer();
});

beforeEach(async () => {
  resetMemoryStore();
  process.env.JWT_SECRET = JWT_SECRET;
  process.env.JWT_EXPIRES_IN = "1h";
  await respondWithAnalysis();
});

after(async () => {
  if (stub) await stub.close();
  if (server) await server.close();
});

// ---------------------------------------------------------------------------
// JWT configuration
// ---------------------------------------------------------------------------

test("resolveJwtExpiresInSeconds parses supported durations and falls back to 7 days", () => {
  const previous = process.env.JWT_EXPIRES_IN;
  delete process.env.JWT_EXPIRES_IN;

  try {
    assert.equal(resolveJwtExpiresInSeconds(), 604800);
    assert.equal(resolveJwtExpiresInSeconds(""), 604800);
    assert.equal(resolveJwtExpiresInSeconds("7d"), 604800);
    assert.equal(resolveJwtExpiresInSeconds("12h"), 43200);
    assert.equal(resolveJwtExpiresInSeconds("30m"), 1800);
    assert.equal(resolveJwtExpiresInSeconds("45s"), 45);
    assert.equal(resolveJwtExpiresInSeconds("2w"), 1209600);
    assert.equal(resolveJwtExpiresInSeconds("3600"), 3600);
    assert.equal(resolveJwtExpiresInSeconds("bogus"), 604800);
    assert.equal(resolveJwtExpiresInSeconds("0d"), 604800);
    assert.equal(resolveJwtExpiresInSeconds("-5m"), 604800);
  } finally {
    process.env.JWT_EXPIRES_IN = previous;
  }
});

// ---------------------------------------------------------------------------
// Registration, login, session
// ---------------------------------------------------------------------------

test("POST /auth/register creates an account, hashes the password, and returns a usable token", async () => {
  const { status, json, payload } = await register();

  assert.equal(status, 201);
  assert.equal(json.success, true);
  assert.equal(json.message, "Account created.");
  assert.equal(typeof json.data.token, "string");
  assert.ok(json.data.token.split(".").length === 3);
  assert.equal(json.data.expiresIn, 3600);
  assert.deepEqual(Object.keys(json.data.user).sort(), ["createdAt", "email", "id", "name"]);
  assert.equal(json.data.user.name, "Ada Lovelace");
  assert.equal(json.data.user.email, "ada@example.com");
  assert.match(json.data.user.id, /^[a-f0-9]{24}$/);
  assert.ok(!Number.isNaN(Date.parse(json.data.user.createdAt)));
  assert.equal(JSON.stringify(json).includes(payload.password), false);
  assert.equal("password" in json.data.user, false);
  assert.equal("passwordHash" in json.data.user, false);

  const stored = await userRepository.findByEmail("ada@example.com", { withPassword: true });
  assert.notEqual(stored.passwordHash, payload.password);
  assert.match(stored.passwordHash, /^\$2[aby]\$/);

  const me = await requestJson(server.baseUrl, "/auth/me", { token: json.data.token });
  assert.equal(me.status, 200);
  assert.deepEqual(me.json.data.user, json.data.user);
});

test("POST /auth/register validates name, email, and password with 400 INVALID_REGISTRATION", async () => {
  const cases = [
    [{}, "Name is required."],
    [{ name: "Ada", email: "not-an-email", password: "long-enough-password" }, "Enter a valid email address."],
    [{ name: "Ada", email: "ada@example.com", password: "short" }, "Password must be at least 8 characters."],
    [{ name: "Ada", email: "ada@example.com", password: "x".repeat(73) }, "Password must be at most 72 characters."],
    [{ name: "A", email: "ada@example.com", password: "long-enough-password" }, "Name must be at least 2 characters."]
  ];

  for (const [body, expectedMessage] of cases) {
    const result = await requestJson(server.baseUrl, "/auth/register", { method: "POST", body });
    assert.equal(result.status, 400);
    assert.equal(result.json.success, false);
    assert.equal(result.json.error.code, "INVALID_REGISTRATION");
    assert.equal(result.json.error.retryable, false);
    assert.equal(result.json.message, expectedMessage);
  }

  const arrayBody = await requestJson(server.baseUrl, "/auth/register", { method: "POST", body: [] });
  assert.equal(arrayBody.status, 400);
  assert.equal(arrayBody.json.error.code, "INVALID_REGISTRATION");

  const stored = await userRepository.findByEmail("ada@example.com");
  assert.equal(stored, null);
});

test("POST /auth/register rejects duplicate emails case-insensitively with 409", async () => {
  const first = await register(); // payload email is stored lowercase
  assert.equal(first.status, 201);

  const duplicate = await register({ email: "ADA@EXAMPLE.COM", name: "Another Ada" });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.json.success, false);
  assert.equal(duplicate.json.error.code, "EMAIL_ALREADY_REGISTERED");
  assert.equal(duplicate.json.error.retryable, false);

  const me = await requestJson(server.baseUrl, "/auth/me", { token: first.json.data.token });
  assert.equal(me.status, 200);
  assert.equal(me.json.data.user.email, "ada@example.com");
});

test("POST /auth/login accepts normalized email and rejects bad credentials uniformly", async () => {
  await register();

  const login = await requestJson(server.baseUrl, "/auth/login", {
    method: "POST",
    body: { email: "  ADA@Example.com  ", password: "analytical-engine-1843" }
  });
  assert.equal(login.status, 200);
  assert.equal(login.json.success, true);
  assert.equal(typeof login.json.data.token, "string");
  assert.equal(login.json.data.user.email, "ada@example.com");
  assert.equal(login.json.data.expiresIn, 3600);

  const me = await requestJson(server.baseUrl, "/auth/me", { token: login.json.data.token });
  assert.equal(me.status, 200);
  assert.equal(me.json.data.user.name, "Ada Lovelace");

  const wrongPassword = await requestJson(server.baseUrl, "/auth/login", {
    method: "POST",
    body: { email: "ada@example.com", password: "wrong-password" }
  });
  const unknownEmail = await requestJson(server.baseUrl, "/auth/login", {
    method: "POST",
    body: { email: "nobody@example.com", password: "wrong-password" }
  });

  for (const result of [wrongPassword, unknownEmail]) {
    assert.equal(result.status, 401);
    assert.equal(result.json.success, false);
    assert.equal(result.json.error.code, "INVALID_CREDENTIALS");
    assert.equal(result.json.error.retryable, false);
    assert.equal(result.json.message, "Incorrect email or password.");
    assert.equal("data" in result.json, false);
  }
});

test("POST /auth/login validates malformed requests with 400 INVALID_LOGIN_REQUEST", async () => {
  const cases = [
    [{}, "Email is required."],
    [{ email: "not-an-email", password: "some-password" }, "Enter a valid email address."],
    [{ email: "ada@example.com", password: "" }, "Password is required."]
  ];

  for (const [body, expectedMessage] of cases) {
    const result = await requestJson(server.baseUrl, "/auth/login", { method: "POST", body });
    assert.equal(result.status, 400);
    assert.equal(result.json.error.code, "INVALID_LOGIN_REQUEST");
    assert.equal(result.json.message, expectedMessage);
  }

  const arrayBody = await requestJson(server.baseUrl, "/auth/login", { method: "POST", body: [] });
  assert.equal(arrayBody.status, 400);
  assert.equal(arrayBody.json.error.code, "INVALID_LOGIN_REQUEST");
});

test("GET /auth/me rejects missing, malformed, invalid, and expired tokens", async () => {
  const { json } = await register();
  const userId = json.data.user.id;

  const missing = await requestJson(server.baseUrl, "/auth/me");
  assert.equal(missing.status, 401);
  assert.equal(missing.json.error.code, "AUTH_REQUIRED");

  const malformed = await requestJson(server.baseUrl, "/auth/me", {
    headers: { Authorization: "Basic abc123" }
  });
  assert.equal(malformed.status, 401);
  assert.equal(malformed.json.error.code, "INVALID_TOKEN");

  const garbage = await requestJson(server.baseUrl, "/auth/me", { token: "not-a-real-token" });
  assert.equal(garbage.status, 401);
  assert.equal(garbage.json.error.code, "INVALID_TOKEN");

  const wrongSecret = jwt.sign({}, "another-secret", {
    subject: userId,
    issuer: JWT_ISSUER,
    expiresIn: 3600,
    algorithm: "HS256"
  });
  const forged = await requestJson(server.baseUrl, "/auth/me", { token: wrongSecret });
  assert.equal(forged.status, 401);
  assert.equal(forged.json.error.code, "INVALID_TOKEN");

  const wrongIssuer = jwt.sign({}, JWT_SECRET, {
    subject: userId,
    issuer: "someone-else",
    expiresIn: 3600,
    algorithm: "HS256"
  });
  const badIssuer = await requestJson(server.baseUrl, "/auth/me", { token: wrongIssuer });
  assert.equal(badIssuer.status, 401);
  assert.equal(badIssuer.json.error.code, "INVALID_TOKEN");

  const expired = await requestJson(server.baseUrl, "/auth/me", { token: expiredTokenFor(userId) });
  assert.equal(expired.status, 401);
  assert.equal(expired.json.error.code, "TOKEN_EXPIRED");
  assert.equal(expired.json.error.retryable, false);

  const deletedUserToken = jwt.sign({}, JWT_SECRET, {
    subject: "abcdefabcdefabcdefabcdef",
    issuer: JWT_ISSUER,
    expiresIn: 3600,
    algorithm: "HS256"
  });
  const deletedUser = await requestJson(server.baseUrl, "/auth/me", { token: deletedUserToken });
  assert.equal(deletedUser.status, 401);
  assert.equal(deletedUser.json.error.code, "INVALID_TOKEN");
});

test("POST /auth/logout always succeeds and returns a JSON envelope", async () => {
  const { json } = await register();

  const withoutToken = await requestJson(server.baseUrl, "/auth/logout", { method: "POST" });
  assert.equal(withoutToken.status, 200);
  assert.equal(withoutToken.json.success, true);

  const withToken = await requestJson(server.baseUrl, "/auth/logout", {
    method: "POST",
    token: json.data.token
  });
  assert.equal(withToken.status, 200);
  assert.equal(withToken.json.success, true);
  assert.equal(withToken.json.message, "Signed out.");
});

test("auth endpoints fail closed with 500 AUTH_NOT_CONFIGURED when JWT_SECRET is missing", async () => {
  delete process.env.JWT_SECRET;

  try {
    const registration = await register();
    assert.equal(registration.status, 500);
    assert.equal(registration.json.success, false);
    assert.equal(registration.json.error.code, "AUTH_NOT_CONFIGURED");

    const stored = await userRepository.findByEmail("ada@example.com");
    assert.equal(stored, null, "No account should be created when auth is misconfigured");

    const me = await requestJson(server.baseUrl, "/auth/me", { token: "some-token" });
    assert.equal(me.status, 500);
    assert.equal(me.json.error.code, "AUTH_NOT_CONFIGURED");
  } finally {
    process.env.JWT_SECRET = JWT_SECRET;
  }
});

// ---------------------------------------------------------------------------
// Analysis persistence
// ---------------------------------------------------------------------------

test("guest analyses are not saved and guest history access is rejected", async () => {
  const guest = await postAnalysis(server.baseUrl, {
    file: pdfBuffer,
    mode: "job",
    jobDescription: SAMPLE_JOB_DESCRIPTION
  });
  assert.equal(guest.status, 200);
  assert.equal(guest.json.data.savedAnalysisId, undefined);
  assert.equal(guest.json.data.savedAt, undefined);

  const unauthenticated = await requestJson(server.baseUrl, "/analysis/history");
  assert.equal(unauthenticated.status, 401);
  assert.equal(unauthenticated.json.error.code, "AUTH_REQUIRED");

  const { json } = await register();
  const history = await requestJson(server.baseUrl, "/analysis/history", { token: json.data.token });
  assert.equal(history.status, 200);
  assert.deepEqual(history.json.data, { items: [], count: 0 });
});

test("a signed-in analysis is saved with full results, file metadata, and timestamps but no file bytes", async () => {
  const { json: auth } = await register();
  const token = auth.data.token;

  const processed = await createSavedJobAnalysis(token);
  assert.equal(processed.status, 200);
  const { savedAnalysisId, savedAt, ...analysis } = processed.json.data;
  assert.match(savedAnalysisId, /^[a-f0-9]{24}$/);
  assert.ok(!Number.isNaN(Date.parse(savedAt)));

  const history = await requestJson(server.baseUrl, "/analysis/history", { token });
  assert.equal(history.status, 200);
  assert.equal(history.json.data.count, 1);
  const summary = history.json.data.items[0];
  assert.equal(summary.id, savedAnalysisId);
  assert.equal(summary.mode, "job");
  assert.equal(summary.fileName, "jane-doe.pdf");
  assert.equal(summary.targetRole, "Frontend Developer");
  assert.equal(summary.skillCount, analysis.resume.extractedSkills.length);
  assert.equal(summary.hasRoadmap, false);
  assert.equal(summary.roadmapStepCount, 0);
  assert.equal(summary.roadmapCompletedCount, 0);
  assert.equal(summary.roadmapProgressPercent, 0);
  assert.equal(summary.roadmapReason, null);
  assert.equal(summary.createdAt, savedAt);
  assert.ok(!Number.isNaN(Date.parse(summary.updatedAt)));
  assert.equal("analysis" in summary, false);

  const detail = await requestJson(server.baseUrl, `/analysis/history/${savedAnalysisId}`, { token });
  assert.equal(detail.status, 200);
  const record = detail.json.data;
  assert.equal(record.id, savedAnalysisId);
  assert.equal(record.mode, "job");
  assert.deepEqual(record.analysis, analysis);
  assert.equal(record.analysis.job.description, SAMPLE_JOB_DESCRIPTION);
  assert.equal(record.analysis.analysisStatus, "completed");
  assert.equal(record.roadmap, null);
  assert.equal(record.createdAt, savedAt);
  assert.ok(!Number.isNaN(Date.parse(record.updatedAt)));
  assert.equal("userId" in record, false);

  assert.deepEqual(record.file, {
    name: "jane-doe.pdf",
    size: pdfBuffer.length,
    mimeType: "application/pdf",
    type: "pdf"
  });
  assert.deepEqual(Object.keys(record.file).sort(), ["mimeType", "name", "size", "type"]);
  assert.equal("buffer" in record.file, false);
  assert.equal(JSON.stringify(record).includes("%PDF-"), false);
  assert.equal(JSON.stringify(record).includes("base64"), false);
});

test("NDJSON analysis responses include the saved id for signed-in users", async () => {
  const { json: auth } = await register();
  const token = auth.data.token;

  const result = await postAnalysis(server.baseUrl, {
    file: pdfBuffer,
    mode: "resume",
    accept: "application/x-ndjson",
    token
  });
  assert.equal(result.status, 200);
  assert.match(result.contentType, /application\/x-ndjson/);

  const events = parseNdjson(result.text);
  const finalEvent = events.at(-1);
  assert.equal(finalEvent.type, "result");
  assert.match(finalEvent.data.savedAnalysisId, /^[a-f0-9]{24}$/);
  const { savedAnalysisId, savedAt, ...analysis } = finalEvent.data;
  assert.ok(!Number.isNaN(Date.parse(savedAt)));

  const detail = await requestJson(server.baseUrl, `/analysis/history/${savedAnalysisId}`, { token });
  assert.equal(detail.status, 200);
  assert.deepEqual(detail.json.data.analysis, analysis);
});

test("history lists only the user's analyses, newest first", async () => {
  const first = await register();
  const token = first.json.data.token;

  const resumeRun = await postAnalysis(server.baseUrl, { file: pdfBuffer, mode: "resume", token });
  const jobRun = await createSavedJobAnalysis(token);
  assert.equal(resumeRun.status, 200);
  assert.equal(jobRun.status, 200);

  const history = await requestJson(server.baseUrl, "/analysis/history", { token });
  assert.equal(history.status, 200);
  assert.equal(history.json.data.count, 2);
  assert.deepEqual(
    history.json.data.items.map((item) => ({ id: item.id, mode: item.mode })),
    [
      { id: jobRun.json.data.savedAnalysisId, mode: "job" },
      { id: resumeRun.json.data.savedAnalysisId, mode: "resume" }
    ]
  );

  const second = await registerSecond();
  const otherHistory = await requestJson(server.baseUrl, "/analysis/history", {
    token: second.json.data.token
  });
  assert.equal(otherHistory.status, 200);
  assert.deepEqual(otherHistory.json.data, { items: [], count: 0 });
});

test("history detail, delete, and ownership isolation return 401, 403, 404, and 400 as appropriate", async () => {
  const owner = await register();
  const ownerToken = owner.json.data.token;
  const other = await registerSecond();
  const otherToken = other.json.data.token;

  const saved = await createSavedJobAnalysis(ownerToken);
  const analysisId = saved.json.data.savedAnalysisId;
  const missingId = "abcdefabcdefabcdefabcdef";

  // Unauthenticated and malformed-token requests get 401.
  for (const request of [
    () => requestJson(server.baseUrl, "/analysis/history"),
    () => requestJson(server.baseUrl, `/analysis/history/${analysisId}`),
    () => requestJson(server.baseUrl, `/analysis/history/${analysisId}`, { method: "DELETE" })
  ]) {
    const missingAuth = await request();
    assert.equal(missingAuth.status, 401);
    assert.equal(missingAuth.json.error.code, "AUTH_REQUIRED");
  }

  const badToken = await requestJson(server.baseUrl, "/analysis/history", { token: "not-a-token" });
  assert.equal(badToken.status, 401);
  assert.equal(badToken.json.error.code, "INVALID_TOKEN");

  // Another signed-in user cannot read, delete, or generate a roadmap from the record.
  const forbiddenRead = await requestJson(server.baseUrl, `/analysis/history/${analysisId}`, {
    token: otherToken
  });
  assert.equal(forbiddenRead.status, 403);
  assert.equal(forbiddenRead.json.success, false);
  assert.equal(forbiddenRead.json.error.code, "FORBIDDEN");
  assert.equal("data" in forbiddenRead.json, false);
  assert.equal(forbiddenRead.text.includes("Frontend Developer"), false);

  const forbiddenDelete = await requestJson(server.baseUrl, `/analysis/history/${analysisId}`, {
    method: "DELETE",
    token: otherToken
  });
  assert.equal(forbiddenDelete.status, 403);
  assert.equal(forbiddenDelete.json.error.code, "FORBIDDEN");

  const forbiddenRoadmap = await postRoadmap(
    server.baseUrl,
    { analysisId },
    { headers: { Authorization: `Bearer ${otherToken}` } }
  );
  assert.equal(forbiddenRoadmap.status, 403);
  assert.equal(forbiddenRoadmap.json.error.code, "FORBIDDEN");
  assert.equal(stub.requestCount, 1, "Only the original analysis call should have reached the AI provider");

  // The owner's record is untouched by the forbidden requests.
  const stillThere = await requestJson(server.baseUrl, `/analysis/history/${analysisId}`, { token: ownerToken });
  assert.equal(stillThere.status, 200);

  // Missing records and malformed ids.
  const notFoundRead = await requestJson(server.baseUrl, `/analysis/history/${missingId}`, { token: ownerToken });
  assert.equal(notFoundRead.status, 404);
  assert.equal(notFoundRead.json.error.code, "ANALYSIS_NOT_FOUND");

  const notFoundDelete = await requestJson(server.baseUrl, `/analysis/history/${missingId}`, {
    method: "DELETE",
    token: ownerToken
  });
  assert.equal(notFoundDelete.status, 404);
  assert.equal(notFoundDelete.json.error.code, "ANALYSIS_NOT_FOUND");

  for (const badId of ["not-an-id", "123", "zzzzzzzzzzzzzzzzzzzzzzzz"]) {
    const malformedRead = await requestJson(server.baseUrl, `/analysis/history/${badId}`, { token: ownerToken });
    assert.equal(malformedRead.status, 400);
    assert.equal(malformedRead.json.error.code, "INVALID_ANALYSIS_ID");

    const malformedDelete = await requestJson(server.baseUrl, `/analysis/history/${badId}`, {
      method: "DELETE",
      token: ownerToken
    });
    assert.equal(malformedDelete.status, 400);
    assert.equal(malformedDelete.json.error.code, "INVALID_ANALYSIS_ID");
  }

  // The owner can delete the record; it disappears for everyone.
  const deleted = await requestJson(server.baseUrl, `/analysis/history/${analysisId}`, {
    method: "DELETE",
    token: ownerToken
  });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.json.success, true);
  assert.deepEqual(deleted.json.data, { id: analysisId });

  const afterDelete = await requestJson(server.baseUrl, `/analysis/history/${analysisId}`, { token: ownerToken });
  assert.equal(afterDelete.status, 404);
  assert.equal(afterDelete.json.error.code, "ANALYSIS_NOT_FOUND");

  const otherAfterDelete = await requestJson(server.baseUrl, `/analysis/history/${analysisId}`, {
    token: otherToken
  });
  assert.equal(otherAfterDelete.status, 404);

  const ownerHistory = await requestJson(server.baseUrl, "/analysis/history", { token: ownerToken });
  assert.deepEqual(ownerHistory.json.data, { items: [], count: 0 });
});

test("roadmap generation persists for a saved analysis when addressed by analysisId", async () => {
  const { json: auth } = await register();
  const token = auth.data.token;
  const analysisRun = await createSavedJobAnalysis(token);
  const analysisId = analysisRun.json.data.savedAnalysisId;

  await respondWithRoadmap(["HTML", "CSS", "TypeScript", "Git", "Next.js", "Jest"]);
  const roadmapRun = await postRoadmap(server.baseUrl, { analysisId }, { headers: { Authorization: `Bearer ${token}` } });

  assert.equal(roadmapRun.status, 200);
  assert.equal(roadmapRun.json.success, true);
  assert.equal(roadmapRun.json.data.mode, "job");
  assert.equal(roadmapRun.json.data.analysisId, analysisId);
  assert.equal(roadmapRun.json.data.targetRole, "Frontend Developer");
  assert.equal(roadmapRun.json.data.reason, null);
  assert.equal(roadmapRun.json.data.roadmap.length, 6);
  assert.equal(stub.requestCount, 1);

  const detail = await requestJson(server.baseUrl, `/analysis/history/${analysisId}`, { token });
  assert.equal(detail.status, 200);
  const storedRoadmap = detail.json.data.roadmap;
  assert.deepEqual(storedRoadmap.items, roadmapRun.json.data.roadmap);
  assert.equal(storedRoadmap.reason, null);
  assert.equal(storedRoadmap.targetRole, "Frontend Developer");
  assert.deepEqual(storedRoadmap.meta, roadmapRun.json.data.meta);
  assert.equal(storedRoadmap.generatedAt, roadmapRun.json.data.meta.generatedAt);
  assert.equal(storedRoadmap.stepCount, 6);
  assert.deepEqual(storedRoadmap.completedSteps, []);
  assert.equal(storedRoadmap.completedStepCount, 0);
  assert.equal(storedRoadmap.progressPercent, 0);
  assert.equal(storedRoadmap.progressUpdatedAt, null);
  assert.ok(Date.parse(detail.json.data.updatedAt) >= Date.parse(detail.json.data.createdAt));

  const history = await requestJson(server.baseUrl, "/analysis/history", { token });
  const summary = history.json.data.items[0];
  assert.equal(summary.hasRoadmap, true);
  assert.equal(summary.roadmapStepCount, 6);
  assert.equal(summary.roadmapCompletedCount, 0);
  assert.equal(summary.roadmapProgressPercent, 0);
  assert.equal(summary.roadmapReason, null);

  // Passing the stored mode explicitly still works.
  const secondRun = await postRoadmap(
    server.baseUrl,
    { analysisId, mode: "job" },
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.equal(secondRun.status, 200);
  assert.equal(secondRun.json.data.analysisId, analysisId);
});

test("roadmap generation by analysisId persists empty no-gap roadmaps without calling the AI", async () => {
  await respondWithAnalysis(createStrongResumeAIResponse());
  const { json: auth } = await register();
  const token = auth.data.token;

  const analysisRun = await postAnalysis(server.baseUrl, { file: pdfBuffer, mode: "resume", token });
  assert.equal(analysisRun.status, 200);
  const analysisId = analysisRun.json.data.savedAnalysisId;
  assert.equal(stub.requestCount, 1);

  const roadmapRun = await postRoadmap(
    server.baseUrl,
    { analysisId },
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.equal(roadmapRun.status, 200);
  assert.equal(roadmapRun.json.data.analysisId, analysisId);
  assert.deepEqual(roadmapRun.json.data.roadmap, []);
  assert.equal(roadmapRun.json.data.reason, "no_gaps");
  assert.equal(roadmapRun.json.data.meta.provider, null);
  assert.equal(stub.requestCount, 1, "No-gap roadmap generation must not call the AI provider");

  const detail = await requestJson(server.baseUrl, `/analysis/history/${analysisId}`, { token });
  const storedRoadmap = detail.json.data.roadmap;
  assert.deepEqual(storedRoadmap.items, []);
  assert.equal(storedRoadmap.reason, "no_gaps");
  assert.equal(storedRoadmap.stepCount, 0);
  assert.ok(storedRoadmap.generatedAt);

  const history = await requestJson(server.baseUrl, "/analysis/history", { token });
  const summary = history.json.data.items[0];
  assert.equal(summary.hasRoadmap, true);
  assert.equal(summary.roadmapStepCount, 0);
  assert.equal(summary.roadmapCompletedCount, 0);
  assert.equal(summary.roadmapProgressPercent, 0);
  assert.equal(summary.roadmapReason, "no_gaps");
});

test("roadmap requests with analysisId enforce auth, id validation, existence, and mode consistency", async () => {
  const { json: auth } = await register();
  const token = auth.data.token;
  const analysisRun = await createSavedJobAnalysis(token);
  const analysisId = analysisRun.json.data.savedAnalysisId;
  stub.reset();

  const guest = await postRoadmap(server.baseUrl, { analysisId });
  assert.equal(guest.status, 401);
  assert.equal(guest.json.error.code, "AUTH_REQUIRED");

  const malformed = await postRoadmap(
    server.baseUrl,
    { analysisId: "not-an-id" },
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.equal(malformed.status, 400);
  assert.equal(malformed.json.error.code, "INVALID_ANALYSIS_ID");

  const emptyId = await postRoadmap(
    server.baseUrl,
    { analysisId: "   " },
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.equal(emptyId.status, 400);
  assert.equal(emptyId.json.error.code, "INVALID_ANALYSIS_ID");

  const missing = await postRoadmap(
    server.baseUrl,
    { analysisId: "abcdefabcdefabcdefabcdef" },
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.equal(missing.status, 404);
  assert.equal(missing.json.error.code, "ANALYSIS_NOT_FOUND");

  const mismatch = await postRoadmap(
    server.baseUrl,
    { analysisId, mode: "resume" },
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.equal(mismatch.status, 400);
  assert.equal(mismatch.json.error.code, "INVALID_ROADMAP_REQUEST");
  assert.match(mismatch.json.message, /does not match/i);

  assert.equal(stub.requestCount, 0, "Rejected requests must not call the AI provider");

  const stillUnsaved = await requestJson(server.baseUrl, `/analysis/history/${analysisId}`, { token });
  assert.equal(stillUnsaved.json.data.roadmap, null);
});

test("invalid or expired bearer tokens are rejected on analysis and roadmap before any AI call", async () => {
  const garbageToken = "not-a-valid-token";
  const expiredToken = expiredTokenFor("abcdefabcdefabcdefabcdef");

  const invalidAnalysis = await postAnalysis(server.baseUrl, {
    file: pdfBuffer,
    mode: "resume",
    token: garbageToken
  });
  assert.equal(invalidAnalysis.status, 401);
  assert.equal(invalidAnalysis.json.error.code, "INVALID_TOKEN");

  const expiredAnalysis = await postAnalysis(server.baseUrl, {
    file: pdfBuffer,
    mode: "resume",
    token: expiredToken
  });
  assert.equal(expiredAnalysis.status, 401);
  assert.equal(expiredAnalysis.json.error.code, "TOKEN_EXPIRED");

  const expiredRoadmap = await postRoadmap(server.baseUrl, validRoadmapBody, {
    headers: { Authorization: `Bearer ${expiredToken}` }
  });
  assert.equal(expiredRoadmap.status, 401);
  assert.equal(expiredRoadmap.json.error.code, "TOKEN_EXPIRED");

  assert.equal(stub.requestCount, 0, "Authentication failures must not reach the AI provider");
});

test("signed-in roadmap generation without an analysisId still works but is not attached to history", async () => {
  const { json: auth } = await register();
  const token = auth.data.token;
  const saved = await createSavedJobAnalysis(token);
  const analysisId = saved.json.data.savedAnalysisId;
  const { savedAnalysisId: _savedId, savedAt: _savedAt, ...analysis } = saved.json.data;

  await respondWithRoadmap(["HTML", "CSS", "TypeScript", "Git", "Next.js", "Jest"]);
  const roadmapRun = await postRoadmap(
    server.baseUrl,
    { mode: "job", analysis },
    { headers: { Authorization: `Bearer ${token}` } }
  );
  assert.equal(roadmapRun.status, 200);
  assert.equal(roadmapRun.json.data.analysisId, undefined);
  assert.equal(roadmapRun.json.data.roadmap.length, 6);

  // The saved record was not modified because no analysisId was supplied.
  const detail = await requestJson(server.baseUrl, `/analysis/history/${analysisId}`, { token });
  assert.equal(detail.json.data.roadmap, null);
});

// ---------------------------------------------------------------------------
// Roadmap progress tracking
// ---------------------------------------------------------------------------

test("roadmap progress persists per step, updates history summaries, and resets on regeneration", async () => {
  const { json: auth } = await register();
  const token = auth.data.token;
  const analysisRun = await createSavedJobAnalysis(token);
  const analysisId = analysisRun.json.data.savedAnalysisId;

  await respondWithRoadmap(["HTML", "CSS", "TypeScript", "Git", "Next.js", "Jest"]);
  const roadmapRun = await postRoadmap(server.baseUrl, { analysisId }, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(roadmapRun.status, 200);
  const originalItems = roadmapRun.json.data.roadmap;

  const first = await requestJson(server.baseUrl, `/analysis/history/${analysisId}/roadmap/progress`, {
    method: "PATCH",
    token,
    body: { order: 1, completed: true }
  });
  assert.equal(first.status, 200);
  assert.equal(first.json.success, true);
  assert.equal(first.json.message, "Roadmap progress updated.");
  assert.equal(first.json.data.analysisId, analysisId);
  assert.deepEqual(first.json.data.roadmap.completedSteps, [1]);
  assert.equal(first.json.data.roadmap.completedStepCount, 1);
  assert.equal(first.json.data.roadmap.progressPercent, 17);
  assert.ok(!Number.isNaN(Date.parse(first.json.data.roadmap.progressUpdatedAt)));
  assert.deepEqual(first.json.data.roadmap.items, originalItems, "AI roadmap items must stay immutable");

  const second = await requestJson(server.baseUrl, `/analysis/history/${analysisId}/roadmap/progress`, {
    method: "PATCH",
    token,
    body: { order: 3, completed: true }
  });
  assert.equal(second.status, 200);
  assert.deepEqual(second.json.data.roadmap.completedSteps, [1, 3]);
  assert.equal(second.json.data.roadmap.completedStepCount, 2);
  assert.equal(second.json.data.roadmap.progressPercent, 33);

  // Marking an already-complete step complete is idempotent.
  const repeat = await requestJson(server.baseUrl, `/analysis/history/${analysisId}/roadmap/progress`, {
    method: "PATCH",
    token,
    body: { order: 3, completed: true }
  });
  assert.deepEqual(repeat.json.data.roadmap.completedSteps, [1, 3]);

  const uncomplete = await requestJson(server.baseUrl, `/analysis/history/${analysisId}/roadmap/progress`, {
    method: "PATCH",
    token,
    body: { order: 1, completed: false }
  });
  assert.equal(uncomplete.status, 200);
  assert.deepEqual(uncomplete.json.data.roadmap.completedSteps, [3]);
  assert.equal(uncomplete.json.data.roadmap.completedStepCount, 1);
  assert.equal(uncomplete.json.data.roadmap.progressPercent, 17);

  const history = await requestJson(server.baseUrl, "/analysis/history", { token });
  const summary = history.json.data.items[0];
  assert.equal(summary.roadmapStepCount, 6);
  assert.equal(summary.roadmapCompletedCount, 1);
  assert.equal(summary.roadmapProgressPercent, 17);

  const detail = await requestJson(server.baseUrl, `/analysis/history/${analysisId}`, { token });
  assert.deepEqual(detail.json.data.roadmap.completedSteps, [3]);
  assert.equal(detail.json.data.roadmap.completedStepCount, 1);
  assert.equal(detail.json.data.roadmap.progressPercent, 17);
  assert.deepEqual(detail.json.data.roadmap.items, originalItems);

  // Regenerating replaces the roadmap and resets progress.
  await respondWithRoadmap(["HTML", "CSS"]);
  const regenerated = await postRoadmap(server.baseUrl, { analysisId }, { headers: { Authorization: `Bearer ${token}` } });
  assert.equal(regenerated.status, 200);
  assert.equal(regenerated.json.data.roadmap.length, 2);

  const afterRegenerate = await requestJson(server.baseUrl, `/analysis/history/${analysisId}`, { token });
  assert.equal(afterRegenerate.json.data.roadmap.stepCount, 2);
  assert.deepEqual(afterRegenerate.json.data.roadmap.completedSteps, []);
  assert.equal(afterRegenerate.json.data.roadmap.completedStepCount, 0);
  assert.equal(afterRegenerate.json.data.roadmap.progressPercent, 0);
  assert.equal(afterRegenerate.json.data.roadmap.progressUpdatedAt, null);
  assert.deepEqual(
    afterRegenerate.json.data.roadmap.items.map((item) => item.skill),
    ["HTML", "CSS"]
  );

  const historyAfterRegenerate = await requestJson(server.baseUrl, "/analysis/history", { token });
  const resetSummary = historyAfterRegenerate.json.data.items[0];
  assert.equal(resetSummary.roadmapStepCount, 2);
  assert.equal(resetSummary.roadmapCompletedCount, 0);
  assert.equal(resetSummary.roadmapProgressPercent, 0);
});

test("roadmap progress endpoint validates auth, body, roadmap existence, step order, and ownership", async () => {
  const owner = await register();
  const ownerToken = owner.json.data.token;
  const other = await registerSecond();
  const otherToken = other.json.data.token;

  const analysisRun = await createSavedJobAnalysis(ownerToken);
  const analysisId = analysisRun.json.data.savedAnalysisId;
  const progressPath = `/analysis/history/${analysisId}/roadmap/progress`;

  const unauthenticated = await requestJson(server.baseUrl, progressPath, {
    method: "PATCH",
    body: { order: 1, completed: true }
  });
  assert.equal(unauthenticated.status, 401);
  assert.equal(unauthenticated.json.error.code, "AUTH_REQUIRED");

  for (const body of [{}, { order: 0, completed: true }, { order: 1.5, completed: true }, { order: 1, completed: "yes" }, []]) {
    const invalid = await requestJson(server.baseUrl, progressPath, { method: "PATCH", token: ownerToken, body });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.json.error.code, "INVALID_PROGRESS_REQUEST");
    assert.equal(invalid.json.error.retryable, false);
  }

  const notGenerated = await requestJson(server.baseUrl, progressPath, {
    method: "PATCH",
    token: ownerToken,
    body: { order: 1, completed: true }
  });
  assert.equal(notGenerated.status, 409);
  assert.equal(notGenerated.json.error.code, "ROADMAP_NOT_GENERATED");

  await respondWithRoadmap(["HTML", "CSS", "TypeScript", "Git", "Next.js", "Jest"]);
  const roadmapRun = await postRoadmap(server.baseUrl, { analysisId }, { headers: { Authorization: `Bearer ${ownerToken}` } });
  assert.equal(roadmapRun.status, 200);

  const missingStep = await requestJson(server.baseUrl, progressPath, {
    method: "PATCH",
    token: ownerToken,
    body: { order: 99, completed: true }
  });
  assert.equal(missingStep.status, 400);
  assert.equal(missingStep.json.error.code, "INVALID_PROGRESS_REQUEST");

  const forbidden = await requestJson(server.baseUrl, progressPath, {
    method: "PATCH",
    token: otherToken,
    body: { order: 1, completed: true }
  });
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.json.error.code, "FORBIDDEN");

  const malformedId = await requestJson(server.baseUrl, "/analysis/history/not-an-id/roadmap/progress", {
    method: "PATCH",
    token: ownerToken,
    body: { order: 1, completed: true }
  });
  assert.equal(malformedId.status, 400);
  assert.equal(malformedId.json.error.code, "INVALID_ANALYSIS_ID");

  const missingRecord = await requestJson(
    server.baseUrl,
    "/analysis/history/abcdefabcdefabcdefabcdef/roadmap/progress",
    { method: "PATCH", token: ownerToken, body: { order: 1, completed: true } }
  );
  assert.equal(missingRecord.status, 404);
  assert.equal(missingRecord.json.error.code, "ANALYSIS_NOT_FOUND");

  const detail = await requestJson(server.baseUrl, `/analysis/history/${analysisId}`, { token: ownerToken });
  assert.deepEqual(detail.json.data.roadmap.completedSteps, []);
});

// ---------------------------------------------------------------------------
// Profile, password, and account deletion
// ---------------------------------------------------------------------------

test("PATCH /auth/me updates the display name and validates input", async () => {
  const { json: auth } = await register();
  const token = auth.data.token;
  const originalCreatedAt = auth.data.user.createdAt;

  const updated = await requestJson(server.baseUrl, "/auth/me", {
    method: "PATCH",
    token,
    body: { name: "  Ada Byron  " }
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.json.success, true);
  assert.equal(updated.json.message, "Profile updated.");
  assert.deepEqual(Object.keys(updated.json.data.user).sort(), ["createdAt", "email", "id", "name"]);
  assert.equal(updated.json.data.user.name, "Ada Byron");
  assert.equal(updated.json.data.user.email, "ada@example.com");
  assert.equal(updated.json.data.user.createdAt, originalCreatedAt);

  const me = await requestJson(server.baseUrl, "/auth/me", { token });
  assert.equal(me.json.data.user.name, "Ada Byron");

  for (const body of [{}, { name: "A" }, { name: "x".repeat(81) }, { name: 42 }, []]) {
    const invalid = await requestJson(server.baseUrl, "/auth/me", { method: "PATCH", token, body });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.json.error.code, "INVALID_PROFILE_UPDATE");
    assert.equal(invalid.json.error.retryable, false);
  }

  const unauthenticated = await requestJson(server.baseUrl, "/auth/me", {
    method: "PATCH",
    body: { name: "No Session" }
  });
  assert.equal(unauthenticated.status, 401);
  assert.equal(unauthenticated.json.error.code, "AUTH_REQUIRED");

  const stillUpdated = await requestJson(server.baseUrl, "/auth/me", { token });
  assert.equal(stillUpdated.json.data.user.name, "Ada Byron");
});

test("POST /auth/change-password verifies the current password and updates login credentials", async () => {
  const { json: auth } = await register();
  const token = auth.data.token;

  for (const body of [{}, { currentPassword: "analytical-engine-1843", newPassword: "short" }, []]) {
    const invalid = await requestJson(server.baseUrl, "/auth/change-password", { method: "POST", token, body });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.json.error.code, "INVALID_PASSWORD_CHANGE");
    assert.equal(invalid.json.error.retryable, false);
  }

  const wrongCurrent = await requestJson(server.baseUrl, "/auth/change-password", {
    method: "POST",
    token,
    body: { currentPassword: "wrong-password", newPassword: "new-engine-1844" }
  });
  assert.equal(wrongCurrent.status, 400);
  assert.equal(wrongCurrent.json.error.code, "INVALID_CURRENT_PASSWORD");
  assert.equal(wrongCurrent.json.error.retryable, false);

  const changed = await requestJson(server.baseUrl, "/auth/change-password", {
    method: "POST",
    token,
    body: { currentPassword: "analytical-engine-1843", newPassword: "new-engine-1844" }
  });
  assert.equal(changed.status, 200);
  assert.equal(changed.json.success, true);
  assert.equal(changed.json.message, "Password changed.");
  assert.equal(changed.json.data.user.email, "ada@example.com");
  assert.equal("passwordHash" in changed.json.data.user, false);

  const oldLogin = await requestJson(server.baseUrl, "/auth/login", {
    method: "POST",
    body: { email: "ada@example.com", password: "analytical-engine-1843" }
  });
  assert.equal(oldLogin.status, 401);
  assert.equal(oldLogin.json.error.code, "INVALID_CREDENTIALS");

  const newLogin = await requestJson(server.baseUrl, "/auth/login", {
    method: "POST",
    body: { email: "ada@example.com", password: "new-engine-1844" }
  });
  assert.equal(newLogin.status, 200);
  assert.equal(newLogin.json.data.user.email, "ada@example.com");

  // Tokens are stateless, so the existing session remains valid until it expires.
  const me = await requestJson(server.baseUrl, "/auth/me", { token });
  assert.equal(me.status, 200);

  const unauthenticated = await requestJson(server.baseUrl, "/auth/change-password", {
    method: "POST",
    body: { currentPassword: "new-engine-1844", newPassword: "another-engine-1845" }
  });
  assert.equal(unauthenticated.status, 401);
  assert.equal(unauthenticated.json.error.code, "AUTH_REQUIRED");
});

test("DELETE /auth/me verifies the password, cascades saved analyses, and invalidates the session", async () => {
  const owner = await register();
  const ownerToken = owner.json.data.token;
  const ownerId = owner.json.data.user.id;
  const other = await registerSecond();
  const otherToken = other.json.data.token;

  const ownerAnalysis = await createSavedJobAnalysis(ownerToken);
  const ownerAnalysisId = ownerAnalysis.json.data.savedAnalysisId;
  const otherAnalysis = await createSavedJobAnalysis(otherToken);
  const otherAnalysisId = otherAnalysis.json.data.savedAnalysisId;

  const unauthenticated = await requestJson(server.baseUrl, "/auth/me", {
    method: "DELETE",
    body: { password: "analytical-engine-1843" }
  });
  assert.equal(unauthenticated.status, 401);
  assert.equal(unauthenticated.json.error.code, "AUTH_REQUIRED");

  for (const body of [{}, { password: "" }, []]) {
    const invalid = await requestJson(server.baseUrl, "/auth/me", { method: "DELETE", token: ownerToken, body });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.json.error.code, "INVALID_ACCOUNT_DELETION");
    assert.equal(invalid.json.error.retryable, false);
  }

  const wrongPassword = await requestJson(server.baseUrl, "/auth/me", {
    method: "DELETE",
    token: ownerToken,
    body: { password: "wrong-password" }
  });
  assert.equal(wrongPassword.status, 400);
  assert.equal(wrongPassword.json.error.code, "INVALID_CURRENT_PASSWORD");

  // Failed deletion attempts leave the account and its data intact.
  assert.ok(await userRepository.findById(ownerId));
  const stillThere = await requestJson(server.baseUrl, `/analysis/history/${ownerAnalysisId}`, { token: ownerToken });
  assert.equal(stillThere.status, 200);

  const deleted = await requestJson(server.baseUrl, "/auth/me", {
    method: "DELETE",
    token: ownerToken,
    body: { password: "analytical-engine-1843" }
  });
  assert.equal(deleted.status, 200);
  assert.equal(deleted.json.success, true);
  assert.equal(deleted.json.message, "Account deleted.");
  assert.deepEqual(deleted.json.data, { id: ownerId });

  assert.equal(await userRepository.findById(ownerId), null);

  const meAfterDelete = await requestJson(server.baseUrl, "/auth/me", { token: ownerToken });
  assert.equal(meAfterDelete.status, 401);
  assert.equal(meAfterDelete.json.error.code, "INVALID_TOKEN");

  const loginAfterDelete = await requestJson(server.baseUrl, "/auth/login", {
    method: "POST",
    body: { email: "ada@example.com", password: "analytical-engine-1843" }
  });
  assert.equal(loginAfterDelete.status, 401);
  assert.equal(loginAfterDelete.json.error.code, "INVALID_CREDENTIALS");

  const ownerHistoryAfterDelete = await requestJson(server.baseUrl, "/analysis/history", { token: ownerToken });
  assert.equal(ownerHistoryAfterDelete.status, 401);

  // The deleted user's analyses are gone, while another user's data is untouched.
  const ownerRecordAsOther = await requestJson(server.baseUrl, `/analysis/history/${ownerAnalysisId}`, {
    token: otherToken
  });
  assert.equal(ownerRecordAsOther.status, 404);
  assert.equal(ownerRecordAsOther.json.error.code, "ANALYSIS_NOT_FOUND");

  const otherHistory = await requestJson(server.baseUrl, "/analysis/history", { token: otherToken });
  assert.equal(otherHistory.status, 200);
  assert.equal(otherHistory.json.data.count, 1);
  assert.equal(otherHistory.json.data.items[0].id, otherAnalysisId);
});
