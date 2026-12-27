import { SKILL_CATEGORY_MAP } from "../schemas/analysisSchemas.js";

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function normalizeSkill(skill, category) {
  return {
    name: skill.name.trim(),
    category,
    evidence: skill.evidence.trim(),
    evidenceLocation: (skill.evidenceLocation || "").trim(),
    confidence: round(Math.min(1, Math.max(0, skill.confidence)), 2),
    estimatedProficiency: {
      level: skill.proficiencyLevel,
      score: Math.round(Math.min(100, Math.max(0, skill.proficiencyScore))),
      isInference: true
    }
  };
}

function dedupeByLowerName(items, getName) {
  const seen = new Set();
  const result = [];
  for (const item of items) {
    const key = String(getName(item) || "").trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

function hasAnyContent(item) {
  return Object.values(item).some((value) => {
    if (Array.isArray(value)) return value.length > 0;
    return typeof value === "string" && value.trim().length > 0;
  });
}

function normalizeList(values) {
  return values.map((value) => String(value).trim()).filter(Boolean);
}

function normalizeJobSkill(skill) {
  return {
    name: skill.name.trim(),
    category: skill.category,
    evidenceFromJob: (skill.evidenceFromJob || "").trim()
  };
}

export function formatAnalysisResult({ mode, parsed, fileInfo, jobDescription, provider, generatedAt }) {
  const skillsByCategory = {};
  const extractedSkills = [];
  const seenSkillNames = new Set();

  for (const [aiKey, category] of Object.entries(SKILL_CATEGORY_MAP)) {
    const categorySkills = dedupeByLowerName(
      (parsed.resume[aiKey] ?? []).map((skill) => normalizeSkill(skill, category)),
      (skill) => skill.name
    );

    skillsByCategory[aiKey] = categorySkills;

    for (const skill of categorySkills) {
      const key = skill.name.toLowerCase();
      if (seenSkillNames.has(key)) continue;
      seenSkillNames.add(key);
      extractedSkills.push(skill);
    }
  }

  const resume = {
    fileName: fileInfo.fileName,
    fileType: fileInfo.extension,
    extractedSkills,
    skillsByCategory,
    education: (parsed.resume.education ?? []).filter(hasAnyContent),
    experience: (parsed.resume.experience ?? []).filter(hasAnyContent),
    projects: (parsed.resume.projects ?? []).filter(hasAnyContent),
    certifications: (parsed.resume.certifications ?? []).filter((item) => item.name)
  };

  let job = null;

  if (jobDescription && parsed.job) {
    const requiredSkills = dedupeByLowerName(parsed.job.requiredSkills, (skill) => skill.name).map(normalizeJobSkill);
    const requiredNames = new Set(requiredSkills.map((skill) => skill.name.toLowerCase()));
    const preferredSkills = dedupeByLowerName(parsed.job.preferredSkills, (skill) => skill.name)
      .map(normalizeJobSkill)
      .filter((skill) => !requiredNames.has(skill.name.toLowerCase()));

    job = {
      title: parsed.job.title.trim(),
      description: jobDescription,
      requiredSkills,
      preferredSkills,
      experienceRequirements: normalizeList(parsed.job.experienceRequirements),
      educationRequirements: normalizeList(parsed.job.educationRequirements),
      responsibilities: normalizeList(parsed.job.responsibilities),
      qualifications: normalizeList(parsed.job.qualifications)
    };
  }

  return {
    mode,
    resume,
    job,
    analysisStatus: "completed",
    meta: {
      provider: provider?.name ?? "unknown",
      model: provider?.model ?? null,
      generatedAt: generatedAt ?? new Date().toISOString(),
      proficiencyEstimatesAreInferences: true
    }
  };
}
