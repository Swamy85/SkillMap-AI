import test, { after, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { buildRoadmapPrompt } from "../src/services/prompts/roadmapPrompt.js";
import { formatRoadmapSteps } from "../src/services/roadmapService.js";
import { buildRoadmapTargets, normalizeSkillKey } from "../src/services/roadmapTargets.js";
import {
  buildRoadmapResponseJsonSchema,
  ROADMAP_LIMITS,
  roadmapAIResponseSchema
} from "../src/schemas/roadmapSchemas.js";
import { createValidRoadmapResponse } from "./helpers/fixtures.js";
import { sendOllamaContent, startStubOllama } from "./helpers/stubOllama.js";
import { postRoadmap, startTestServer } from "./helpers/testServer.js";

let server;
let stub;

function resumeSkill(name, score, level = "beginner", confidence = 0.6, category = "technical") {
  return { name, category, confidence, estimatedProficiency: { level, score } };
}

function resumeAnalysis(skills) {
  return {
    mode: "resume",
    resume: { extractedSkills: skills },
    job: null
  };
}

function jobAnalysis() {
  return {
    mode: "job",
    resume: {
      extractedSkills: [
        resumeSkill("React", 68, "intermediate", 0.9, "framework"),
        resumeSkill("JavaScript", 60, "intermediate", 0.8, "programming-language"),
        resumeSkill("TypeScript", 30, "beginner", 0.55, "programming-language"),
        resumeSkill("Git", 35, "beginner", 0.5, "tool")
      ]
    },
    job: {
      title: "Frontend Developer",
      requiredSkills: [
        { name: "React", category: "framework" },
        { name: "JavaScript", category: "programming-language" },
        { name: "TypeScript", category: "programming-language" },
        { name: "HTML", category: "programming-language" },
        { name: "CSS", category: "programming-language" },
        { name: "Git", category: "tool" }
      ],
      preferredSkills: [
        { name: "Next.js", category: "framework" },
        { name: "Jest", category: "tool" },
        { name: "React", category: "framework" }
      ]
    }
  };
}

function makeStep(overrides = {}) {
  return {
    skill: "HTML",
    priority: "high",
    phase: 1,
    rationale: "HTML is a required skill missing from the resume.",
    objectives: ["Understand semantic HTML", "Structure a page with landmarks"],
    project: "Build a semantic landing page",
    estimatedHours: 10,
    ...overrides
  };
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

async function respondWithRoadmap(payload = createValidRoadmapResponse(["HTML", "CSS", "TypeScript", "Git", "Next.js", "Jest"])) {
  return setupStub(({ res }) => sendOllamaContent(res, JSON.stringify(payload)));
}

before(async () => {
  server = await startTestServer();
});

beforeEach(async () => {
  await respondWithRoadmap();
});

after(async () => {
  if (stub) await stub.close();
  if (server) await server.close();
});

// ---------------------------------------------------------------------------
// Skill normalization and target derivation
// ---------------------------------------------------------------------------

test("normalizeSkillKey mirrors the client's skill-name matching", () => {
  assert.equal(normalizeSkillKey("React.js"), "react");
  assert.equal(normalizeSkillKey("ReactJS"), "react");
  assert.equal(normalizeSkillKey("React"), "react");
  assert.equal(normalizeSkillKey("Node.js"), "node");
  assert.equal(normalizeSkillKey("Node"), "node");
  assert.equal(normalizeSkillKey("Next.js"), "next");
  assert.equal(normalizeSkillKey("  C++  "), "c++");
  assert.equal(normalizeSkillKey("HTML & CSS"), "html&css");
  assert.equal(normalizeSkillKey("JS"), "js");
  assert.equal(normalizeSkillKey(""), "");
});

test("resume-mode targets follow dashboard strength/growth logic with priorities and a cap", () => {
  const skills = [
    resumeSkill("React", 68, "intermediate", 0.9, "framework"),
    resumeSkill("JavaScript", 60, "intermediate", 0.8, "programming-language"),
    resumeSkill("Node.js", 55, "intermediate", 0.7, "framework"),
    resumeSkill("Kubernetes", 50, "unknown", 0.6, "cloud"),
    resumeSkill("Docker", 45, "beginner", 0.4, "tool"),
    resumeSkill("TypeScript", 35, "beginner", 0.5, "programming-language"),
    resumeSkill("SQL", 25, "beginner", 0.5, "database"),
    resumeSkill("Python", 20, "beginner", 0.9, "programming-language"),
    resumeSkill("AWS", 10, "unknown", 0.4, "cloud")
  ];

  const { targets, targetRole, reason } = buildRoadmapTargets({
    mode: "resume",
    analysis: resumeAnalysis(skills)
  });

  assert.equal(targetRole, null);
  assert.equal(reason, null);
  assert.equal(targets.length, ROADMAP_LIMITS.maxTargets);
  assert.deepEqual(
    targets.map(({ name, reason: targetReason, priority }) => ({ name, reason: targetReason, priority })),
    [
      { name: "Node.js", reason: "low_proficiency", priority: "medium" },
      { name: "Kubernetes", reason: "low_proficiency", priority: "high" },
      { name: "Docker", reason: "low_proficiency", priority: "medium" },
      { name: "TypeScript", reason: "low_proficiency", priority: "medium" },
      { name: "SQL", reason: "low_proficiency", priority: "high" },
      { name: "Python", reason: "low_proficiency", priority: "high" }
    ]
  );
  // AWS is dropped by the six-target cap.
  assert.equal(targets.some((target) => target.name === "AWS"), false);
});

test("resume-mode targets fall back to the top three skills when no skill is strong", () => {
  const { targets, reason } = buildRoadmapTargets({
    mode: "resume",
    analysis: resumeAnalysis([
      resumeSkill("A", 55, "intermediate", 0.9),
      resumeSkill("B", 50, "intermediate", 0.9),
      resumeSkill("C", 45, "intermediate", 0.9),
      resumeSkill("D", 20, "beginner", 0.9),
      resumeSkill("E", 10, "unknown", 0.4)
    ])
  });

  assert.equal(reason, null);
  assert.deepEqual(
    targets.map(({ name, priority }) => ({ name, priority })),
    [
      { name: "D", priority: "high" },
      { name: "E", priority: "high" }
    ]
  );
});

test("resume-mode targets deduplicate equivalent skill names and keep the highest score", () => {
  const { targets } = buildRoadmapTargets({
    mode: "resume",
    analysis: resumeAnalysis([
      resumeSkill("React", 20, "beginner", 0.8, "framework"),
      resumeSkill("React.js", 25, "beginner", 0.8, "framework"),
      resumeSkill("ReactJS", 30, "beginner", 0.8, "framework"),
      resumeSkill("Node.js", 70, "advanced", 0.9, "framework")
    ])
  });

  assert.equal(targets.length, 1);
  assert.equal(targets[0].name, "ReactJS");
  assert.equal(targets[0].currentScore, 30);
  assert.equal(targets[0].priority, "medium");
});

test("resume-mode reports no_gaps and no_skills reasons", () => {
  const noGaps = buildRoadmapTargets({
    mode: "resume",
    analysis: resumeAnalysis([resumeSkill("React", 75, "advanced", 0.9), resumeSkill("Git", 65, "intermediate", 0.6)])
  });
  assert.deepEqual(noGaps.targets, []);
  assert.equal(noGaps.reason, "no_gaps");

  const noSkills = buildRoadmapTargets({ mode: "resume", analysis: resumeAnalysis([]) });
  assert.deepEqual(noSkills.targets, []);
  assert.equal(noSkills.reason, "no_skills");
});

test("job-mode targets order missing required, low-proficiency required, then missing preferred", () => {
  const { targets, targetRole, reason } = buildRoadmapTargets({
    mode: "job",
    analysis: jobAnalysis()
  });

  assert.equal(targetRole, "Frontend Developer");
  assert.equal(reason, null);
  assert.deepEqual(
    targets.map(({ name, reason: targetReason, priority, required }) => ({
      name,
      reason: targetReason,
      priority,
      required
    })),
    [
      { name: "HTML", reason: "missing_required", priority: "high", required: true },
      { name: "CSS", reason: "missing_required", priority: "high", required: true },
      { name: "TypeScript", reason: "low_proficiency_required", priority: "medium", required: true },
      { name: "Git", reason: "low_proficiency_required", priority: "medium", required: true },
      { name: "Next.js", reason: "missing_preferred", priority: "low", required: false },
      { name: "Jest", reason: "missing_preferred", priority: "low", required: false }
    ]
  );
});

test("job-mode targets cap the list and mark very low scores as high priority", () => {
  const job = jobAnalysis();
  job.resume.extractedSkills = [
    resumeSkill("Shaky", 10, "unknown", 0.7, "technical"),
    resumeSkill("Existing", 90, "advanced", 0.9, "technical")
  ];
  job.job.requiredSkills = [
    { name: "Shaky", category: "technical" },
    { name: "R1", category: "technical" },
    { name: "R2", category: "technical" },
    { name: "R3", category: "technical" },
    { name: "R4", category: "technical" },
    { name: "R5", category: "technical" }
  ];
  job.job.preferredSkills = [{ name: "P1", category: "technical" }];

  const { targets } = buildRoadmapTargets({ mode: "job", analysis: job });

  assert.deepEqual(
    targets.map(({ name, reason, priority }) => ({ name, reason, priority })),
    [
      { name: "R1", reason: "missing_required", priority: "high" },
      { name: "R2", reason: "missing_required", priority: "high" },
      { name: "R3", reason: "missing_required", priority: "high" },
      { name: "R4", reason: "missing_required", priority: "high" },
      { name: "R5", reason: "missing_required", priority: "high" },
      { name: "Shaky", reason: "low_proficiency_required", priority: "high" }
    ]
  );
});

test("job-mode reports no_gaps when required skills are met and none are preferred-missing", () => {
  const analysis = {
    mode: "job",
    resume: { extractedSkills: [resumeSkill("React.js", 80, "advanced", 0.9, "framework")] },
    job: {
      title: "Frontend Developer",
      requiredSkills: [{ name: "React", category: "framework" }],
      preferredSkills: []
    }
  };

  const { targets, reason, targetRole } = buildRoadmapTargets({ mode: "job", analysis });

  assert.equal(targetRole, "Frontend Developer");
  assert.deepEqual(targets, []);
  assert.equal(reason, "no_gaps");
});

// ---------------------------------------------------------------------------
// Schemas and prompt shape
// ---------------------------------------------------------------------------

test("roadmap AI schema validates, normalizes, and enforces bounds", () => {
  const schema = buildRoadmapResponseJsonSchema();
  assert.equal(schema.type, "object");
  assert.deepEqual(schema.required, ["steps"]);
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.properties.steps.items.required, [
    "skill",
    "priority",
    "phase",
    "rationale",
    "objectives",
    "project",
    "estimatedHours"
  ]);
  assert.deepEqual(schema.properties.steps.items.properties.priority.enum, ["high", "medium", "low"]);
  assert.deepEqual(schema.properties.steps.items.properties.phase.enum, [1, 2, 3, 4]);
  assert.equal(schema.properties.steps.maxItems, 6);
  assert.equal(schema.properties.steps.items.properties.objectives.maxItems, 2);
  assert.deepEqual(schema.properties.steps.items.properties.estimatedHours, {
    type: "integer",
    minimum: 4,
    maximum: 40
  });

  const single = roadmapAIResponseSchema.safeParse({
    steps: [
      {
        skill: " HTML ",
        priority: "Urgent",
        phase: "2",
        rationale: " Needed for the role. ",
        objectives: [" Learn tags "],
        project: " Build a page ",
        estimatedHours: "12.4"
      }
    ]
  });
  assert.equal(single.success, true);
  assert.deepEqual(single.data.steps[0], {
    skill: "HTML",
    priority: "high",
    phase: 2,
    rationale: "Needed for the role.",
    objectives: ["Learn tags"],
    project: "Build a page",
    estimatedHours: 12
  });

  assert.equal(roadmapAIResponseSchema.safeParse({ steps: [] }).success, false);
  assert.equal(
    roadmapAIResponseSchema.safeParse({ steps: Array.from({ length: 13 }, () => makeStep()) }).success,
    false
  );
  assert.equal(
    roadmapAIResponseSchema.safeParse({ steps: [makeStep({ phase: 5 })] }).success,
    false
  );
  const duplicateObjectives = roadmapAIResponseSchema.safeParse({
    steps: [makeStep({ objectives: ["a", " a ", "b"] })]
  });
  assert.equal(duplicateObjectives.success, true);
  assert.deepEqual(duplicateObjectives.data.steps[0].objectives, ["a", "b"]);
  assert.equal(
    roadmapAIResponseSchema.safeParse({ steps: [makeStep({ objectives: ["a", "b", "c"] })] }).success,
    false
  );
  assert.equal(
    roadmapAIResponseSchema.safeParse({
      steps: [makeStep({ objectives: ["a", "b", "c", "d", "e", "f"] })]
    }).success,
    false
  );
  assert.equal(
    roadmapAIResponseSchema.safeParse({ steps: [makeStep({ estimatedHours: 0 })] }).success,
    false
  );
  assert.equal(
    roadmapAIResponseSchema.safeParse({ steps: [makeStep({ estimatedHours: 3 })] }).success,
    false
  );
  assert.equal(
    roadmapAIResponseSchema.safeParse({ steps: [makeStep({ estimatedHours: 41 })] }).success,
    false
  );
  assert.equal(
    roadmapAIResponseSchema.safeParse({ steps: [makeStep({ estimatedHours: 201 })] }).success,
    false
  );
});

test("roadmap prompt lists only the supplied targets and includes retry feedback", () => {
  const targets = [
    { name: "HTML", reason: "missing_required", priority: "high", currentLevel: null, currentScore: 0 },
    {
      name: "TypeScript",
      reason: "low_proficiency_required",
      priority: "medium",
      currentLevel: "beginner",
      currentScore: 25
    },
    { name: "Next.js", reason: "missing_preferred", priority: "low", currentLevel: null, currentScore: 0 }
  ];

  const prompt = buildRoadmapPrompt({ mode: "job", targetRole: "Frontend Developer", targets });
  assert.match(prompt.systemPrompt, /Only create steps for skills in the provided target list/);
  assert.match(prompt.systemPrompt, /Create one separate step for every target skill/);
  assert.match(prompt.userPrompt, /Create a learning roadmap for this job-based analysis/);
  assert.match(prompt.userPrompt, /Target role: Frontend Developer/);
  assert.match(
    prompt.userPrompt,
    /Return exactly 3 steps: one step for each target skill \(HTML, TypeScript, Next\.js\)/
  );
  assert.match(prompt.userPrompt, /1\. HTML \| reason: missing required \| suggested priority: high/);
  assert.match(
    prompt.userPrompt,
    /2\. TypeScript \| reason: low proficiency required \| current level: beginner \(25\/100\) \| suggested priority: medium/
  );
  assert.match(prompt.userPrompt, /3\. Next\.js \| reason: missing preferred \| suggested priority: low/);
  assert.match(prompt.userPrompt, /"skill": "HTML"/);
  assert.equal(prompt.userPrompt.includes("Your previous answer was rejected"), false);

  const withRetry = buildRoadmapPrompt({
    mode: "resume",
    targetRole: null,
    targets,
    retryFeedback: "Only use skills from the target list."
  });
  assert.match(withRetry.userPrompt, /Your previous answer was rejected/);
  assert.match(withRetry.userPrompt, /Only use skills from the target list\./);
  assert.match(withRetry.userPrompt, /Target role: Not specified/);
});

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------

test("formatRoadmapSteps sorts by phase, canonicalizes names, dedupes, and caps steps", () => {
  const targets = [
    { name: "HTML" },
    { name: "CSS" },
    { name: "Next.js" },
    { name: "TypeScript" },
    { name: "Git" },
    { name: "Jest" }
  ];
  const steps = [
    makeStep({ skill: "jest", priority: "low", phase: 3, estimatedHours: 8 }),
    makeStep({ skill: "html", phase: 1, objectives: ["b", "c"], estimatedHours: 10 }),
    makeStep({ skill: "CSS", phase: 1, estimatedHours: 12 }),
    makeStep({ skill: "HTML", phase: 4, rationale: "duplicate skill" }),
    makeStep({ skill: "next.js", priority: "low", phase: 2 }),
    makeStep({ skill: "TypeScript", priority: "medium", phase: 2 }),
    makeStep({ skill: "Git", priority: "medium", phase: 2 }),
    makeStep({ skill: "NotATarget", phase: 1 })
  ];

  const roadmap = formatRoadmapSteps({ steps, targets });

  assert.deepEqual(
    roadmap.map(({ order, skill, phase, priority }) => ({ order, skill, phase, priority })),
    [
      { order: 1, skill: "HTML", phase: 1, priority: "high" },
      { order: 2, skill: "CSS", phase: 1, priority: "high" },
      { order: 3, skill: "Next.js", phase: 2, priority: "low" },
      { order: 4, skill: "TypeScript", phase: 2, priority: "medium" },
      { order: 5, skill: "Git", phase: 2, priority: "medium" },
      { order: 6, skill: "Jest", phase: 3, priority: "low" }
    ]
  );
  assert.deepEqual(roadmap[0].objectives, ["b", "c"]);
  assert.equal(roadmap.some((step) => step.skill === "NotATarget"), false);
  assert.equal(roadmap.some((step) => step.rationale === "duplicate skill"), false);
  for (const step of roadmap) {
    assert.deepEqual(Object.keys(step), [
      "order",
      "skill",
      "priority",
      "phase",
      "rationale",
      "objectives",
      "project",
      "estimatedHours"
    ]);
  }
});

test("formatRoadmapSteps dedupes objectives and caps output at six steps", () => {
  const targets = Array.from({ length: 8 }, (_, index) => ({ name: `Skill ${index + 1}` }));
  const steps = targets.map((target) =>
    makeStep({
      skill: target.name,
      phase: 1,
      objectives: ["Same", " Same ", "Different"]
    })
  );

  const roadmap = formatRoadmapSteps({ steps, targets });

  assert.equal(roadmap.length, 6);
  assert.deepEqual(roadmap.map((step) => step.order), [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(roadmap[0].objectives, ["Same", "Different"]);
});

// ---------------------------------------------------------------------------
// HTTP endpoint validation
// ---------------------------------------------------------------------------

test("POST /analysis/roadmap rejects missing or invalid modes", async () => {
  for (const body of [
    { analysis: resumeAnalysis([]) },
    { mode: "internship", analysis: resumeAnalysis([]) },
    { mode: "", analysis: resumeAnalysis([]) }
  ]) {
    const result = await postRoadmap(server.baseUrl, body);
    assert.equal(result.status, 400);
    assert.equal(result.json.success, false);
    assert.equal(result.json.error.code, "INVALID_ANALYSIS_MODE");
    assert.equal(result.json.error.retryable, false);
  }

  assert.equal(stub.requestCount, 0);
});

test("POST /analysis/roadmap rejects invalid analysis payloads", async () => {
  const cases = [
    { mode: "resume" },
    { mode: "resume", analysis: null },
    { mode: "resume", analysis: [] },
    { mode: "resume", analysis: { resume: {} } },
    { mode: "resume", analysis: { resume: { extractedSkills: "React" } } },
    { mode: "resume", analysis: { resume: { extractedSkills: [{ name: "   " }] } } },
    {
      mode: "resume",
      analysis: { resume: { extractedSkills: [{ name: "React", estimatedProficiency: { score: 150 } }] } }
    }
  ];

  for (const body of cases) {
    const result = await postRoadmap(server.baseUrl, body);
    assert.equal(result.status, 400);
    assert.equal(result.json.error.code, "INVALID_ROADMAP_REQUEST");
    assert.equal(result.json.error.retryable, false);
  }

  assert.equal(stub.requestCount, 0);
});

test("POST /analysis/roadmap rejects an analysis mode that does not match the request", async () => {
  const body = { mode: "resume", analysis: jobAnalysis() };

  const result = await postRoadmap(server.baseUrl, body);

  assert.equal(result.status, 400);
  assert.equal(result.json.error.code, "INVALID_ROADMAP_REQUEST");
  assert.match(result.json.message, /does not match/i);
  assert.equal(stub.requestCount, 0);
});

test("POST /analysis/roadmap requires job requirements in job mode", async () => {
  for (const job of [null, undefined]) {
    const body = { mode: "job", analysis: jobAnalysis() };
    if (job === undefined) delete body.analysis.job;
    else body.analysis.job = job;

    const result = await postRoadmap(server.baseUrl, body);

    assert.equal(result.status, 400);
    assert.equal(result.json.error.code, "INVALID_ROADMAP_REQUEST");
    assert.match(result.json.message, /requires job requirements/i);
  }

  assert.equal(stub.requestCount, 0);
});

test("POST /analysis/roadmap returns INVALID_JSON for a malformed JSON body", async () => {
  const result = await postRoadmap(server.baseUrl, "{ not json");

  assert.equal(result.status, 400);
  assert.equal(result.json.error.code, "INVALID_JSON");
  assert.equal(stub.requestCount, 0);
});

// ---------------------------------------------------------------------------
// No-gap responses skip the AI provider
// ---------------------------------------------------------------------------

test("resume analysis with no skills returns an empty roadmap without provider configuration", async () => {
  delete process.env.OLLAMA_MODEL;
  delete process.env.OLLAMA_BASE_URL;

  const result = await postRoadmap(server.baseUrl, { mode: "resume", analysis: resumeAnalysis([]) });

  assert.equal(result.status, 200);
  assert.equal(result.json.success, true);
  assert.equal(result.json.message, "No learning roadmap is needed for this analysis.");
  const { data } = result.json;
  assert.equal(data.mode, "resume");
  assert.equal(data.targetRole, null);
  assert.deepEqual(data.roadmap, []);
  assert.equal(data.reason, "no_skills");
  assert.equal(data.meta.provider, null);
  assert.equal(data.meta.model, null);
  assert.ok(!Number.isNaN(Date.parse(data.meta.generatedAt)));
  assert.equal(stub.requestCount, 0);
});

test("resume analysis with only strong skills returns no_gaps without calling the AI provider", async () => {
  const result = await postRoadmap(server.baseUrl, {
    mode: "resume",
    analysis: resumeAnalysis([
      resumeSkill("React", 80, "advanced", 0.9),
      resumeSkill("JavaScript", 70, "advanced", 0.8)
    ])
  });

  assert.equal(result.status, 200);
  assert.equal(result.json.data.roadmap.length, 0);
  assert.equal(result.json.data.reason, "no_gaps");
  assert.equal(stub.requestCount, 0);
});

test("job analysis with no gaps returns no_gaps even when the provider is not configured", async () => {
  delete process.env.OLLAMA_MODEL;

  const body = {
    mode: "job",
    analysis: {
      mode: "job",
      resume: { extractedSkills: [resumeSkill("React", 82, "advanced", 0.9, "framework")] },
      job: {
        title: "Frontend Developer",
        requiredSkills: [{ name: "React", category: "framework" }],
        preferredSkills: []
      }
    }
  };

  const result = await postRoadmap(server.baseUrl, body);

  assert.equal(result.status, 200);
  assert.equal(result.json.data.targetRole, "Frontend Developer");
  assert.deepEqual(result.json.data.roadmap, []);
  assert.equal(result.json.data.reason, "no_gaps");
  assert.equal(result.json.data.meta.provider, null);
  assert.equal(stub.requestCount, 0);
});

// ---------------------------------------------------------------------------
// Successful AI generation
// ---------------------------------------------------------------------------

test("job-mode roadmap generation validates, formats, and returns real AI steps", async () => {
  await setupStub(({ res }) =>
    sendOllamaContent(
      res,
      JSON.stringify({
        steps: [
          makeStep({ skill: "jest", priority: "Low", phase: 3, estimatedHours: 8.4 }),
          makeStep({ skill: "html", priority: "HIGH", phase: "1", objectives: ["b", " b ", "c"], estimatedHours: "10" }),
          makeStep({ skill: "CSS", priority: "high", phase: 1, estimatedHours: 12 }),
          makeStep({ skill: "HTML", priority: "high", phase: 4, rationale: "duplicate skill" }),
          makeStep({ skill: "next.js", priority: "low", phase: 2, estimatedHours: 16 }),
          makeStep({ skill: "TypeScript", priority: "medium", phase: 2, estimatedHours: 30 }),
          makeStep({ skill: "Git", priority: "medium", phase: 2, estimatedHours: 6 })
        ]
      })
    )
  );

  const result = await postRoadmap(server.baseUrl, { mode: "job", analysis: jobAnalysis() });

  assert.equal(result.status, 200);
  assert.match(result.contentType, /application\/json/);
  assert.equal(result.json.success, true);
  assert.equal(result.json.message, "Learning roadmap generated.");

  const { data } = result.json;
  assert.equal(data.mode, "job");
  assert.equal(data.targetRole, "Frontend Developer");
  assert.equal(data.reason, null);
  assert.equal(data.meta.provider, "ollama");
  assert.equal(data.meta.model, "stub-model");
  assert.ok(!Number.isNaN(Date.parse(data.meta.generatedAt)));

  assert.deepEqual(
    data.roadmap.map(({ order, skill, phase, priority, estimatedHours }) => ({
      order,
      skill,
      phase,
      priority,
      estimatedHours
    })),
    [
      { order: 1, skill: "HTML", phase: 1, priority: "high", estimatedHours: 10 },
      { order: 2, skill: "CSS", phase: 1, priority: "high", estimatedHours: 12 },
      { order: 3, skill: "Next.js", phase: 2, priority: "low", estimatedHours: 16 },
      { order: 4, skill: "TypeScript", phase: 2, priority: "medium", estimatedHours: 30 },
      { order: 5, skill: "Git", phase: 2, priority: "medium", estimatedHours: 6 },
      { order: 6, skill: "Jest", phase: 3, priority: "low", estimatedHours: 8 }
    ]
  );
  assert.deepEqual(data.roadmap[0].objectives, ["b", "c"]);
  assert.equal(data.roadmap[0].rationale, "HTML is a required skill missing from the resume.");
  assert.equal(data.roadmap[0].project, "Build a semantic landing page");
  for (const step of data.roadmap) {
    assert.deepEqual(Object.keys(step), [
      "order",
      "skill",
      "priority",
      "phase",
      "rationale",
      "objectives",
      "project",
      "estimatedHours"
    ]);
  }

  assert.equal(stub.requestCount, 1);
  const [request] = stub.requests;
  assert.equal(request.url, "/api/chat");
  assert.equal(request.method, "POST");
  assert.equal(request.body.model, "stub-model");
  assert.equal(request.body.stream, false);
  assert.equal(request.body.format.type, "object");
  assert.deepEqual(request.body.format.properties.steps.items.properties.priority.enum, [
    "high",
    "medium",
    "low"
  ]);
  assert.deepEqual(request.body.format.properties.steps.items.properties.phase.enum, [1, 2, 3, 4]);
  assert.equal(request.body.messages.length, 2);
  assert.equal(request.body.messages[0].role, "system");
  assert.equal(request.body.messages[1].role, "user");
  assert.match(request.body.messages[0].content, /Only create steps for skills in the provided target list/);
  assert.match(request.body.messages[1].content, /Target role: Frontend Developer/);
  assert.match(request.body.messages[1].content, /Target skills \(only these may appear in the roadmap\)/);
  assert.match(request.body.messages[1].content, /1\. HTML \| reason: missing required \| suggested priority: high/);
  assert.match(
    request.body.messages[1].content,
    /3\. TypeScript \| reason: low proficiency required \| current level: beginner \(30\/100\) \| suggested priority: medium/
  );
  assert.match(request.body.messages[1].content, /5\. Next\.js \| reason: missing preferred \| suggested priority: low/);
  // Required skills that are already strong are not targets.
  assert.equal(request.body.messages[1].content.includes("1. React"), false);
});

test("resume-mode roadmap generation sends the derived target list and returns formatted steps", async () => {
  await setupStub(({ res }) =>
    sendOllamaContent(
      res,
      JSON.stringify({
        steps: [
          makeStep({ skill: "Python", priority: "high", phase: 1, project: "CLI tool" }),
          makeStep({ skill: "Docker", priority: "medium", phase: 2, project: "Containerize the CLI tool" })
        ]
      })
    )
  );

  const result = await postRoadmap(server.baseUrl, {
    mode: "resume",
    analysis: resumeAnalysis([
      resumeSkill("React", 68, "intermediate", 0.9, "framework"),
      resumeSkill("Python", 20, "beginner", 0.8, "programming-language"),
      resumeSkill("Docker", 45, "beginner", 0.4, "tool")
    ])
  });

  assert.equal(result.status, 200);
  assert.equal(result.json.data.mode, "resume");
  assert.equal(result.json.data.targetRole, null);
  assert.equal(result.json.data.reason, null);
  assert.deepEqual(
    result.json.data.roadmap.map(({ order, skill, priority }) => ({ order, skill, priority })),
    [
      { order: 1, skill: "Python", priority: "high" },
      { order: 2, skill: "Docker", priority: "medium" }
    ]
  );
  const userPrompt = stub.requests[0].body.messages[1].content;
  assert.match(userPrompt, /Create a learning roadmap for this resume analysis/);
  assert.match(userPrompt, /Target role: Not specified/);
  assert.match(userPrompt, /1\. Docker \| reason: low proficiency \| current level: beginner \(45\/100\) \| suggested priority: medium/);
  assert.match(userPrompt, /2\. Python \| reason: low proficiency \| current level: beginner \(20\/100\) \| suggested priority: high/);
  assert.equal(userPrompt.includes("React"), false);
});

// ---------------------------------------------------------------------------
// Repair retries and validation failures
// ---------------------------------------------------------------------------

test("repairs a roadmap that uses a skill outside the target list", async () => {
  await setupStub(({ res, requestNumber }) => {
    if (requestNumber === 1) {
      return sendOllamaContent(
        res,
        JSON.stringify({ steps: [makeStep({ skill: "GraphQL", phase: 1 })] })
      );
    }
    return sendOllamaContent(res, JSON.stringify(createValidRoadmapResponse(["HTML"])));
  });

  const result = await postRoadmap(server.baseUrl, { mode: "job", analysis: jobAnalysis() });

  assert.equal(result.status, 200);
  assert.equal(result.json.data.roadmap.length, 1);
  assert.equal(result.json.data.roadmap[0].skill, "HTML");
  assert.equal(stub.requestCount, 2);

  const repairPrompt = stub.requests[1].body.messages[1].content;
  assert.match(repairPrompt, /Your previous answer was rejected/);
  assert.match(repairPrompt, /Only use skills from the target list/);
  assert.match(repairPrompt, /GraphQL/);
});

test("fails with AI_INVALID_RESPONSE when disallowed skills persist after one repair", async () => {
  await setupStub(({ res }) =>
    sendOllamaContent(res, JSON.stringify({ steps: [makeStep({ skill: "GraphQL", phase: 1 })] }))
  );

  const result = await postRoadmap(server.baseUrl, { mode: "job", analysis: jobAnalysis() });

  assert.equal(result.status, 502);
  assert.equal(result.json.success, false);
  assert.equal(result.json.error.code, "AI_INVALID_RESPONSE");
  assert.equal(result.json.error.retryable, true);
  assert.equal(stub.requestCount, 2);
  assert.match(stub.requests[1].body.messages[1].content, /Only use skills from the target list/);
});

test("fails with AI_INVALID_RESPONSE after two malformed JSON responses", async () => {
  await setupStub(({ res }) => sendOllamaContent(res, "I cannot produce JSON today."));

  const result = await postRoadmap(server.baseUrl, { mode: "job", analysis: jobAnalysis() });

  assert.equal(result.status, 502);
  assert.equal(result.json.error.code, "AI_INVALID_RESPONSE");
  assert.equal(result.json.error.retryable, true);
  assert.equal(stub.requestCount, 2);
  assert.match(stub.requests[1].body.messages[1].content, /Your previous answer was rejected/);
  assert.match(stub.requests[1].body.messages[1].content, /not valid JSON/);
});

test("fails with AI_INVALID_RESPONSE after two schema-invalid responses", async () => {
  await setupStub(({ res }) => sendOllamaContent(res, JSON.stringify({ steps: [] })));

  const result = await postRoadmap(server.baseUrl, { mode: "job", analysis: jobAnalysis() });

  assert.equal(result.status, 502);
  assert.equal(result.json.error.code, "AI_INVALID_RESPONSE");
  assert.equal(result.json.error.retryable, true);
  assert.equal(stub.requestCount, 2);
  assert.match(stub.requests[1].body.messages[1].content, /Schema validation failed/);
  assert.match(stub.requests[1].body.messages[1].content, /steps/);
});

test("repairs a malformed roadmap response with one retry", async () => {
  await setupStub(({ res, requestNumber }) => {
    if (requestNumber === 1) return sendOllamaContent(res, "```json\n{ not valid json\n```");
    return sendOllamaContent(res, JSON.stringify(createValidRoadmapResponse(["HTML", "CSS"])));
  });

  const result = await postRoadmap(server.baseUrl, { mode: "job", analysis: jobAnalysis() });

  assert.equal(result.status, 200);
  assert.equal(result.json.data.roadmap.length, 2);
  assert.equal(stub.requestCount, 2);
  assert.match(stub.requests[1].body.messages[1].content, /not valid JSON/);
});

// ---------------------------------------------------------------------------
// Provider failures
// ---------------------------------------------------------------------------

test("maps roadmap provider HTTP 500 to a retryable 502 without leaking provider text", async () => {
  await setupStub(({ res }) => {
    res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "internal failure with sensitive prompt text" }));
  });

  const result = await postRoadmap(server.baseUrl, { mode: "job", analysis: jobAnalysis() });

  assert.equal(result.status, 502);
  assert.equal(result.json.error.code, "AI_PROVIDER_ERROR");
  assert.equal(result.json.error.retryable, true);
  assert.equal(result.text.includes("sensitive prompt text"), false);
  assert.equal(stub.requestCount, 1);
});

test("maps roadmap provider 401 to AI_PROVIDER_AUTH_FAILED without retrying", async () => {
  await setupStub(({ res }) => {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "unauthorized" }));
  });

  const result = await postRoadmap(server.baseUrl, { mode: "job", analysis: jobAnalysis() });

  assert.equal(result.status, 502);
  assert.equal(result.json.error.code, "AI_PROVIDER_AUTH_FAILED");
  assert.equal(result.json.error.retryable, false);
  assert.equal(stub.requestCount, 1);
});

test("times out a hanging roadmap provider request", { timeout: 15000 }, async () => {
  await setupStub(() => {
    // Intentionally never respond; the provider must enforce AI_TIMEOUT_MS.
  });
  process.env.AI_TIMEOUT_MS = "1000";

  const result = await postRoadmap(server.baseUrl, { mode: "job", analysis: jobAnalysis() });

  assert.equal(result.status, 504);
  assert.equal(result.json.error.code, "AI_PROVIDER_TIMEOUT");
  assert.equal(result.json.error.retryable, true);
  assert.equal(stub.requestCount, 1);
});

test("reports an unreachable roadmap AI provider as a retryable 503", async () => {
  process.env.OLLAMA_BASE_URL = "http://127.0.0.1:1";

  const result = await postRoadmap(server.baseUrl, { mode: "job", analysis: jobAnalysis() });

  assert.equal(result.status, 503);
  assert.equal(result.json.error.code, "AI_PROVIDER_UNAVAILABLE");
  assert.equal(result.json.error.retryable, true);
});

test("reports missing provider configuration for roadmaps with gaps", async () => {
  delete process.env.OLLAMA_MODEL;

  const result = await postRoadmap(server.baseUrl, { mode: "job", analysis: jobAnalysis() });

  assert.equal(result.status, 503);
  assert.equal(result.json.error.code, "AI_PROVIDER_NOT_CONFIGURED");
  assert.equal(result.json.error.retryable, false);
  assert.equal(stub.requestCount, 0);
});

test("roadmap error responses never include stack traces or unexpected fields", async () => {
  const result = await postRoadmap(server.baseUrl, { mode: "resume", analysis: {} });

  assert.equal(result.status, 400);
  assert.deepEqual(Object.keys(result.json).sort(), ["error", "message", "success"]);
  assert.deepEqual(Object.keys(result.json.error).sort(), ["code", "retryable"]);
  assert.equal(result.text.includes("stack"), false);
});
