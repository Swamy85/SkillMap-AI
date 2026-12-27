import { MAX_ROADMAP_TARGETS } from "../config/analysisConfig.js";

const LOW_PROFICIENCY_SCORE = 60;

/**
 * Mirrors the client's skill-name normalization (React.js / ReactJS / React,
 * Node.js / Node, etc.) so resume and job skills are compared consistently.
 */
export function normalizeSkillKey(name) {
  const compact = String(name ?? "")
    .toLowerCase()
    .replace(/[\s._\-/]+/g, "");
  return compact.length > 3 && compact.endsWith("js") ? compact.slice(0, -2) : compact;
}

function scoreOf(skill) {
  const score = Number(skill?.estimatedProficiency?.score);
  return Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : 0;
}

function confidenceOf(skill) {
  const confidence = Number(skill?.confidence);
  return Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0;
}

function levelOf(skill) {
  return skill?.estimatedProficiency?.level || "unknown";
}

function collectResumeSkills(resume) {
  const byKey = new Map();

  for (const skill of resume?.extractedSkills ?? []) {
    if (!skill || typeof skill.name !== "string" || !skill.name.trim()) continue;
    const key = normalizeSkillKey(skill.name);
    if (!key) continue;
    const existing = byKey.get(key);
    if (!existing || scoreOf(skill) > scoreOf(existing)) byKey.set(key, skill);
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

function lowProficiencyPriority(score, level) {
  return score < 30 || level === "unknown" ? "high" : "medium";
}

/**
 * Derives the skills a roadmap should target from a completed analysis. The
 * order is meaningful: required gaps come before nice-to-have gaps, and the
 * list is capped so local models produce a focused roadmap quickly.
 */
export function buildRoadmapTargets({ mode, analysis }) {
  const resumeSkills = collectResumeSkills(analysis?.resume);
  const job = analysis?.job ?? null;
  const targetRole = mode === "job" ? job?.title?.trim() || null : null;
  const targets = [];
  const seen = new Set();

  const addTarget = (target) => {
    const key = normalizeSkillKey(target.name);
    if (!key || seen.has(key) || targets.length >= MAX_ROADMAP_TARGETS) return;
    seen.add(key);
    targets.push(target);
  };

  if (mode === "resume") {
    const sorted = [...resumeSkills].sort((a, b) => scoreOf(b) - scoreOf(a));
    const strong = sorted.filter((skill) => scoreOf(skill) >= LOW_PROFICIENCY_SCORE && confidenceOf(skill) >= 0.5);
    const strengthSource = strong.length > 0 ? strong : sorted.slice(0, 3);
    const strengthKeys = new Set(strengthSource.map((skill) => normalizeSkillKey(skill.name)));

    for (const skill of sorted) {
      if (strengthKeys.has(normalizeSkillKey(skill.name))) continue;
      const score = scoreOf(skill);
      const level = levelOf(skill);
      if (score < LOW_PROFICIENCY_SCORE || level === "unknown") {
        addTarget({
          name: skill.name.trim(),
          category: skill.category || "",
          reason: "low_proficiency",
          priority: lowProficiencyPriority(score, level),
          required: false,
          currentLevel: level,
          currentScore: score
        });
      }
    }
  } else {
    const required = dedupeJobSkills(job?.requiredSkills);
    const requiredKeys = new Set(required.map((skill) => normalizeSkillKey(skill.name)));
    const preferred = dedupeJobSkills(job?.preferredSkills).filter(
      (skill) => !requiredKeys.has(normalizeSkillKey(skill.name))
    );
    const resumeByKey = new Map(resumeSkills.map((skill) => [normalizeSkillKey(skill.name), skill]));

    // Missing required skills are the highest priority gaps and come first.
    for (const skill of required) {
      if (resumeByKey.has(normalizeSkillKey(skill.name))) continue;
      addTarget({
        name: skill.name.trim(),
        category: skill.category || "",
        reason: "missing_required",
        priority: "high",
        required: true,
        currentLevel: null,
        currentScore: 0
      });
    }

    // Then required skills the candidate has, but at a low proficiency.
    for (const skill of required) {
      const existing = resumeByKey.get(normalizeSkillKey(skill.name));
      if (!existing) continue;

      const score = scoreOf(existing);
      const level = levelOf(existing);
      if (score < LOW_PROFICIENCY_SCORE || level === "beginner" || level === "unknown") {
        addTarget({
          name: skill.name.trim(),
          category: skill.category || existing.category || "",
          reason: "low_proficiency_required",
          priority: lowProficiencyPriority(score, level),
          required: true,
          currentLevel: level,
          currentScore: score
        });
      }
    }

    for (const skill of preferred) {
      if (resumeByKey.has(normalizeSkillKey(skill.name))) continue;
      addTarget({
        name: skill.name.trim(),
        category: skill.category || "",
        reason: "missing_preferred",
        priority: "low",
        required: false,
        currentLevel: null,
        currentScore: 0
      });
    }
  }

  const reason = targets.length > 0 ? null : resumeSkills.length === 0 && mode === "resume" ? "no_skills" : "no_gaps";

  return { targets, targetRole, reason };
}
