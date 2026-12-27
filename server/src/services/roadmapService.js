import { MAX_ROADMAP_STEPS } from "../config/analysisConfig.js";
import {
  buildRoadmapResponseJsonSchema,
  roadmapAIResponseSchema,
  roadmapRequestSchema
} from "../schemas/roadmapSchemas.js";
import { ApiError } from "../utils/ApiError.js";
import { createAIProvider } from "./ai/index.js";
import { buildRoadmapPrompt } from "./prompts/roadmapPrompt.js";
import { buildRoadmapTargets, normalizeSkillKey } from "./roadmapTargets.js";
import { parseAIJsonResponse } from "./skillExtractionService.js";

const MAX_ROADMAP_AI_ATTEMPTS = 2;

function summarizeIssues(error) {
  return error.issues
    .slice(0, 8)
    .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
    .join("; ")
    .slice(0, 600);
}

/**
 * Validates the roadmap request body and normalizes the mode value. Throws
 * ApiError with a 400 status for malformed or inconsistent payloads.
 */
export function validateRoadmapRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new ApiError(400, "INVALID_ROADMAP_REQUEST", "Provide a completed analysis to generate a learning roadmap.");
  }

  const normalizedBody = {
    ...body,
    mode: typeof body.mode === "string" ? body.mode.trim().toLowerCase() : body.mode
  };
  const parsed = roadmapRequestSchema.safeParse(normalizedBody);

  if (!parsed.success) {
    const issues = parsed.error.issues;
    if (issues.some((issue) => issue.path[0] === "mode")) {
      throw new ApiError(400, "INVALID_ANALYSIS_MODE", 'Select a valid analysis mode: "resume" or "job".');
    }
    const firstIssue = issues[0];
    const path = firstIssue?.path?.join(".") || "request";
    throw new ApiError(
      400,
      "INVALID_ROADMAP_REQUEST",
      `The analysis data is not valid for roadmap generation (${path}).`
    );
  }

  const { mode, analysis } = parsed.data;

  if (analysis.mode && analysis.mode !== mode) {
    throw new ApiError(400, "INVALID_ROADMAP_REQUEST", "The analysis mode does not match the requested roadmap mode.");
  }

  if (mode === "job" && !analysis.job) {
    throw new ApiError(
      400,
      "INVALID_ROADMAP_REQUEST",
      "Job-based roadmap generation requires job requirements from a completed job analysis."
    );
  }

  return { mode, analysis };
}

/**
 * Calls the AI provider with a structured-output schema and validates the
 * roadmap. Makes one repair attempt when the model output is malformed,
 * schema-invalid, or references skills outside the target list.
 */
export async function generateRoadmapWithAI({
  mode,
  targetRole,
  targets,
  signal,
  provider = null,
  onValidated = () => {}
}) {
  const aiProvider = provider ?? createAIProvider();
  const targetKeys = new Set(targets.map((target) => normalizeSkillKey(target.name)));
  const responseSchema = buildRoadmapResponseJsonSchema();
  let retryFeedback = null;

  for (let attempt = 1; attempt <= MAX_ROADMAP_AI_ATTEMPTS; attempt += 1) {
    const { systemPrompt, userPrompt } = buildRoadmapPrompt({ mode, targetRole, targets, retryFeedback });
    const { text, truncated = false } = await aiProvider.generateJSON({
      systemPrompt,
      userPrompt,
      signal,
      responseSchema
    });
    const truncationHint = truncated
      ? " The previous response was cut off because it was too long; return shorter content."
      : "";

    let parsed;

    try {
      const candidate = parseAIJsonResponse(text);
      const validation = roadmapAIResponseSchema.safeParse(candidate);

      if (!validation.success) {
        retryFeedback = `Schema validation failed: ${summarizeIssues(validation.error)}${truncationHint}`;
        continue;
      }

      parsed = validation.data;
    } catch (error) {
      retryFeedback = `The response was not valid JSON (${String(error?.message || "parse error").slice(0, 120)}).${truncationHint}`;
      continue;
    }

    const disallowedSkills = [
      ...new Set(parsed.steps.map((step) => step.skill).filter((name) => !targetKeys.has(normalizeSkillKey(name))))
    ];

    if (disallowedSkills.length > 0) {
      retryFeedback = `Only use skills from the target list. These skills are not in the list: ${disallowedSkills
        .slice(0, 5)
        .join(", ")}.`;
      continue;
    }

    onValidated();
    return { parsed, provider: aiProvider };
  }

  throw new ApiError(
    502,
    "AI_INVALID_RESPONSE",
    "The AI provider returned a roadmap that could not be validated. Please try again.",
    { retryable: true }
  );
}

/**
 * Normalizes validated AI steps into the public roadmap shape: canonical target
 * names, deduplicated skills, phase ordering, sequential order, and capped size.
 */
export function formatRoadmapSteps({ steps, targets }) {
  const targetByKey = new Map(targets.map((target) => [normalizeSkillKey(target.name), target]));
  const seen = new Set();
  const normalized = [];

  steps.forEach((step, index) => {
    const key = normalizeSkillKey(step.skill);
    if (!key || seen.has(key) || !targetByKey.has(key)) return;
    seen.add(key);
    const target = targetByKey.get(key);
    const objectives = [...new Set(step.objectives.map((objective) => objective.trim()).filter(Boolean))];

    normalized.push({
      index,
      skill: target.name,
      priority: step.priority,
      phase: step.phase,
      rationale: step.rationale.trim(),
      objectives,
      project: step.project.trim(),
      estimatedHours: Math.round(step.estimatedHours)
    });
  });

  normalized.sort((a, b) => a.phase - b.phase || a.index - b.index);

  return normalized.slice(0, MAX_ROADMAP_STEPS).map(({ index, ...step }, stepIndex) => ({
    order: stepIndex + 1,
    ...step
  }));
}

/**
 * Orchestrates validation, target derivation, AI generation, and formatting.
 * When the analysis has no gaps, no AI call is made and an empty roadmap with a
 * reason is returned.
 */
export async function processRoadmapGeneration({
  body,
  provider = null,
  signal,
  now = () => new Date()
} = {}) {
  const { mode, analysis } = validateRoadmapRequest(body);
  const { targets, targetRole, reason } = buildRoadmapTargets({ mode, analysis });
  const generatedAt = now().toISOString();

  if (targets.length === 0) {
    return {
      mode,
      targetRole,
      roadmap: [],
      reason,
      meta: {
        provider: null,
        model: null,
        generatedAt
      }
    };
  }

  // Fail fast with a configuration error before calling the provider.
  const aiProvider = provider ?? createAIProvider();
  const { parsed } = await generateRoadmapWithAI({
    mode,
    targetRole,
    targets,
    signal,
    provider: aiProvider
  });
  const roadmap = formatRoadmapSteps({ steps: parsed.steps, targets });

  if (roadmap.length === 0) {
    throw new ApiError(
      502,
      "AI_INVALID_RESPONSE",
      "The AI provider returned a roadmap that could not be validated. Please try again.",
      { retryable: true }
    );
  }

  return {
    mode,
    targetRole,
    roadmap,
    reason: null,
    meta: {
      provider: aiProvider.name,
      model: aiProvider.model,
      generatedAt
    }
  };
}
