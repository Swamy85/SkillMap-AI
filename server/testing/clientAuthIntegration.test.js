import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  AnalysisRequestError,
  deleteAnalysisRequest,
  generateRoadmapRequest,
  getAnalysisRequest,
  listAnalysesRequest,
  processAnalysisRequest,
  updateRoadmapProgressRequest
} from "../../client/src/services/analysisApi.js";
import {
  changePasswordRequest,
  deleteAccountRequest,
  getCurrentUserRequest,
  loginRequest,
  logoutRequest,
  registerRequest,
  updateProfileRequest
} from "../../client/src/services/authApi.js";
import { resetMemoryStore } from "../src/repositories/memoryStore.js";
import {
  createPdfBuffer,
  createValidAIResponse,
  createValidRoadmapResponse,
  SAMPLE_JOB_DESCRIPTION,
  SAMPLE_RESUME_LINES
} from "./helpers/fixtures.js";
import { sendOllamaContent, startStubOllama } from "./helpers/stubOllama.js";
import { startTestServer } from "./helpers/testServer.js";

const JWT_SECRET = "test-secret-for-skillmap-client-auth-tests-1234567890";
const pdfBuffer = createPdfBuffer(SAMPLE_RESUME_LINES);

let server;
let stub;

function resumeFile() {
  return new File([pdfBuffer], "jane-doe.pdf", { type: "application/pdf" });
}

async function setupStub(handler) {
  if (stub) await stub.close();
  stub = await startStubOllama(handler);
  process.env.AI_PROVIDER = "ollama";
  process.env.OLLAMA_BASE_URL = stub.baseUrl;
  process.env.OLLAMA_MODEL = "stub-model";
  process.env.AI_TIMEOUT_MS = "5000";
  delete process.env.OLLAMA_API_KEY;
  delete process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_MODEL;
  return stub;
}

const CREDENTIALS = {
  name: "Ada Lovelace",
  email: "ada@example.com",
  password: "analytical-engine-1843"
};

async function register(overrides = {}) {
  const { baseUrl = server.baseUrl, ...rest } = overrides;
  return registerRequest({ ...CREDENTIALS, ...rest, baseUrl });
}

before(async () => {
  server = await startTestServer();
});

beforeEach(async () => {
  resetMemoryStore();
  process.env.JWT_SECRET = JWT_SECRET;
  process.env.JWT_EXPIRES_IN = "1h";
  await setupStub(({ res }) => sendOllamaContent(res, JSON.stringify(createValidAIResponse())));
});

after(async () => {
  if (stub) await stub.close();
  if (server) await server.close();
});

test("client auth services register, restore the session, log in, and log out", async () => {
  const registered = await register();
  assert.equal(typeof registered.token, "string");
  assert.equal(registered.expiresIn, 3600);
  assert.equal(registered.user.email, "ada@example.com");
  assert.equal(registered.user.name, "Ada Lovelace");
  assert.equal("passwordHash" in registered.user, false);

  const currentUser = await getCurrentUserRequest({ token: registered.token, baseUrl: server.baseUrl });
  assert.deepEqual(currentUser, registered.user);

  const loggedIn = await loginRequest({
    email: "  ADA@Example.com ",
    password: CREDENTIALS.password,
    baseUrl: server.baseUrl
  });
  assert.equal(loggedIn.user.id, registered.user.id);
  assert.equal(typeof loggedIn.token, "string");

  await logoutRequest({ token: loggedIn.token, baseUrl: server.baseUrl });
  await logoutRequest({ token: null, baseUrl: server.baseUrl });
});

test("client auth services surface typed validation and credential errors", async () => {
  await register();

  await assert.rejects(register(), (error) => {
    assert.ok(error instanceof AnalysisRequestError);
    assert.equal(error.code, "EMAIL_ALREADY_REGISTERED");
    assert.equal(error.status, 409);
    assert.equal(error.retryable, false);
    return true;
  });

  await assert.rejects(
    loginRequest({ email: CREDENTIALS.email, password: "wrong-password", baseUrl: server.baseUrl }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "INVALID_CREDENTIALS");
      assert.equal(error.status, 401);
      assert.equal(error.retryable, false);
      assert.match(error.message, /incorrect email or password/i);
      return true;
    }
  );

  await assert.rejects(
    registerRequest({ name: "A", email: "bad", password: "short", baseUrl: server.baseUrl }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "INVALID_REGISTRATION");
      assert.equal(error.status, 400);
      assert.equal(error.retryable, false);
      return true;
    }
  );
});

test("client analysis, history, and roadmap services persist and reload a signed-in analysis", async () => {
  const { token } = await register();

  const analysis = await processAnalysisRequest({
    resumeFile: resumeFile(),
    mode: "job",
    jobDescription: SAMPLE_JOB_DESCRIPTION,
    token,
    baseUrl: server.baseUrl
  });
  assert.equal(analysis.mode, "job");
  assert.match(analysis.savedAnalysisId, /^[a-f0-9]{24}$/);
  assert.ok(!Number.isNaN(Date.parse(analysis.savedAt)));
  const analysisId = analysis.savedAnalysisId;

  const history = await listAnalysesRequest({ token, baseUrl: server.baseUrl });
  assert.equal(history.count, 1);
  assert.equal(history.items[0].id, analysisId);
  assert.equal(history.items[0].mode, "job");
  assert.equal(history.items[0].hasRoadmap, false);

  const detail = await getAnalysisRequest({ analysisId, token, baseUrl: server.baseUrl });
  assert.equal(detail.id, analysisId);
  assert.equal(detail.analysis.job.title, "Frontend Developer");
  assert.equal(detail.analysis.resume.fileName, "jane-doe.pdf");
  assert.equal(detail.roadmap, null);

  await setupStub(({ res }) =>
    sendOllamaContent(res, JSON.stringify(createValidRoadmapResponse(["HTML", "CSS", "TypeScript", "Git", "Next.js", "Jest"])))
  );

  // When analysisId is supplied, the service sends only the id and mode; the
  // server loads the saved analysis itself.
  const roadmap = await generateRoadmapRequest({
    mode: "job",
    analysis: null,
    analysisId,
    token,
    baseUrl: server.baseUrl
  });
  assert.equal(roadmap.analysisId, analysisId);
  assert.equal(roadmap.roadmap.length, 6);
  assert.equal(stub.requestCount, 1);

  const updatedDetail = await getAnalysisRequest({ analysisId, token, baseUrl: server.baseUrl });
  assert.equal(updatedDetail.roadmap.items.length, 6);
  assert.deepEqual(updatedDetail.roadmap.items, roadmap.roadmap);
  assert.deepEqual(updatedDetail.roadmap.completedSteps, []);

  const progress = await updateRoadmapProgressRequest({
    analysisId,
    order: 1,
    completed: true,
    token,
    baseUrl: server.baseUrl
  });
  assert.equal(progress.analysisId, analysisId);
  assert.deepEqual(progress.roadmap.completedSteps, [1]);
  assert.equal(progress.roadmap.completedStepCount, 1);
  assert.equal(progress.roadmap.progressPercent, 17);
  assert.deepEqual(progress.roadmap.items, roadmap.roadmap);

  const historyWithProgress = await listAnalysesRequest({ token, baseUrl: server.baseUrl });
  assert.equal(historyWithProgress.items[0].roadmapCompletedCount, 1);
  assert.equal(historyWithProgress.items[0].roadmapProgressPercent, 17);

  const detailWithProgress = await getAnalysisRequest({ analysisId, token, baseUrl: server.baseUrl });
  assert.deepEqual(detailWithProgress.roadmap.completedSteps, [1]);

  await assert.rejects(
    updateRoadmapProgressRequest({ analysisId, order: 99, completed: true, token, baseUrl: server.baseUrl }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "INVALID_PROGRESS_REQUEST");
      assert.equal(error.status, 400);
      assert.equal(error.retryable, false);
      return true;
    }
  );

  await assert.rejects(
    updateRoadmapProgressRequest({ analysisId, order: 1, completed: true, baseUrl: server.baseUrl }),
    (error) => {
      assert.equal(error.code, "AUTH_REQUIRED");
      assert.equal(error.status, 401);
      return true;
    }
  );

  await assert.rejects(
    generateRoadmapRequest({ mode: "resume", analysisId, token, baseUrl: server.baseUrl }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "INVALID_ROADMAP_REQUEST");
      assert.equal(error.status, 400);
      assert.equal(error.retryable, false);
      return true;
    }
  );

  const deleted = await deleteAnalysisRequest({ analysisId, token, baseUrl: server.baseUrl });
  assert.deepEqual(deleted, { id: analysisId });

  await assert.rejects(getAnalysisRequest({ analysisId, token, baseUrl: server.baseUrl }), (error) => {
    assert.ok(error instanceof AnalysisRequestError);
    assert.equal(error.code, "ANALYSIS_NOT_FOUND");
    assert.equal(error.status, 404);
    assert.equal(error.retryable, false);
    assert.match(error.message, /not found/i);
    return true;
  });

  const emptyHistory = await listAnalysesRequest({ token, baseUrl: server.baseUrl });
  assert.deepEqual(emptyHistory, { items: [], count: 0 });
});

test("client history services map auth, ownership, validation, and network failures", async () => {
  const owner = await register();
  const other = await register({ email: "grace@example.com", name: "Grace Hopper" });
  const analysis = await processAnalysisRequest({
    resumeFile: resumeFile(),
    mode: "resume",
    token: owner.token,
    baseUrl: server.baseUrl
  });

  await assert.rejects(listAnalysesRequest({ baseUrl: server.baseUrl }), (error) => {
    assert.ok(error instanceof AnalysisRequestError);
    assert.equal(error.code, "AUTH_REQUIRED");
    assert.equal(error.status, 401);
    return true;
  });

  await assert.rejects(getCurrentUserRequest({ baseUrl: server.baseUrl }), (error) => {
    assert.equal(error.code, "AUTH_REQUIRED");
    return true;
  });

  await assert.rejects(listAnalysesRequest({ token: "bad-token", baseUrl: server.baseUrl }), (error) => {
    assert.equal(error.code, "INVALID_TOKEN");
    assert.equal(error.status, 401);
    return true;
  });

  await assert.rejects(
    getAnalysisRequest({ analysisId: analysis.savedAnalysisId, token: other.token, baseUrl: server.baseUrl }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "FORBIDDEN");
      assert.equal(error.status, 403);
      assert.equal(error.retryable, false);
      return true;
    }
  );

  await assert.rejects(
    getAnalysisRequest({ analysisId: "", token: owner.token, baseUrl: server.baseUrl }),
    (error) => {
      assert.equal(error.code, "INVALID_ANALYSIS_ID");
      assert.equal(error.retryable, false);
      return true;
    }
  );

  await assert.rejects(
    generateRoadmapRequest({
      mode: "job",
      analysis: null,
      analysisId: 12345,
      token: owner.token,
      baseUrl: server.baseUrl
    }),
    (error) => {
      assert.equal(error.code, "INVALID_ANALYSIS_ID");
      assert.equal(error.retryable, false);
      return true;
    }
  );

  await assert.rejects(
    listAnalysesRequest({ token: owner.token, baseUrl: "http://127.0.0.1:1/api/v1" }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "NETWORK_ERROR");
      assert.equal(error.retryable, true);
      return true;
    }
  );

  await assert.rejects(
    listAnalysesRequest({
      token: owner.token,
      baseUrl: server.baseUrl,
      fetchImpl: async () => {
        throw Object.assign(new Error("unreachable"), { code: "ECONNREFUSED" });
      }
    }),
    (error) => {
      assert.equal(error.code, "NETWORK_ERROR");
      assert.equal(error.retryable, true);
      return true;
    }
  );

  const abortError = new Error("aborted");
  abortError.name = "AbortError";

  await assert.rejects(
    listAnalysesRequest({
      token: owner.token,
      baseUrl: server.baseUrl,
      fetchImpl: async () => {
        throw abortError;
      }
    }),
    (error) => error === abortError
  );

  await assert.rejects(
    deleteAnalysisRequest({
      analysisId: analysis.savedAnalysisId,
      token: owner.token,
      baseUrl: server.baseUrl,
      fetchImpl: async () => {
        throw abortError;
      }
    }),
    (error) => error === abortError
  );
});

test("client roadmap service keeps guest flow working and validates required inputs before analysisId use", async () => {
  const analysis = await processAnalysisRequest({
    resumeFile: resumeFile(),
    mode: "job",
    jobDescription: SAMPLE_JOB_DESCRIPTION,
    baseUrl: server.baseUrl
  });
  assert.equal(analysis.savedAnalysisId, undefined);

  await setupStub(({ res }) =>
    sendOllamaContent(res, JSON.stringify(createValidRoadmapResponse(["HTML", "CSS", "Next.js"])))
  );

  const roadmap = await generateRoadmapRequest({ mode: "job", analysis, baseUrl: server.baseUrl });
  assert.equal(roadmap.roadmap.length, 3);
  assert.equal(roadmap.analysisId, undefined);

  let called = false;
  await assert.rejects(
    generateRoadmapRequest({
      mode: "job",
      analysis: null,
      analysisId: "   ",
      baseUrl: server.baseUrl,
      fetchImpl: async () => {
        called = true;
        return new Response("{}");
      }
    }),
    (error) => {
      assert.equal(error.code, "ANALYSIS_REQUIRED");
      assert.equal(error.retryable, false);
      return true;
    }
  );
  assert.equal(called, false);
});

test("client auth services reject unexpected success payloads and preserve aborts", async () => {
  await assert.rejects(
    loginRequest({
      email: "ada@example.com",
      password: "analytical-engine-1843",
      baseUrl: server.baseUrl,
      fetchImpl: async () =>
        new Response(JSON.stringify({ success: true, data: { token: "abc" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        })
    }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "INVALID_RESPONSE");
      assert.equal(error.retryable, true);
      return true;
    }
  );

  await assert.rejects(
    register({
      baseUrl: "http://127.0.0.1:1/api/v1"
    }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "NETWORK_ERROR");
      assert.equal(error.retryable, true);
      return true;
    }
  );

  const abortError = new Error("aborted");
  abortError.name = "AbortError";

  await assert.rejects(
    getCurrentUserRequest({
      token: "some-token",
      baseUrl: server.baseUrl,
      fetchImpl: async () => {
        throw abortError;
      }
    }),
    (error) => error === abortError
  );
});

test("client profile, password, and account deletion services work end to end", async () => {
  const registered = await register();
  const token = registered.token;

  const updated = await updateProfileRequest({ token, name: "Ada Byron", baseUrl: server.baseUrl });
  assert.equal(updated.name, "Ada Byron");
  assert.equal(updated.email, "ada@example.com");
  assert.equal(updated.createdAt, registered.user.createdAt);

  const currentUser = await getCurrentUserRequest({ token, baseUrl: server.baseUrl });
  assert.equal(currentUser.name, "Ada Byron");

  await assert.rejects(
    updateProfileRequest({ token, name: "A", baseUrl: server.baseUrl }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "INVALID_PROFILE_UPDATE");
      assert.equal(error.status, 400);
      assert.equal(error.retryable, false);
      return true;
    }
  );

  await assert.rejects(
    changePasswordRequest({
      token,
      currentPassword: "wrong-password",
      newPassword: "new-engine-1844",
      baseUrl: server.baseUrl
    }),
    (error) => {
      assert.equal(error.code, "INVALID_CURRENT_PASSWORD");
      assert.equal(error.status, 400);
      assert.equal(error.retryable, false);
      return true;
    }
  );

  await assert.rejects(
    changePasswordRequest({
      token,
      currentPassword: CREDENTIALS.password,
      newPassword: "short",
      baseUrl: server.baseUrl
    }),
    (error) => {
      assert.equal(error.code, "INVALID_PASSWORD_CHANGE");
      assert.equal(error.status, 400);
      return true;
    }
  );

  const passwordChanged = await changePasswordRequest({
    token,
    currentPassword: CREDENTIALS.password,
    newPassword: "new-engine-1844",
    baseUrl: server.baseUrl
  });
  assert.equal(passwordChanged.email, "ada@example.com");

  const loggedIn = await loginRequest({
    email: CREDENTIALS.email,
    password: "new-engine-1844",
    baseUrl: server.baseUrl
  });
  assert.equal(loggedIn.user.id, registered.user.id);

  await assert.rejects(
    deleteAccountRequest({ token, password: "wrong-password", baseUrl: server.baseUrl }),
    (error) => {
      assert.equal(error.code, "INVALID_CURRENT_PASSWORD");
      assert.equal(error.status, 400);
      return true;
    }
  );

  await assert.rejects(
    deleteAccountRequest({ token, password: "", baseUrl: server.baseUrl }),
    (error) => {
      assert.equal(error.code, "INVALID_ACCOUNT_DELETION");
      assert.equal(error.status, 400);
      return true;
    }
  );

  const deleted = await deleteAccountRequest({ token, password: "new-engine-1844", baseUrl: server.baseUrl });
  assert.deepEqual(deleted, { id: registered.user.id });

  await assert.rejects(getCurrentUserRequest({ token, baseUrl: server.baseUrl }), (error) => {
    assert.equal(error.code, "INVALID_TOKEN");
    assert.equal(error.status, 401);
    return true;
  });

  await assert.rejects(
    updateProfileRequest({ name: "No Token", baseUrl: server.baseUrl }),
    (error) => {
      assert.equal(error.code, "AUTH_REQUIRED");
      return true;
    }
  );

  await assert.rejects(
    deleteAccountRequest({
      token: "some-token",
      password: "new-engine-1844",
      baseUrl: server.baseUrl,
      fetchImpl: async () =>
        new Response(JSON.stringify({ success: true, data: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        })
    }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "INVALID_RESPONSE");
      assert.equal(error.retryable, true);
      return true;
    }
  );
});
