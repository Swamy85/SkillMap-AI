import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  createCompactAIResponse,
  createDocxBuffer,
  createPdfBuffer,
  createValidAIResponse,
  readFixtureBuffer,
  SAMPLE_JOB_DESCRIPTION,
  SAMPLE_RESUME_LINES
} from "./helpers/fixtures.js";
import { sendOllamaContent, startStubOllama } from "./helpers/stubOllama.js";
import { parseNdjson, postAnalysis, startTestServer } from "./helpers/testServer.js";

let server;
let stub;

const pdfBuffer = createPdfBuffer(SAMPLE_RESUME_LINES);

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

function respondWithValidAI(payload = createValidAIResponse()) {
  return setupStub(({ res }) => sendOllamaContent(res, JSON.stringify(payload)));
}

function validPdfOptions(overrides = {}) {
  return {
    file: pdfBuffer,
    fileName: "jane-doe.pdf",
    fileType: "application/pdf",
    mode: "resume",
    ...overrides
  };
}

before(async () => {
  server = await startTestServer();
});

beforeEach(async () => {
  await setupStub(({ res }) => sendOllamaContent(res, JSON.stringify(createValidAIResponse())));
});

after(async () => {
  if (stub) await stub.close();
  if (server) await server.close();
});

test("POST /analysis/process requires a resume file", async () => {
  const result = await postAnalysis(server.baseUrl, { mode: "resume" });

  assert.equal(result.status, 400);
  assert.equal(result.json.success, false);
  assert.equal(result.json.error.code, "RESUME_REQUIRED");
  assert.equal(result.json.error.retryable, false);
  assert.equal(stub.requestCount, 0);
});

test("valid PDF in resume mode returns the formatted analysis envelope", async () => {
  const result = await postAnalysis(server.baseUrl, validPdfOptions());

  assert.equal(result.status, 200);
  assert.match(result.contentType, /application\/json/);
  assert.equal(result.json.success, true);
  assert.equal(result.json.message, "Resume analysis completed.");

  const { data } = result.json;
  assert.equal(data.mode, "resume");
  assert.equal(data.analysisStatus, "completed");
  assert.equal(data.resume.fileName, "jane-doe.pdf");
  assert.equal(data.resume.fileType, "pdf");
  assert.equal(data.job, null);
  assert.equal(data.meta.provider, "ollama");
  assert.equal(data.meta.model, "stub-model");
  assert.equal(data.meta.proficiencyEstimatesAreInferences, true);
  assert.ok(!Number.isNaN(Date.parse(data.meta.generatedAt)));

  assert.ok(data.resume.extractedSkills.length > 0);
  for (const skill of data.resume.extractedSkills) {
    assert.ok(skill.name);
    assert.ok(skill.evidence);
    assert.ok(skill.category);
    assert.equal(typeof skill.evidenceLocation, "string");
    assert.ok(skill.confidence >= 0 && skill.confidence <= 1);
    assert.equal(skill.estimatedProficiency.isInference, true);
    assert.ok(skill.estimatedProficiency.score >= 0 && skill.estimatedProficiency.score <= 100);
  }

  const javascript = data.resume.extractedSkills.find((skill) => skill.name === "JavaScript");
  assert.equal(javascript.category, "programming-language");
  assert.equal(javascript.estimatedProficiency.level, "intermediate");

  assert.deepEqual(Object.keys(data.resume.skillsByCategory).sort(), [
    "cloudTechnologies",
    "databases",
    "developmentTools",
    "frameworks",
    "programmingLanguages",
    "softSkills",
    "technicalSkills"
  ]);
  assert.equal(data.resume.education.length, 1);
  assert.equal(data.resume.experience.length, 1);
  assert.equal(data.resume.projects.length, 1);
  assert.deepEqual(data.resume.certifications, []);

  assert.equal(stub.requestCount, 1);
  const [request] = stub.requests;
  assert.equal(request.url, "/api/chat");
  assert.equal(request.method, "POST");
  assert.equal(request.body.model, "stub-model");
  assert.equal(request.body.stream, false);
  assert.equal(request.body.format.type, "object");
  assert.deepEqual(request.body.format.properties.job, { type: "null" });
  assert.equal(request.body.format.$defs.resumeSkill.properties.name.type, "string");
  assert.equal(
    request.body.format.properties.resume.properties.skills.items.$ref,
    "#/$defs/resumeSkill"
  );
  assert.equal(request.body.messages.length, 2);
  assert.equal(request.body.messages[0].role, "system");
  assert.equal(request.body.messages[1].role, "user");
  assert.match(request.body.messages[1].content, /Jane Doe - Software Engineer/);
  assert.match(request.body.messages[1].content, /No job description was provided/);
  assert.equal(request.body.options.temperature, 0.1);
  assert.equal(request.body.options.num_ctx, 6144);
  assert.equal(request.body.options.num_predict, 2048);
  assert.equal(request.body.keep_alive, "30m");
  assert.equal(request.headers.authorization, undefined);
});

test("compact AI response shape is normalized into the public category arrays", async () => {
  await respondWithValidAI(createCompactAIResponse());

  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({ mode: "job", jobDescription: SAMPLE_JOB_DESCRIPTION })
  );

  assert.equal(result.status, 200);
  const { data } = result.json;
  assert.equal(data.resume.extractedSkills.length, 3);
  const javascript = data.resume.extractedSkills.find((skill) => skill.name === "JavaScript");
  assert.equal(javascript.category, "programming-language");
  assert.equal(javascript.evidence, "Skills: JavaScript, TypeScript");
  assert.equal(javascript.confidence, 0.8);
  assert.equal(javascript.estimatedProficiency.level, "intermediate");
  assert.equal(javascript.estimatedProficiency.score, 60);
  assert.equal(data.resume.skillsByCategory.frameworks[0].name, "React");
  assert.equal(data.resume.skillsByCategory.databases[0].name, "PostgreSQL");
  assert.equal(data.resume.education[0].details, "");
  assert.equal(data.resume.projects[0].highlights.length, 0);
  assert.equal(data.job.title, "Frontend Developer");
  assert.equal(data.job.requiredSkills[0].name, "React");
  assert.equal(data.job.preferredSkills[0].name, "Next.js");
});

test("resume-only mode forces job to null even if the model returns job data", async () => {
  await respondWithValidAI(createValidAIResponse({ job: true }));

  const result = await postAnalysis(server.baseUrl, validPdfOptions());

  assert.equal(result.status, 200);
  assert.equal(result.json.data.job, null);
});

test("valid DOCX upload is parsed and its text is sent to the AI provider", async () => {
  const docx = await createDocxBuffer(SAMPLE_RESUME_LINES);

  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({
      file: docx,
      fileName: "jane-doe.docx",
      fileType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    })
  );

  assert.equal(result.status, 200);
  assert.equal(result.json.data.resume.fileName, "jane-doe.docx");
  assert.equal(result.json.data.resume.fileType, "docx");
  assert.match(stub.requests[0].body.messages[1].content, /Jane Doe - Software Engineer/);
});

test("legacy binary .doc upload is parsed via a temporary file and cleaned up", async () => {
  const doc = await readFixtureBuffer("sample-resume.doc");

  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({
      file: doc,
      fileName: "sample-resume.doc",
      fileType: "application/msword"
    })
  );

  assert.equal(result.status, 200);
  assert.equal(result.json.data.resume.fileType, "doc");
  assert.match(stub.requests[0].body.messages[1].content, /second test of reviewing/);
});

test("job mode returns structured job requirements and preserves the original job description", async () => {
  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({ mode: "job", jobDescription: SAMPLE_JOB_DESCRIPTION })
  );

  assert.equal(result.status, 200);
  const { data } = result.json;
  assert.equal(data.mode, "job");
  assert.ok(data.job);
  assert.equal(data.job.title, "Frontend Developer");
  assert.equal(data.job.description, SAMPLE_JOB_DESCRIPTION);
  assert.ok(data.job.requiredSkills.some((skill) => skill.name === "React" && skill.category === "framework"));
  assert.ok(data.job.requiredSkills.every((skill) => skill.evidenceFromJob));
  assert.equal(data.job.preferredSkills.some((skill) => skill.name === "React"), false);
  assert.equal(data.job.preferredSkills.some((skill) => skill.name === "Next.js"), true);
  assert.deepEqual(data.job.experienceRequirements, ["3+ years building web applications"]);
  assert.deepEqual(data.job.educationRequirements, [
    "Bachelor's degree in Computer Science or equivalent experience"
  ]);
  assert.equal(data.job.responsibilities.length, 3);
  assert.equal(data.job.qualifications.length, 2);

  assert.match(stub.requests[0].body.messages[1].content, /<job_description>/);
  assert.match(stub.requests[0].body.messages[1].content, /Frontend Developer\. We are looking for/);
  assert.deepEqual(stub.requests[0].body.format.properties.job, { $ref: "#/$defs/job" });
  assert.ok(stub.requests[0].body.format.$defs.job.required.includes("requiredSkills"));
});

test("resume mode accepts an optional job description and extracts job requirements", async () => {
  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({ mode: "resume", jobDescription: SAMPLE_JOB_DESCRIPTION })
  );

  assert.equal(result.status, 200);
  assert.equal(result.json.data.mode, "resume");
  assert.ok(result.json.data.job);
  assert.equal(result.json.data.job.title, "Frontend Developer");
  assert.equal(result.json.data.job.description, SAMPLE_JOB_DESCRIPTION);
  assert.match(stub.requests[0].body.messages[1].content, /<job_description>/);
});

test("job mode requires a non-empty job description without calling the AI provider", async () => {
  for (const jobDescription of ["", "   \n\t  "]) {
    const result = await postAnalysis(server.baseUrl, validPdfOptions({ mode: "job", jobDescription }));

    assert.equal(result.status, 400);
    assert.equal(result.json.error.code, "JOB_DESCRIPTION_REQUIRED");
    assert.equal(result.json.error.retryable, false);
  }

  assert.equal(stub.requestCount, 0);
});

test("rejects job descriptions that are too short or too long", async () => {
  const short = await postAnalysis(server.baseUrl, validPdfOptions({ mode: "job", jobDescription: "Too short" }));
  assert.equal(short.status, 400);
  assert.equal(short.json.error.code, "JOB_DESCRIPTION_TOO_SHORT");

  const long = await postAnalysis(
    server.baseUrl,
    validPdfOptions({ mode: "job", jobDescription: "a".repeat(10001) })
  );
  assert.equal(long.status, 400);
  assert.equal(long.json.error.code, "JOB_DESCRIPTION_TOO_LONG");

  const shortResumeMode = await postAnalysis(
    server.baseUrl,
    validPdfOptions({ mode: "resume", jobDescription: "Too short" })
  );
  assert.equal(shortResumeMode.status, 400);
  assert.equal(shortResumeMode.json.error.code, "JOB_DESCRIPTION_TOO_SHORT");

  assert.equal(stub.requestCount, 0);
});

test("rejects missing or invalid analysis modes", async () => {
  const invalid = await postAnalysis(server.baseUrl, validPdfOptions({ mode: "invalid" }));
  assert.equal(invalid.status, 400);
  assert.equal(invalid.json.error.code, "INVALID_ANALYSIS_MODE");

  const form = new FormData();
  form.append("resume", new Blob([pdfBuffer], { type: "application/pdf" }), "jane-doe.pdf");
  const missingResponse = await fetch(`${server.baseUrl}/analysis/process`, { method: "POST", body: form });
  const missing = await missingResponse.json();
  assert.equal(missingResponse.status, 400);
  assert.equal(missing.error.code, "INVALID_ANALYSIS_MODE");

  assert.equal(stub.requestCount, 0);
});

test("normalizes the mode value and trims the job description", async () => {
  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({ mode: "  JOB  ", jobDescription: `\n  ${SAMPLE_JOB_DESCRIPTION}  \r\n` })
  );

  assert.equal(result.status, 200);
  assert.equal(result.json.data.mode, "job");
  assert.equal(result.json.data.job.description, SAMPLE_JOB_DESCRIPTION);
});

test("rejects unsupported extensions before reading the file", async () => {
  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({ file: Buffer.from("plain text resume"), fileName: "resume.txt", fileType: "text/plain" })
  );

  assert.equal(result.status, 415);
  assert.equal(result.json.error.code, "UNSUPPORTED_FILE_TYPE");
  assert.equal(result.json.error.retryable, false);
  assert.equal(stub.requestCount, 0);
});

test("rejects a declared MIME type that does not match the extension", async () => {
  const result = await postAnalysis(server.baseUrl, validPdfOptions({ fileType: "image/png" }));

  assert.equal(result.status, 415);
  assert.equal(result.json.error.code, "UNSUPPORTED_FILE_TYPE");
  assert.equal(stub.requestCount, 0);
});

test("rejects file content that does not match the declared extension", async () => {
  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({ file: Buffer.from("this is not a pdf file at all") })
  );

  assert.equal(result.status, 415);
  assert.equal(result.json.error.code, "RESUME_CONTENT_MISMATCH");
  assert.equal(stub.requestCount, 0);
});

test("rejects resubmitted files larger than 5 MB", async () => {
  const tooLarge = Buffer.alloc(5 * 1024 * 1024 + 1, 0x25);
  tooLarge.write("%PDF-1.4\n", 0, "latin1");

  const result = await postAnalysis(server.baseUrl, validPdfOptions({ file: tooLarge }));

  assert.equal(result.status, 413);
  assert.equal(result.json.error.code, "RESUME_TOO_LARGE");
  assert.equal(stub.requestCount, 0);
});

test("rejects an empty resume file", async () => {
  const result = await postAnalysis(server.baseUrl, validPdfOptions({ file: Buffer.alloc(0) }));

  assert.equal(result.status, 400);
  assert.equal(result.json.error.code, "RESUME_EMPTY");
  assert.equal(stub.requestCount, 0);
});

test("rejects an upload sent under the wrong form field", async () => {
  const result = await postAnalysis(server.baseUrl, validPdfOptions({ fieldName: "file" }));

  assert.equal(result.status, 400);
  assert.equal(result.json.error.code, "INVALID_UPLOAD");
  assert.equal(stub.requestCount, 0);
});

test("rejects multiple resume files in one request", async () => {
  const form = new FormData();
  form.append("mode", "resume");
  form.append("resume", new Blob([pdfBuffer], { type: "application/pdf" }), "first.pdf");
  form.append("resume", new Blob([pdfBuffer], { type: "application/pdf" }), "second.pdf");

  const response = await fetch(`${server.baseUrl}/analysis/process`, { method: "POST", body: form });
  const payload = await response.json();

  assert.equal(response.status, 400);
  assert.equal(payload.error.code, "INVALID_UPLOAD");
  assert.equal(stub.requestCount, 0);
});

test("returns a parse error for a corrupted PDF and never calls the AI provider", async () => {
  const corrupted = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("not a real pdf body")]);

  const result = await postAnalysis(server.baseUrl, validPdfOptions({ file: corrupted }));

  assert.equal(result.status, 422);
  assert.equal(result.json.error.code, "RESUME_PARSE_FAILED");
  assert.equal(result.json.error.retryable, false);
  assert.equal(stub.requestCount, 0);
});

test("returns a parse error for a corrupted DOCX and never calls the AI provider", async () => {
  const corrupted = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("corrupted zip body")]);

  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({
      file: corrupted,
      fileName: "resume.docx",
      fileType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    })
  );

  assert.equal(result.status, 422);
  assert.equal(result.json.error.code, "RESUME_PARSE_FAILED");
  assert.equal(stub.requestCount, 0);
});

test("returns a clear error when a valid PDF contains no readable text", async () => {
  const emptyPdf = createPdfBuffer([]);

  const result = await postAnalysis(server.baseUrl, validPdfOptions({ file: emptyPdf }));

  assert.equal(result.status, 422);
  assert.equal(result.json.error.code, "RESUME_NO_READABLE_TEXT");
  assert.equal(result.json.error.retryable, false);
  assert.equal(stub.requestCount, 0);
});

test("sanitizes uploaded file names before returning them", async () => {
  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({ fileName: "..\\..\\folder\\jane resume.pdf" })
  );

  assert.equal(result.status, 200);
  assert.equal(result.json.data.resume.fileName, "jane resume.pdf");
  assert.equal(result.json.data.resume.fileName.includes(".."), false);
  assert.equal(result.json.data.resume.fileName.includes("\\"), false);
  assert.equal(result.json.data.resume.fileName.includes("/"), false);
});

test("maps provider HTTP 500 to a retryable 502 without retrying the provider", async () => {
  await setupStub(({ res }) => {
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "internal failure with sensitive prompt text" }));
  });

  const result = await postAnalysis(server.baseUrl, validPdfOptions());

  assert.equal(result.status, 502);
  assert.equal(result.json.error.code, "AI_PROVIDER_ERROR");
  assert.equal(result.json.error.retryable, true);
  assert.equal(result.json.message.includes("sensitive prompt text"), false);
  assert.equal(stub.requestCount, 1);
});

test("maps provider 401 to AI_PROVIDER_AUTH_FAILED", async () => {
  await setupStub(({ res }) => {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "unauthorized" }));
  });

  const result = await postAnalysis(server.baseUrl, validPdfOptions());

  assert.equal(result.status, 502);
  assert.equal(result.json.error.code, "AI_PROVIDER_AUTH_FAILED");
  assert.equal(result.json.error.retryable, false);
  assert.equal(stub.requestCount, 1);
});

test("maps provider 404 to AI_MODEL_UNAVAILABLE", async () => {
  await setupStub(({ res }) => {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "model not found" }));
  });

  const result = await postAnalysis(server.baseUrl, validPdfOptions());

  assert.equal(result.status, 503);
  assert.equal(result.json.error.code, "AI_MODEL_UNAVAILABLE");
  assert.equal(result.json.error.retryable, false);
  assert.equal(stub.requestCount, 1);
});

test("maps provider 429 to a retryable AI_PROVIDER_BUSY", async () => {
  await setupStub(({ res }) => {
    res.writeHead(429, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "too many requests" }));
  });

  const result = await postAnalysis(server.baseUrl, validPdfOptions());

  assert.equal(result.status, 503);
  assert.equal(result.json.error.code, "AI_PROVIDER_BUSY");
  assert.equal(result.json.error.retryable, true);
});

test("times out a hanging AI provider request", { timeout: 15000 }, async () => {
  await setupStub(() => {
    // Intentionally never respond; the provider must enforce AI_TIMEOUT_MS.
  });
  process.env.AI_TIMEOUT_MS = "1000";

  const result = await postAnalysis(server.baseUrl, validPdfOptions());

  assert.equal(result.status, 504);
  assert.equal(result.json.error.code, "AI_PROVIDER_TIMEOUT");
  assert.equal(result.json.error.retryable, true);
  assert.equal(stub.requestCount, 1);
});

test("reports an unreachable AI provider as a retryable 503", async () => {
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:1";

  const result = await postAnalysis(server.baseUrl, validPdfOptions());

  assert.equal(result.status, 503);
  assert.equal(result.json.error.code, "AI_PROVIDER_UNAVAILABLE");
  assert.equal(result.json.error.retryable, true);
});

test("reports missing provider configuration before extracting the document", async () => {
  delete process.env.OLLAMA_MODEL;

  const result = await postAnalysis(server.baseUrl, validPdfOptions());

  assert.equal(result.status, 503);
  assert.equal(result.json.error.code, "AI_PROVIDER_NOT_CONFIGURED");
  assert.equal(result.json.error.retryable, false);
  assert.equal(stub.requestCount, 0);
});

test("reports an invalid provider base URL as not configured", async () => {
  process.env.OLLAMA_BASE_URL = "not a url";

  const result = await postAnalysis(server.baseUrl, validPdfOptions());

  assert.equal(result.status, 503);
  assert.equal(result.json.error.code, "AI_PROVIDER_NOT_CONFIGURED");
  assert.equal(stub.requestCount, 0);
});

test("returns AI_INVALID_RESPONSE after two malformed JSON responses", async () => {
  await setupStub(({ res }) => sendOllamaContent(res, "I cannot produce JSON today."));

  const result = await postAnalysis(server.baseUrl, validPdfOptions());

  assert.equal(result.status, 502);
  assert.equal(result.json.error.code, "AI_INVALID_RESPONSE");
  assert.equal(result.json.error.retryable, true);
  assert.equal(stub.requestCount, 2);

  const repairPrompt = stub.requests[1].body.messages[1].content;
  assert.match(repairPrompt, /Your previous answer was rejected/);
  assert.match(repairPrompt, /not valid JSON/);
});

test("returns AI_INVALID_RESPONSE after two schema-invalid responses", async () => {
  await setupStub(({ res }) => sendOllamaContent(res, JSON.stringify({ resume: {}, job: null })));

  const result = await postAnalysis(server.baseUrl, validPdfOptions());

  assert.equal(result.status, 502);
  assert.equal(result.json.error.code, "AI_INVALID_RESPONSE");
  assert.equal(stub.requestCount, 2);
  assert.match(stub.requests[1].body.messages[1].content, /Schema validation failed/);
  assert.match(stub.requests[1].body.messages[1].content, /At least one resume skill is required/);
});

test("repairs a malformed AI response with one retry", async () => {
  await setupStub(({ res, requestNumber }) => {
    if (requestNumber === 1) return sendOllamaContent(res, "```json\n{ not valid json\n```");
    return sendOllamaContent(res, JSON.stringify(createValidAIResponse()));
  });

  const result = await postAnalysis(server.baseUrl, validPdfOptions());

  assert.equal(result.status, 200);
  assert.equal(result.json.data.analysisStatus, "completed");
  assert.equal(stub.requestCount, 2);
});

test("a truncated AI response is repaired with a shorter-output hint", async () => {
  await setupStub(({ res, requestNumber }) => {
    if (requestNumber === 1) {
      return sendOllamaContent(res, '{"resume":{"skills":[', 200, { doneReason: "length" });
    }
    return sendOllamaContent(res, JSON.stringify(createCompactAIResponse()));
  });

  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({ mode: "job", jobDescription: SAMPLE_JOB_DESCRIPTION })
  );

  assert.equal(result.status, 200);
  assert.equal(stub.requestCount, 2);
  assert.match(stub.requests[1].body.messages[1].content, /cut off because it was too long/);
  assert.match(stub.requests[1].body.messages[1].content, /shorter content/);
});

test("repairs a valid JSON response that is missing the job section in job mode", async () => {
  await setupStub(({ res, requestNumber }) => {
    const payload = requestNumber === 1 ? createValidAIResponse({ job: false }) : createValidAIResponse({ job: true });
    return sendOllamaContent(res, JSON.stringify(payload));
  });

  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({ mode: "job", jobDescription: SAMPLE_JOB_DESCRIPTION })
  );

  assert.equal(result.status, 200);
  assert.ok(result.json.data.job);
  assert.equal(stub.requestCount, 2);
  assert.match(stub.requests[1].body.messages[1].content, /"job" was null/);
});

test("fails with AI_INVALID_RESPONSE when job mode still returns job null after retry", async () => {
  await respondWithValidAI(createValidAIResponse({ job: false }));

  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({ mode: "job", jobDescription: SAMPLE_JOB_DESCRIPTION })
  );

  assert.equal(result.status, 502);
  assert.equal(result.json.error.code, "AI_INVALID_RESPONSE");
  assert.equal(stub.requestCount, 2);
});

test("maps an empty model response to AI_INVALID_RESPONSE without a repair attempt", async () => {
  await setupStub(({ res }) => sendOllamaContent(res, "   "));

  const result = await postAnalysis(server.baseUrl, validPdfOptions());

  assert.equal(result.status, 502);
  assert.equal(result.json.error.code, "AI_INVALID_RESPONSE");
  assert.equal(stub.requestCount, 1);
});

test("NDJSON stream emits real stages in order followed by the result", async () => {
  const result = await postAnalysis(server.baseUrl, validPdfOptions({ accept: "application/x-ndjson" }));

  assert.equal(result.status, 200);
  assert.match(result.contentType, /application\/x-ndjson/);

  const events = parseNdjson(result.text);
  assert.deepEqual(
    events.map((event) => event.type),
    ["progress", "progress", "progress", "result"]
  );
  assert.deepEqual(
    events.slice(0, 3).map((event) => event.stage),
    ["extracting_text", "identifying_skills", "preparing_analysis"]
  );

  const finalEvent = events[3];
  assert.equal(finalEvent.data.mode, "resume");
  assert.equal(finalEvent.data.analysisStatus, "completed");
  assert.equal(finalEvent.data.resume.fileName, "jane-doe.pdf");
  assert.equal(finalEvent.data.job, null);
});

test("NDJSON stream reports extraction failures as an error event after progress", async () => {
  const corrupted = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("not a real pdf body")]);

  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({ file: corrupted, accept: "application/x-ndjson" })
  );

  assert.equal(result.status, 200);
  assert.match(result.contentType, /application\/x-ndjson/);

  const events = parseNdjson(result.text);
  assert.equal(events.length, 2);
  assert.deepEqual(events[0], { type: "progress", stage: "extracting_text" });
  assert.equal(events[1].type, "error");
  assert.equal(events[1].error.code, "RESUME_PARSE_FAILED");
  assert.equal(events[1].error.retryable, false);
  assert.equal(stub.requestCount, 0);
});

test("NDJSON stream reports AI failures as an error event", async () => {
  await setupStub(({ res }) => sendOllamaContent(res, "not json"));

  const result = await postAnalysis(server.baseUrl, validPdfOptions({ accept: "application/x-ndjson" }));

  assert.equal(result.status, 200);
  const events = parseNdjson(result.text);
  assert.deepEqual(
    events.slice(0, 2).map((event) => event.stage),
    ["extracting_text", "identifying_skills"]
  );
  assert.equal(events[2].type, "error");
  assert.equal(events[2].error.code, "AI_INVALID_RESPONSE");
  assert.equal(events[2].error.retryable, true);
  assert.equal(events.some((event) => event.type === "result"), false);
});

test("request validation errors return a JSON 4xx even when a progress stream is requested", async () => {
  const result = await postAnalysis(
    server.baseUrl,
    validPdfOptions({ mode: "job", jobDescription: "", accept: "application/x-ndjson" })
  );

  assert.equal(result.status, 400);
  assert.match(result.contentType, /application\/json/);
  assert.equal(result.json.error.code, "JOB_DESCRIPTION_REQUIRED");
  assert.equal(stub.requestCount, 0);
});

test("error responses never include stack traces or unexpected fields", async () => {
  const result = await postAnalysis(server.baseUrl, validPdfOptions({ file: Buffer.from("bad") }));

  assert.equal(result.status, 415);
  assert.deepEqual(Object.keys(result.json).sort(), ["error", "message", "success"]);
  assert.deepEqual(Object.keys(result.json.error).sort(), ["code", "retryable"]);
  assert.equal(result.text.includes("stack"), false);
});

test("health endpoint reports safe AI provider status without secrets", async () => {
  process.env.OLLAMA_API_KEY = "super-secret-ollama-key";

  try {
    const response = await fetch(`${server.origin}/api/v1/health`);
    const payload = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(payload.data.ai, { provider: "ollama", model: "stub-model", configured: true });
    assert.equal(JSON.stringify(payload).includes("super-secret-ollama-key"), false);
    assert.equal(JSON.stringify(payload).includes("OLLAMA_API_KEY"), false);
  } finally {
    delete process.env.OLLAMA_API_KEY;
  }
});

test("unknown API routes return a 404 JSON envelope", async () => {
  const response = await fetch(`${server.baseUrl}/analysis/unknown`);
  const payload = await response.json();

  assert.equal(response.status, 404);
  assert.equal(payload.success, false);
  assert.equal(payload.message, "API endpoint not found.");
});
