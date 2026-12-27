import test from "node:test";
import assert from "node:assert/strict";
import { aiAnalysisResponseSchema, normalizeAIResponse } from "../src/schemas/analysisSchemas.js";
import { createCompactAIResponse, createValidAIResponse } from "./helpers/fixtures.js";

test("normalizeAIResponse maps compact skills, normalizes categories, and drops duplicates", () => {
  const compact = createCompactAIResponse({ job: false });
  compact.resume.certifications.push({ name: "AWS Certified Cloud Practitioner", issuer: "AWS", issueDate: "2023" });
  compact.resume.skills.push(
    {
      name: "Docker",
      category: "Cloud",
      evidence: "Skills: Docker",
      evidenceLocation: "Skills",
      confidencePercent: 40,
      proficiencyLevel: "beginner",
      proficiencyScore: 25
    },
    {
      name: "Communication",
      category: "not-a-real-category",
      evidence: "Mentored one intern",
      evidenceLocation: "Experience",
      confidencePercent: 70,
      proficiencyLevel: "intermediate",
      proficiencyScore: 55
    }
  );

  const normalized = normalizeAIResponse(compact);

  assert.equal(normalized.resume.skills, undefined);
  assert.equal(normalized.resume.programmingLanguages.length, 1);
  assert.equal(normalized.resume.programmingLanguages[0].confidence, 0.8);
  assert.equal(normalized.resume.frameworks[0].name, "React");
  assert.equal(normalized.resume.cloudTechnologies[0].name, "Docker");
  assert.equal(normalized.resume.technicalSkills[0].name, "Communication");
  assert.equal(normalized.resume.education[0].details, "");
  assert.equal(normalized.resume.projects[0].highlights.length, 0);
  assert.equal(normalized.resume.certifications[0].credentialId, "");

  const validation = aiAnalysisResponseSchema.safeParse(normalized);
  assert.equal(validation.success, true);
});

test("normalizeAIResponse leaves legacy seven-array responses untouched", () => {
  const legacy = createValidAIResponse();
  assert.equal(normalizeAIResponse(legacy), legacy);
});

test("normalizeAIResponse leaves malformed responses for schema validation to reject", () => {
  assert.deepEqual(normalizeAIResponse({ resume: {} }), { resume: {} });
  const malformed = { resume: { skills: "not-an-array" }, job: null };
  assert.equal(normalizeAIResponse(malformed), malformed);
  const validation = aiAnalysisResponseSchema.safeParse(normalizeAIResponse({ resume: { skills: [] }, job: null }));
  assert.equal(validation.success, false);
});
