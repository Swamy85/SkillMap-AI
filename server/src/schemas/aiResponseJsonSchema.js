// Compact JSON Schema passed to providers that support structured outputs
// (Ollama's `format` field). Small models generate a fixed amount of JSON per
// field, so the grammar uses one flat `resume.skills` array (with a category)
// instead of seven duplicated skill arrays, and caps every array/string. The
// zod schema remains the source of truth for semantic validation, and
// normalizeAIResponse maps this compact shape back to the public legacy shape
// (and still accepts legacy-shaped responses).
import {
  MAX_AI_JOB_PREFERRED_SKILLS,
  MAX_AI_JOB_REQUIRED_SKILLS,
  MAX_AI_LIST_ITEMS,
  MAX_AI_RESUME_SKILLS,
  MAX_AI_RESUME_SKILLS_WITH_JOB
} from "../config/analysisConfig.js";

export const AI_SKILL_CATEGORIES = Object.freeze([
  "technical",
  "programming-language",
  "framework",
  "database",
  "cloud",
  "tool",
  "soft-skill"
]);

const boundedString = (maxLength) => ({ type: "string", maxLength });

const boundedStringArray = (maxItems, maxLength) => ({
  type: "array",
  maxItems,
  items: { type: "string", maxLength }
});

const defs = {
  resumeSkill: {
    type: "object",
    properties: {
      name: boundedString(36),
      category: { type: "string", enum: [...AI_SKILL_CATEGORIES] },
      evidence: boundedString(72),
      evidenceLocation: boundedString(16),
      confidencePercent: { type: "integer", minimum: 0, maximum: 100 },
      proficiencyLevel: {
        type: "string",
        enum: ["beginner", "intermediate", "advanced", "expert", "unknown"]
      },
      proficiencyScore: { type: "integer", minimum: 0, maximum: 100 }
    },
    required: [
      "name",
      "category",
      "evidence",
      "evidenceLocation",
      "confidencePercent",
      "proficiencyLevel",
      "proficiencyScore"
    ],
    additionalProperties: false
  },
  jobSkill: {
    type: "object",
    properties: {
      name: boundedString(48),
      category: { type: "string", enum: [...AI_SKILL_CATEGORIES] },
      evidenceFromJob: boundedString(120)
    },
    required: ["name", "category", "evidenceFromJob"],
    additionalProperties: false
  },
  education: {
    type: "object",
    properties: {
      institution: boundedString(48),
      degree: boundedString(32),
      fieldOfStudy: boundedString(36),
      startDate: boundedString(16),
      endDate: boundedString(16)
    },
    required: ["institution", "degree", "fieldOfStudy", "startDate", "endDate"],
    additionalProperties: false
  },
  experience: {
    type: "object",
    properties: {
      company: boundedString(40),
      jobTitle: boundedString(36),
      location: boundedString(24),
      startDate: boundedString(16),
      endDate: boundedString(16),
      highlights: boundedStringArray(1, 72)
    },
    required: ["company", "jobTitle", "location", "startDate", "endDate", "highlights"],
    additionalProperties: false
  },
  project: {
    type: "object",
    properties: {
      name: boundedString(36),
      description: boundedString(72),
      technologies: boundedStringArray(3, 20)
    },
    required: ["name", "description", "technologies"],
    additionalProperties: false
  },
  certification: {
    type: "object",
    properties: {
      name: boundedString(48),
      issuer: boundedString(28),
      issueDate: boundedString(16)
    },
    required: ["name", "issuer", "issueDate"],
    additionalProperties: false
  },
  job: {
    type: "object",
    properties: {
      title: boundedString(80),
      requiredSkills: {
        type: "array",
        maxItems: MAX_AI_JOB_REQUIRED_SKILLS,
        items: { $ref: "#/$defs/jobSkill" }
      },
      preferredSkills: {
        type: "array",
        maxItems: MAX_AI_JOB_PREFERRED_SKILLS,
        items: { $ref: "#/$defs/jobSkill" }
      },
      // Room for one complete, concise sentence per requirement so items are
      // not cut off mid-word by the schema's maxLength.
      experienceRequirements: boundedStringArray(MAX_AI_LIST_ITEMS, 160),
      educationRequirements: boundedStringArray(MAX_AI_LIST_ITEMS, 160),
      responsibilities: boundedStringArray(MAX_AI_LIST_ITEMS, 160),
      qualifications: boundedStringArray(MAX_AI_LIST_ITEMS, 160)
    },
    required: [
      "title",
      "requiredSkills",
      "preferredSkills",
      "experienceRequirements",
      "educationRequirements",
      "responsibilities",
      "qualifications"
    ],
    additionalProperties: false
  }
};

export function buildAIResponseJsonSchema({ includeJob = false } = {}) {
  const resumeProperties = {
    skills: {
      type: "array",
      maxItems: includeJob ? MAX_AI_RESUME_SKILLS_WITH_JOB : MAX_AI_RESUME_SKILLS,
      items: { $ref: "#/$defs/resumeSkill" }
    },
    education: {
      type: "array",
      maxItems: 1,
      items: { $ref: "#/$defs/education" }
    },
    experience: {
      type: "array",
      maxItems: 1,
      items: { $ref: "#/$defs/experience" }
    },
    projects: {
      type: "array",
      maxItems: 1,
      items: { $ref: "#/$defs/project" }
    },
    certifications: {
      type: "array",
      maxItems: 1,
      items: { $ref: "#/$defs/certification" }
    }
  };

  return {
    $defs: defs,
    type: "object",
    properties: {
      resume: {
        type: "object",
        properties: resumeProperties,
        required: Object.keys(resumeProperties),
        additionalProperties: false
      },
      // When no job description is provided the grammar only allows null, so
      // the model cannot invent a job section. When one is provided the job
      // object is required.
      job: includeJob ? { $ref: "#/$defs/job" } : { type: "null" }
    },
    required: ["resume", "job"],
    additionalProperties: false
  };
}
