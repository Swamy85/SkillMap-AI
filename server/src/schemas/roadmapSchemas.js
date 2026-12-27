import { z } from "zod";
import { MAX_ROADMAP_OBJECTIVES, MAX_ROADMAP_STEPS, MAX_ROADMAP_TARGETS } from "../config/analysisConfig.js";

// ---------------------------------------------------------------------------
// Incoming request schema: a completed analysis (or the subset needed for
// roadmap planning). Unknown fields are stripped; malformed data is rejected
// instead of producing a roadmap from incomplete information.
// ---------------------------------------------------------------------------

const resumeSkillInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.string().trim().max(60).optional().default(""),
  confidence: z.number().min(0).max(1).optional().default(0),
  estimatedProficiency: z
    .object({
      level: z.string().trim().max(30).optional().default("unknown"),
      score: z.number().min(0).max(100).optional().default(0)
    })
    .optional()
    .default({ level: "unknown", score: 0 })
});

const jobSkillInputSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.string().trim().max(60).optional().default("")
});

const roadmapAnalysisSchema = z.object({
  mode: z.enum(["resume", "job"]).optional(),
  resume: z.object({
    extractedSkills: z.array(resumeSkillInputSchema).max(200)
  }),
  job: z
    .object({
      title: z.string().trim().max(200).optional().default(""),
      requiredSkills: z.array(jobSkillInputSchema).max(100).optional().default([]),
      preferredSkills: z.array(jobSkillInputSchema).max(100).optional().default([])
    })
    .nullable()
    .optional()
});

export const roadmapRequestSchema = z.object({
  mode: z.enum(["resume", "job"]),
  analysis: roadmapAnalysisSchema
});

// ---------------------------------------------------------------------------
// AI response schema
// ---------------------------------------------------------------------------

function toFiniteNumber(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const cleaned = value.trim().replace(/%$/, "");
    if (cleaned !== "") {
      const parsed = Number(cleaned);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return value;
}

function normalizePriorityToken(value) {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toLowerCase();
  const aliases = {
    high: "high",
    urgent: "high",
    critical: "high",
    medium: "medium",
    moderate: "medium",
    normal: "medium",
    low: "low",
    next: "low",
    optional: "low"
  };
  return aliases[normalized] ?? normalized;
}

function normalizePhaseNumber(value) {
  const number = toFiniteNumber(value);
  return typeof number === "number" && Number.isFinite(number) ? Math.round(number) : value;
}

// Trim and deduplicate objectives before enforcing the count cap so a model
// that repeats an objective (or emits both "Learn X" and " Learn X ") is not
// rejected for exceeding the two-objective target.
function normalizeObjectivesInput(value) {
  if (value === null || value === undefined) return [];
  if (!Array.isArray(value)) return value;

  const seen = new Set();
  const result = [];
  for (const entry of value) {
    if (typeof entry !== "string") {
      result.push(entry);
      continue;
    }
    const trimmed = entry.trim();
    if (!trimmed) continue;
    if (seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }
  return result;
}

const roadmapStepSchema = z.object({
  skill: z.string().trim().min(1).max(120),
  priority: z.preprocess(normalizePriorityToken, z.enum(["high", "medium", "low"])),
  phase: z.preprocess(normalizePhaseNumber, z.number().int().min(1).max(4)),
  rationale: z.string().trim().min(1).max(800),
  objectives: z.preprocess(
    normalizeObjectivesInput,
    z.array(z.string().min(1).max(300)).min(1).max(MAX_ROADMAP_OBJECTIVES)
  ),
  project: z.string().trim().min(1).max(500),
  estimatedHours: z.preprocess((value) => {
    const number = toFiniteNumber(value);
    return typeof number === "number" && Number.isFinite(number) ? Math.round(number) : number;
  }, z.number().int().min(4).max(40))
});

export const roadmapAIResponseSchema = z.object({
  steps: z.preprocess(
    (value) => (value === null || value === undefined ? [] : value),
    z.array(roadmapStepSchema).min(1).max(12)
  )
});

/**
 * JSON Schema passed to Ollama's structured output `format` field. It mirrors
 * roadmapAIResponseSchema so the model cannot emit loose strings or unknown
 * priority/phase values.
 */
export function buildRoadmapResponseJsonSchema() {
  return {
    type: "object",
    properties: {
      steps: {
        type: "array",
        maxItems: MAX_ROADMAP_STEPS,
        items: {
          type: "object",
          properties: {
            skill: { type: "string", maxLength: 60 },
            priority: { type: "string", enum: ["high", "medium", "low"] },
            phase: { type: "integer", enum: [1, 2, 3, 4] },
            rationale: { type: "string", maxLength: 160 },
            objectives: {
              type: "array",
              maxItems: MAX_ROADMAP_OBJECTIVES,
              items: { type: "string", maxLength: 110 }
            },
            project: { type: "string", maxLength: 120 },
            estimatedHours: { type: "integer", minimum: 4, maximum: 40 }
          },
          required: ["skill", "priority", "phase", "rationale", "objectives", "project", "estimatedHours"],
          additionalProperties: false
        }
      }
    },
    required: ["steps"],
    additionalProperties: false
  };
}

// Re-exported for tests/documentation.
export const ROADMAP_LIMITS = Object.freeze({
  maxTargets: MAX_ROADMAP_TARGETS,
  maxObjectives: MAX_ROADMAP_OBJECTIVES
});
