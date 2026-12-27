import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  AnalysisRequestError,
  buildRoadmapPayload,
  generateRoadmapRequest,
  getApiBaseUrl,
  processAnalysisRequest
} from "../../client/src/services/analysisApi.js";
import { buildDashboardData } from "../../client/src/utils/buildDashboardData.js";
import {
  createPdfBuffer,
  createValidAIResponse,
  createValidRoadmapResponse,
  SAMPLE_JOB_DESCRIPTION,
  SAMPLE_RESUME_LINES
} from "./helpers/fixtures.js";
import { sendOllamaContent, startStubOllama } from "./helpers/stubOllama.js";
import { startTestServer } from "./helpers/testServer.js";

let server;
let stub;

const pdfBuffer = createPdfBuffer(SAMPLE_RESUME_LINES);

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
  return stub;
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

test("client service streams real progress and returns the job-mode analysis", async () => {
  const stages = [];

  const analysis = await processAnalysisRequest({
    resumeFile: resumeFile(),
    mode: "job",
    jobDescription: SAMPLE_JOB_DESCRIPTION,
    onProgress: (stage) => stages.push(stage),
    baseUrl: server.baseUrl
  });

  assert.deepEqual(stages, ["uploading", "extracting_text", "identifying_skills", "preparing_analysis"]);
  assert.equal(analysis.mode, "job");
  assert.equal(analysis.analysisStatus, "completed");
  assert.equal(analysis.resume.fileName, "jane-doe.pdf");
  assert.equal(analysis.job.title, "Frontend Developer");
  assert.equal(analysis.job.description, SAMPLE_JOB_DESCRIPTION);

  const dashboard = buildDashboardData(analysis);
  assert.equal(dashboard.mode, "job");
  assert.equal(dashboard.targetRole, "Frontend Developer");
  assert.equal(dashboard.skillMatch, 67);
  assert.equal(dashboard.matchedCount, 4);
  assert.equal(dashboard.missingCount, 2);
  assert.equal(dashboard.improvementCount, 4);
  assert.deepEqual(dashboard.categories.matched, ["React", "JavaScript", "TypeScript", "Git"]);
  assert.deepEqual(dashboard.categories.missing, ["HTML", "CSS"]);
  assert.deepEqual(dashboard.categories.improvement, ["TypeScript", "Git", "Next.js", "Jest"]);
  assert.deepEqual(dashboard.requirementSeries, [67, 100, 0, 0, 0, 33]);
  assert.deepEqual(dashboard.candidateSeries, [45, 68, 0, 25, 20, 30]);
  assert.deepEqual(dashboard.roadmap, []);
  assert.equal(dashboard.extractedSkills.length, 9);
  assert.equal(dashboard.skillOverview.length, 6);
  assert.equal(dashboard.skillOverview[0].name, "React");
  assert.equal(dashboard.skillOverview[0].value, 68);
});

test("client service returns resume-mode analysis and dashboard data without invented values", async () => {
  const stages = [];

  const analysis = await processAnalysisRequest({
    resumeFile: resumeFile(),
    mode: "resume",
    jobDescription: "",
    onProgress: (stage) => stages.push(stage),
    baseUrl: server.baseUrl
  });

  assert.deepEqual(stages, ["uploading", "extracting_text", "identifying_skills", "preparing_analysis"]);
  assert.equal(analysis.mode, "resume");
  assert.equal(analysis.job, null);

  const dashboard = buildDashboardData(analysis);
  assert.equal(dashboard.mode, "resume");
  assert.equal(dashboard.targetRole, null);
  assert.equal(dashboard.skillMatch, null);
  assert.equal(dashboard.matchedCount, null);
  assert.equal(dashboard.missingCount, null);
  assert.equal(dashboard.improvementCount, 6);
  assert.deepEqual(dashboard.categories.strengths, ["React", "Web Application Development", "JavaScript"]);
  assert.deepEqual(dashboard.categories.improvement, [
    "Git",
    "TypeScript",
    "Collaboration",
    "PostgreSQL",
    "Docker",
    "AWS"
  ]);
  assert.deepEqual(dashboard.categories.missing, []);
  assert.deepEqual(dashboard.roadmap, []);
  assert.equal(dashboard.requirementSeries, null);
  assert.equal(dashboard.extractedSkills.length, 9);
});

test("client service surfaces validation errors with code, status, and retryability", async () => {
  await assert.rejects(
    processAnalysisRequest({
      resumeFile: resumeFile(),
      mode: "job",
      jobDescription: "",
      baseUrl: server.baseUrl
    }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "JOB_DESCRIPTION_REQUIRED");
      assert.equal(error.status, 400);
      assert.equal(error.retryable, false);
      assert.match(error.message, /job description is required/i);
      return true;
    }
  );
});

test("client service surfaces streamed extraction errors after real progress", async () => {
  const corrupted = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("not a real pdf body")]);
  const stages = [];

  await assert.rejects(
    processAnalysisRequest({
      resumeFile: new File([corrupted], "broken.pdf", { type: "application/pdf" }),
      mode: "resume",
      onProgress: (stage) => stages.push(stage),
      baseUrl: server.baseUrl
    }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "RESUME_PARSE_FAILED");
      assert.equal(error.retryable, false);
      return true;
    }
  );

  assert.deepEqual(stages, ["uploading", "extracting_text"]);
});

test("client service reports an unreachable backend as a retryable network error", async () => {
  await assert.rejects(
    processAnalysisRequest({
      resumeFile: resumeFile(),
      mode: "resume",
      baseUrl: "http://127.0.0.1:1/api/v1"
    }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "NETWORK_ERROR");
      assert.equal(error.retryable, true);
      return true;
    }
  );
});

test("client service rejects a missing file before making a request", async () => {
  let called = false;

  await assert.rejects(
    processAnalysisRequest({
      resumeFile: null,
      mode: "resume",
      baseUrl: server.baseUrl,
      fetchImpl: async () => {
        called = true;
        return new Response("{}");
      }
    }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "RESUME_REQUIRED");
      assert.equal(error.retryable, false);
      return true;
    }
  );

  assert.equal(called, false);
});

test("client service accepts a plain JSON success response from the backend", async () => {
  const payload = {
    success: true,
    message: "Resume analysis completed.",
    data: { mode: "resume", resume: { fileName: "x.pdf", extractedSkills: [] }, job: null, analysisStatus: "completed" }
  };

  const result = await processAnalysisRequest({
    resumeFile: resumeFile(),
    mode: "resume",
    baseUrl: server.baseUrl,
    fetchImpl: async () =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      })
  });

  assert.deepEqual(result, payload.data);
});

test("client service rejects an unexpected JSON success payload", async () => {
  await assert.rejects(
    processAnalysisRequest({
      resumeFile: resumeFile(),
      mode: "resume",
      baseUrl: server.baseUrl,
      fetchImpl: async () =>
        new Response(JSON.stringify({ success: true }), {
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

test("client service falls back to the default API base URL outside Vite", () => {
  assert.equal(getApiBaseUrl(), "http://localhost:5000/api/v1");
});

test("buildRoadmapPayload sends only the minimal analysis fields", () => {
  const analysis = {
    mode: "job",
    resume: {
      fileName: "secret-resume.pdf",
      extractedSkills: [
        {
          name: "React",
          category: "framework",
          evidence: "secret evidence quote",
          confidence: 0.9,
          estimatedProficiency: { level: "intermediate", score: 68, isInference: true }
        }
      ],
      education: [{ institution: "Secret University" }]
    },
    job: {
      title: "Frontend Developer",
      description: "long secret job description",
      requiredSkills: [{ name: "HTML", category: "programming-language", evidenceFromJob: "secret jd quote" }],
      preferredSkills: [{ name: "Next.js", category: "framework", evidenceFromJob: "preferred quote" }],
      responsibilities: ["secret responsibility"]
    }
  };

  const jobPayload = buildRoadmapPayload({ mode: "job", analysis });
  assert.deepEqual(jobPayload, {
    mode: "job",
    analysis: {
      mode: "job",
      resume: {
        extractedSkills: [
          {
            name: "React",
            category: "framework",
            confidence: 0.9,
            estimatedProficiency: { level: "intermediate", score: 68 }
          }
        ]
      },
      job: {
        title: "Frontend Developer",
        requiredSkills: [{ name: "HTML", category: "programming-language" }],
        preferredSkills: [{ name: "Next.js", category: "framework" }]
      }
    }
  });
  const serializedJob = JSON.stringify(jobPayload);
  for (const secret of [
    "secret-resume.pdf",
    "secret evidence quote",
    "Secret University",
    "long secret job description",
    "secret jd quote",
    "preferred quote",
    "secret responsibility"
  ]) {
    assert.equal(serializedJob.includes(secret), false, `Payload should not include "${secret}"`);
  }

  const resumePayload = buildRoadmapPayload({
    mode: "resume",
    analysis: {
      mode: "resume",
      resume: { extractedSkills: [] },
      job: { title: "Ignored", requiredSkills: [{ name: "React" }] }
    }
  });
  assert.deepEqual(resumePayload, {
    mode: "resume",
    analysis: { mode: "resume", resume: { extractedSkills: [] } }
  });
});

test("client roadmap service generates a real roadmap from a completed analysis", async () => {
  const analysis = await processAnalysisRequest({
    resumeFile: resumeFile(),
    mode: "job",
    jobDescription: SAMPLE_JOB_DESCRIPTION,
    baseUrl: server.baseUrl
  });

  await setupStub(({ res }) =>
    sendOllamaContent(res, JSON.stringify(createValidRoadmapResponse(["HTML", "CSS", "Next.js"])))
  );

  const roadmap = await generateRoadmapRequest({ mode: "job", analysis, baseUrl: server.baseUrl });

  assert.equal(roadmap.mode, "job");
  assert.equal(roadmap.targetRole, "Frontend Developer");
  assert.equal(roadmap.reason, null);
  assert.equal(roadmap.meta.provider, "ollama");
  assert.equal(roadmap.meta.model, "stub-model");
  assert.ok(!Number.isNaN(Date.parse(roadmap.meta.generatedAt)));
  assert.deepEqual(
    roadmap.roadmap.map(({ order, skill, priority, phase }) => ({ order, skill, priority, phase })),
    [
      { order: 1, skill: "HTML", priority: "high", phase: 1 },
      { order: 2, skill: "CSS", priority: "high", phase: 2 },
      { order: 3, skill: "Next.js", priority: "low", phase: 3 }
    ]
  );
  for (const step of roadmap.roadmap) {
    assert.ok(step.rationale);
    assert.ok(step.objectives.length >= 1);
    assert.ok(step.project);
    assert.ok(step.estimatedHours >= 1);
  }

  assert.equal(stub.requestCount, 1);
  const userPrompt = stub.requests[0].body.messages[1].content;
  assert.match(userPrompt, /Target role: Frontend Developer/);
  assert.match(userPrompt, /1\. HTML \| reason: missing required \| suggested priority: high/);
  assert.match(userPrompt, /5\. Next\.js \| reason: missing preferred \| suggested priority: low/);
  assert.equal(userPrompt.includes("Bachelor's degree"), false);
  assert.equal(userPrompt.includes("Built a task management web application"), false);
});

test("client roadmap service returns an empty roadmap without calling the AI for no-gap analyses", async () => {
  stub.reset();

  const roadmap = await generateRoadmapRequest({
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
    },
    baseUrl: server.baseUrl
  });

  assert.equal(roadmap.mode, "resume");
  assert.deepEqual(roadmap.roadmap, []);
  assert.equal(roadmap.reason, "no_gaps");
  assert.equal(roadmap.meta.provider, null);
  assert.equal(roadmap.meta.model, null);
  assert.equal(stub.requestCount, 0);
});

test("client roadmap service surfaces server validation errors with code, status, and retryability", async () => {
  const analysis = await processAnalysisRequest({
    resumeFile: resumeFile(),
    mode: "job",
    jobDescription: SAMPLE_JOB_DESCRIPTION,
    baseUrl: server.baseUrl
  });

  await assert.rejects(
    generateRoadmapRequest({ mode: "resume", analysis, baseUrl: server.baseUrl }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "INVALID_ROADMAP_REQUEST");
      assert.equal(error.status, 400);
      assert.equal(error.retryable, false);
      assert.match(error.message, /does not match/i);
      return true;
    }
  );
});

test("client roadmap service surfaces retryable provider errors", async () => {
  const analysis = {
    mode: "job",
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
    job: {
      title: "Backend Developer",
      requiredSkills: [{ name: "Python", category: "programming-language" }],
      preferredSkills: []
    }
  };

  await setupStub(({ res }) => {
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "provider exploded" }));
  });

  await assert.rejects(
    generateRoadmapRequest({ mode: "job", analysis, baseUrl: server.baseUrl }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "AI_PROVIDER_ERROR");
      assert.equal(error.status, 502);
      assert.equal(error.retryable, true);
      assert.equal(error.message.includes("provider exploded"), false);
      return true;
    }
  );
});

test("client roadmap service reports an unreachable backend as a retryable network error", async () => {
  await assert.rejects(
    generateRoadmapRequest({
      mode: "resume",
      analysis: { mode: "resume", resume: { extractedSkills: [] }, job: null },
      baseUrl: "http://127.0.0.1:1/api/v1"
    }),
    (error) => {
      assert.ok(error instanceof AnalysisRequestError);
      assert.equal(error.code, "NETWORK_ERROR");
      assert.equal(error.retryable, true);
      return true;
    }
  );
});

test("client roadmap service validates required inputs before making a request", async () => {
  let called = false;
  const fetchImpl = async () => {
    called = true;
    return new Response("{}");
  };

  const cases = [
    { mode: "internship", analysis: null, code: "INVALID_ANALYSIS_MODE" },
    { mode: "resume", analysis: null, code: "ANALYSIS_REQUIRED" },
    { mode: "resume", analysis: { mode: "resume", resume: {} }, code: "ANALYSIS_REQUIRED" },
    {
      mode: "job",
      analysis: { mode: "job", resume: { extractedSkills: [] }, job: null },
      code: "ANALYSIS_REQUIRED"
    }
  ];

  for (const { mode, analysis, code } of cases) {
    await assert.rejects(
      generateRoadmapRequest({ mode, analysis, baseUrl: server.baseUrl, fetchImpl }),
      (error) => {
        assert.ok(error instanceof AnalysisRequestError);
        assert.equal(error.code, code);
        assert.equal(error.retryable, false);
        return true;
      }
    );
  }

  assert.equal(called, false);
});

test("client roadmap service rejects unexpected success payloads and propagates aborts", async () => {
  const analysis = { mode: "resume", resume: { extractedSkills: [] }, job: null };

  await assert.rejects(
    generateRoadmapRequest({
      mode: "resume",
      analysis,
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

  const abortError = new Error("aborted");
  abortError.name = "AbortError";
  await assert.rejects(
    generateRoadmapRequest({
      mode: "resume",
      analysis,
      baseUrl: server.baseUrl,
      fetchImpl: async () => {
        throw abortError;
      }
    }),
    (error) => error === abortError
  );
});
