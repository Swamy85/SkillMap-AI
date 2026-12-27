import { MAX_ROADMAP_STEPS } from "../../config/analysisConfig.js";

const SYSTEM_PROMPT = `You are SkillMap-AI's learning roadmap planner. You turn a skills analysis into a short, practical learning roadmap and always respond with valid JSON.

RULES
- Only create steps for skills in the provided target list. Use the exact skill name from the list. Never add other skills.
- Create one separate step for every target skill in the provided list. Do not skip target skills and do not merge two targets into one step.
- Do not invent experience, education, certifications, or resources for the candidate.
- Order steps from foundations to applied practice. Use phase 1 for foundations, 2 for core practice, 3 for an applied project, and 4 for advanced or portfolio work.
- Use the suggested priority provided for each target exactly ("high", "medium", or "low").
- Each step needs: a one-sentence rationale that references the candidate's gap, 2 concrete learning objectives, one specific hands-on project, and a realistic estimatedHours integer between 4 and 40.
- Return at most ${MAX_ROADMAP_STEPS} steps, one per target. Keep every string short (15 words or fewer).
- Return only one compact JSON object matching the requested structure, on one line with no extra whitespace. No markdown fences, no explanations, no extra text.`;

function describeTarget(target, index) {
  const parts = [`${index + 1}. ${target.name}`, `reason: ${target.reason.replaceAll("_", " ")}`];

  if (typeof target.currentScore === "number" && target.currentScore > 0) {
    parts.push(`current level: ${target.currentLevel || "unknown"} (${target.currentScore}/100)`);
  }

  parts.push(`suggested priority: ${target.priority}`);
  return parts.join(" | ");
}

function responseShape(targets) {
  const exampleSkill = targets[0]?.name || "Skill name";
  const examplePriority = targets[0]?.priority || "high";
  return `{
  "steps": [
    {
      "skill": ${JSON.stringify(exampleSkill)},
      "priority": ${JSON.stringify(examplePriority)},
      "phase": 1,
      "rationale": "Brief reason naming the candidate's gap",
      "objectives": ["Concrete learning objective", "Concrete practice objective"],
      "project": "Specific hands-on project",
      "estimatedHours": 10
    }
  ]
}`;
}

export function buildRoadmapPrompt({ mode, targetRole = null, targets, retryFeedback = null }) {
  const modeLabel = mode === "job" ? "job-based" : "resume";
  const targetNames = targets.map((target) => target.name).join(", ");
  const sections = [
    `Create a learning roadmap for this ${modeLabel} analysis.`,
    `Target role: ${targetRole || "Not specified"}`,
    `Target skills (only these may appear in the roadmap):\n${targets.map(describeTarget).join("\n")}`,
    `Return exactly ${targets.length} steps: one step for each target skill (${targetNames}). Do not return fewer steps.`,
    `Return one JSON object in this shape (priority must match the suggested priority for each skill):\n${responseShape(targets)}`
  ];

  if (retryFeedback) {
    sections.push(
      `Your previous answer was rejected for this reason: ${String(retryFeedback).slice(0, 600)}\nReturn a corrected JSON object only.`
    );
  }

  return {
    systemPrompt: SYSTEM_PROMPT,
    userPrompt: sections.join("\n\n")
  };
}
