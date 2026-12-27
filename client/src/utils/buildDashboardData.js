// Presentation helpers that derive dashboard view data from a real backend
// analysis response. Nothing here invents skills or values: every number is
// computed from extracted skills and job requirements returned by the API.

export const SKILL_RADAR_AXES = ["Programming", "Frontend", "Backend", "Database", "Cloud", "Tools"];

const FRONTEND_PATTERN =
  /\b(react|react native|angular|vue|svelte|next\.?js|nuxt|html|css|sass|scss|tailwind|bootstrap|redux|vite|webpack|jest|testing library|accessibility|a11y|responsive|frontend|front-end|ui|ux|figma|storybook)\b/i;
const BACKEND_PATTERN =
  /\b(node\.?js|express|nestjs|django|flask|fastapi|spring|spring boot|\.net|asp\.net|laravel|rails|ruby on rails|php|rest|restful|graphql|api|apis|microservices|backend|back-end|authentication|authorization|message queue|redis|kafka|rabbitmq)\b/i;

function normalizeSkillKey(name) {
  const compact = String(name ?? "")
    .toLowerCase()
    .replace(/[\s._\-/]+/g, "");
  // Treat "React.js" / "ReactJS" and "React" as the same skill for matching.
  return compact.length > 3 && compact.endsWith("js") ? compact.slice(0, -2) : compact;
}

function getScore(skill) {
  const score = Number(skill?.estimatedProficiency?.score);
  return Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : 0;
}

function average(values) {
  if (!values.length) return 0;
  return Math.round(values.reduce((total, value) => total + value, 0) / values.length);
}

function getAxisForSkill(skill) {
  const name = String(skill?.name ?? "");

  if (FRONTEND_PATTERN.test(name)) return "Frontend";
  if (BACKEND_PATTERN.test(name)) return "Backend";

  switch (skill?.category) {
    case "programming-language":
      return "Programming";
    case "database":
      return "Database";
    case "cloud":
      return "Cloud";
    case "tool":
      return "Tools";
    default:
      // Unmatched frameworks/technical skills are not forced onto an axis.
      return null;
  }
}

function collectResumeSkills(resume) {
  const byKey = new Map();

  for (const skill of resume?.extractedSkills ?? []) {
    if (!skill || typeof skill.name !== "string" || !skill.name.trim()) continue;
    const key = normalizeSkillKey(skill.name);
    if (!key) continue;
    const existing = byKey.get(key);
    if (!existing || getScore(skill) > getScore(existing)) byKey.set(key, skill);
  }

  return [...byKey.values()];
}

function dedupeJobSkills(skills) {
  const seen = new Set();
  const result = [];

  for (const skill of skills ?? []) {
    if (!skill || typeof skill.name !== "string" || !skill.name.trim()) continue;
    const key = normalizeSkillKey(skill.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(skill);
  }

  return result;
}

function buildResumeMode(skills) {
  const sorted = [...skills].sort((a, b) => getScore(b) - getScore(a));
  const strong = sorted.filter((skill) => getScore(skill) >= 60 && Number(skill.confidence ?? 0) >= 0.5);
  const strengthSource = strong.length > 0 ? strong : sorted.slice(0, 3);
  const strengthKeys = new Set(strengthSource.map((skill) => normalizeSkillKey(skill.name)));
  const growthSource = sorted.filter(
    (skill) =>
      !strengthKeys.has(normalizeSkillKey(skill.name)) &&
      (getScore(skill) < 60 || skill.estimatedProficiency?.level === "unknown")
  );

  const strengths = strengthSource.slice(0, 6).map((skill) => skill.name);
  const improvement = growthSource.slice(0, 6).map((skill) => skill.name);
  const skillOverview = sorted.slice(0, 6).map((skill) => ({ name: skill.name, value: getScore(skill) }));
  const candidateSeries = SKILL_RADAR_AXES.map((axis) =>
    average(skills.filter((skill) => getAxisForSkill(skill) === axis).map(getScore))
  );

  return {
    mode: "resume",
    targetRole: null,
    skillMatch: null,
    matchedCount: null,
    improvementCount: improvement.length,
    missingCount: null,
    candidateSeries,
    requirementSeries: null,
    skillOverview,
    categories: {
      strengths,
      improvement,
      missing: []
    },
    roadmap: []
  };
}

function buildJobMode(analysis, skills) {
  const job = analysis.job;
  const resumeByKey = new Map(skills.map((skill) => [normalizeSkillKey(skill.name), skill]));
  const requiredSkills = dedupeJobSkills(job?.requiredSkills);
  const preferredSkills = dedupeJobSkills(job?.preferredSkills);
  const requiredKeys = new Set(requiredSkills.map((skill) => normalizeSkillKey(skill.name)));

  const matchedRequired = requiredSkills.filter((skill) => resumeByKey.has(normalizeSkillKey(skill.name)));
  const missingRequired = requiredSkills.filter((skill) => !resumeByKey.has(normalizeSkillKey(skill.name)));
  const missingPreferred = preferredSkills.filter(
    (skill) => !resumeByKey.has(normalizeSkillKey(skill.name)) && !requiredKeys.has(normalizeSkillKey(skill.name))
  );
  const lowProficiencyMatches = matchedRequired.filter((skill) => {
    const resumeSkill = resumeByKey.get(normalizeSkillKey(skill.name));
    const level = resumeSkill?.estimatedProficiency?.level;
    return getScore(resumeSkill) < 60 || level === "beginner" || level === "unknown";
  });

  const improvementNames = [];
  const seenImprovement = new Set();
  for (const skill of [...lowProficiencyMatches, ...missingPreferred]) {
    const key = normalizeSkillKey(skill.name);
    if (!key || seenImprovement.has(key)) continue;
    seenImprovement.add(key);
    improvementNames.push(skill.name);
  }

  const matched = matchedRequired.map((skill) => skill.name);
  const missing = missingRequired.map((skill) => skill.name);
  const skillMatch = requiredSkills.length > 0 ? Math.round((matchedRequired.length / requiredSkills.length) * 100) : null;

  const demandCounts = SKILL_RADAR_AXES.map(
    (axis) => requiredSkills.filter((skill) => getAxisForSkill(skill) === axis).length
  );
  const maxDemand = Math.max(0, ...demandCounts);
  const requirementSeries = maxDemand > 0 ? demandCounts.map((count) => Math.round((count / maxDemand) * 100)) : null;
  const candidateSeries = SKILL_RADAR_AXES.map((axis) =>
    average(skills.filter((skill) => getAxisForSkill(skill) === axis).map(getScore))
  );
  const skillOverview = [...skills]
    .sort((a, b) => getScore(b) - getScore(a))
    .slice(0, 6)
    .map((skill) => ({ name: skill.name, value: getScore(skill) }));

  return {
    mode: "job",
    targetRole: job?.title || null,
    skillMatch,
    matchedCount: matchedRequired.length,
    improvementCount: improvementNames.length,
    missingCount: missingRequired.length,
    candidateSeries,
    requirementSeries,
    skillOverview,
    categories: {
      matched,
      improvement: improvementNames,
      missing
    },
    roadmap: []
  };
}

export function buildDashboardData(analysis) {
  const mode = analysis?.mode === "job" ? "job" : "resume";
  const skills = collectResumeSkills(analysis?.resume);
  const base = mode === "job" ? buildJobMode(analysis, skills) : buildResumeMode(skills);
  return { ...base, extractedSkills: skills };
}
