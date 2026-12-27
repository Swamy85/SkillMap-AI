import { z } from "zod";

// Maps the AI response array keys to the canonical category name exposed by the
// API. The category is derived from the array key rather than trusting a
// model-provided category for every resume skill.
export const SKILL_CATEGORY_MAP = Object.freeze({
  technicalSkills: "technical",
  programmingLanguages: "programming-language",
  frameworks: "framework",
  databases: "database",
  cloudTechnologies: "cloud",
  developmentTools: "tool",
  softSkills: "soft-skill"
});

const SKILL_CATEGORIES = Object.values(SKILL_CATEGORY_MAP);

const CATEGORY_ALIASES = Object.freeze({
  technical: "technical",
  "technical skill": "technical",
  "technical skills": "technical",
  "programming-language": "programming-language",
  "programming language": "programming-language",
  "programming languages": "programming-language",
  programming: "programming-language",
  languages: "programming-language",
  framework: "framework",
  frameworks: "framework",
  library: "framework",
  libraries: "framework",
  database: "database",
  databases: "database",
  cloud: "cloud",
  "cloud technology": "cloud",
  "cloud technologies": "cloud",
  tool: "tool",
  tools: "tool",
  "development tool": "tool",
  "development tools": "tool",
  "soft-skill": "soft-skill",
  "soft skill": "soft-skill",
  "soft skills": "soft-skill",
  softskills: "soft-skill"
});

function normalizeCategoryToken(value) {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toLowerCase().replace(/_/g, "-");
  return CATEGORY_ALIASES[normalized] ?? normalized;
}

function toFiniteNumber(value) {
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    const cleaned = value.replace(/%/g, "").trim();
    if (cleaned !== "") return Number(cleaned);
  }
  return value;
}

const confidenceSchema = z.preprocess((value) => {
  const number = toFiniteNumber(value);
  if (typeof number !== "number" || !Number.isFinite(number)) return value;
  // Accept a 0-100 percentage from the model and normalize it to 0-1.
  return number > 1 && number <= 100 ? number / 100 : number;
}, z.number().min(0).max(1));

const proficiencyLevelSchema = z.preprocess((value) => {
  if (typeof value !== "string") return value;
  const normalized = value.trim().toLowerCase();
  const aliases = {
    basic: "beginner",
    novice: "beginner",
    limited: "beginner",
    elementary: "beginner",
    "entry level": "beginner",
    "entry-level": "beginner",
    proficient: "intermediate",
    moderate: "intermediate",
    "mid level": "intermediate",
    "mid-level": "intermediate",
    strong: "advanced",
    advanced: "advanced",
    intermediate: "intermediate",
    beginner: "beginner",
    expert: "expert",
    unknown: "unknown"
  };
  return aliases[normalized] ?? normalized;
}, z.enum(["beginner", "intermediate", "advanced", "expert", "unknown"]));

const proficiencyScoreSchema = z.preprocess(toFiniteNumber, z.number().min(0).max(100));

const optionalText = (maxLength = 200) =>
  z.preprocess(
    (value) => (value === null || value === undefined ? "" : typeof value === "string" ? value : String(value)),
    z.string().trim().max(maxLength)
  );

const textArray = (itemMaxLength = 500, maxItems = 20) =>
  z
    .preprocess((value) => (value === null || value === undefined ? [] : value), z.array(optionalText(itemMaxLength)).max(maxItems))
    .transform((items) => items.filter((item) => item.length > 0));

const aiSkillSchema = z.object({
  name: z.string().trim().min(1).max(120),
  evidence: z.string().trim().min(1).max(1500),
  evidenceLocation: optionalText(300),
  confidence: confidenceSchema,
  proficiencyLevel: proficiencyLevelSchema,
  proficiencyScore: proficiencyScoreSchema
});

const asArray = (schema, maxItems = 100) =>
  z.preprocess(
    (value) => (value === null || value === undefined ? [] : value),
    z.array(schema).max(maxItems)
  );

const aiSkillListSchema = asArray(aiSkillSchema, 60);

const educationItemSchema = z.object({
  institution: optionalText(200),
  degree: optionalText(200),
  fieldOfStudy: optionalText(200),
  startDate: optionalText(60),
  endDate: optionalText(60),
  details: optionalText(600)
});

const experienceItemSchema = z.object({
  company: optionalText(200),
  jobTitle: optionalText(200),
  location: optionalText(200),
  startDate: optionalText(60),
  endDate: optionalText(60),
  highlights: textArray(500, 12)
});

const projectItemSchema = z.object({
  name: optionalText(200),
  description: optionalText(1000),
  technologies: textArray(100, 25),
  highlights: textArray(500, 12)
});

const certificationItemSchema = z.object({
  name: optionalText(200),
  issuer: optionalText(200),
  issueDate: optionalText(60),
  credentialId: optionalText(120)
});

const RESUME_SKILL_KEYS = Object.keys(SKILL_CATEGORY_MAP);

const aiResumeSchema = z
  .object({
    technicalSkills: aiSkillListSchema,
    programmingLanguages: aiSkillListSchema,
    frameworks: aiSkillListSchema,
    databases: aiSkillListSchema,
    cloudTechnologies: aiSkillListSchema,
    developmentTools: aiSkillListSchema,
    softSkills: aiSkillListSchema,
    education: asArray(educationItemSchema, 10),
    experience: asArray(experienceItemSchema, 15),
    projects: asArray(projectItemSchema, 15),
    certifications: asArray(certificationItemSchema, 15)
  })
  // An "analysis" with no skills at all is treated as a failed extraction so
  // the user gets a clear retryable error instead of an empty dashboard.
  .refine((resume) => RESUME_SKILL_KEYS.some((key) => resume[key].length > 0), {
    message: "At least one resume skill is required."
  });

const jobSkillSchema = z.object({
  name: z.string().trim().min(1).max(120),
  category: z.preprocess(normalizeCategoryToken, z.enum(SKILL_CATEGORIES)),
  evidenceFromJob: optionalText(500)
});

const aiJobSchema = z.object({
  title: z.string().trim().min(1).max(200),
  requiredSkills: asArray(jobSkillSchema, 60),
  preferredSkills: asArray(jobSkillSchema, 60),
  experienceRequirements: textArray(500, 15),
  educationRequirements: textArray(500, 10),
  responsibilities: textArray(600, 20),
  qualifications: textArray(600, 20)
});

export const aiAnalysisResponseSchema = z.object({
  resume: aiResumeSchema,
  job: z.preprocess((value) => (value === null || value === undefined ? null : value), aiJobSchema.nullable())
});

const SKILL_KEY_BY_CATEGORY = Object.freeze(
  Object.fromEntries(Object.entries(SKILL_CATEGORY_MAP).map(([key, category]) => [category, key]))
);

function normalizeCompactSkill(skill) {
  const confidencePercent = typeof skill.confidencePercent === "string" ? toFiniteNumber(skill.confidencePercent) : skill.confidencePercent;
  const confidence =
    typeof confidencePercent === "number" && Number.isFinite(confidencePercent)
      ? confidencePercent / 100
      : skill.confidence;

  return {
    name: skill.name,
    evidence: skill.evidence,
    evidenceLocation: skill.evidenceLocation,
    confidence,
    proficiencyLevel: skill.proficiencyLevel,
    proficiencyScore: skill.proficiencyScore
  };
}

/**
 * Accepts both the compact AI response shape (`resume.skills` with a
 * category per skill, used to keep local model generation fast) and the legacy
 * seven-array shape (`resume.technicalSkills`, ...). Compact skills are grouped
 * into the legacy arrays so the API response and the rest of the pipeline keep
 * their existing shape. Unknown/missing categories fall back to "technical",
 * and duplicate skill names are dropped case-insensitively.
 */
export function normalizeAIResponse(candidate) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) return candidate;
  const resume = candidate.resume;
  if (!resume || typeof resume !== "object" || Array.isArray(resume)) return candidate;

  // Legacy-shaped responses already use the seven category arrays. A malformed
  // non-array `skills` value is left untouched so validation reports it.
  if (!Array.isArray(resume.skills)) return candidate;

  const grouped = Object.fromEntries(Object.keys(SKILL_CATEGORY_MAP).map((key) => [key, []]));
  const seenNames = new Set();

  for (const skill of resume.skills) {
    if (!skill || typeof skill !== "object" || Array.isArray(skill)) continue;
    const categoryToken = normalizeCategoryToken(skill.category);
    const skillKey = SKILL_KEY_BY_CATEGORY[categoryToken] ?? "technicalSkills";
    const normalized = normalizeCompactSkill(skill);
    const nameKey = typeof normalized.name === "string" ? normalized.name.trim().toLowerCase() : "";
    if (nameKey && seenNames.has(nameKey)) continue;
    if (nameKey) seenNames.add(nameKey);
    grouped[skillKey].push(normalized);
  }

  const {
    skills: _compactSkills,
    education = [],
    experience = [],
    projects = [],
    certifications = [],
    ...rest
  } = resume;

  return {
    ...candidate,
    resume: {
      ...rest,
      ...grouped,
      education: Array.isArray(education)
        ? education.map((item) =>
            item && typeof item === "object" && !Array.isArray(item) ? { details: "", ...item } : item
          )
        : education,
      experience: Array.isArray(experience)
        ? experience.map((item) =>
            item && typeof item === "object" && !Array.isArray(item) ? { location: "", highlights: [], ...item } : item
          )
        : experience,
      projects: Array.isArray(projects)
        ? projects.map((item) =>
            item && typeof item === "object" && !Array.isArray(item) ? { highlights: [], ...item } : item
          )
        : projects,
      certifications: Array.isArray(certifications)
        ? certifications.map((item) =>
            item && typeof item === "object" && !Array.isArray(item) ? { credentialId: "", ...item } : item
          )
        : certifications
    }
  };
}
