import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import Analysis from "../src/models/Analysis.js";
import User from "../src/models/User.js";

test("User schema validates fields, lowercases email, and hides passwordHash", () => {
  const valid = new User({ name: "Ada Lovelace", email: "ADA@Example.COM", passwordHash: "hashed-password" });

  assert.equal(valid.validateSync(), undefined);
  assert.equal(valid.email, "ada@example.com");
  assert.equal(User.schema.path("passwordHash").options.select, false);

  const json = valid.toJSON();
  assert.equal(json.id, String(valid._id));
  assert.equal("_id" in json, false);
  assert.equal("passwordHash" in json, false);

  const missing = new User({}).validateSync();
  assert.ok(missing.errors.name);
  assert.ok(missing.errors.email);
  assert.ok(missing.errors.passwordHash);

  const tooShortName = new User({ name: "A", email: "ada@example.com", passwordHash: "hash" }).validateSync();
  assert.ok(tooShortName.errors.name);

  // Email format is validated by the request schema; the model enforces presence and length.
  const tooLongEmail = new User({
    name: "Ada",
    email: `${"a".repeat(250)}@example.com`,
    passwordHash: "hash"
  }).validateSync();
  assert.ok(tooLongEmail.errors.email);
});

test("Analysis schema stores file metadata and analysis JSON but no file bytes field", () => {
  const userId = new mongoose.Types.ObjectId();
  const valid = new Analysis({
    user: userId,
    mode: "job",
    file: { name: "resume.pdf", size: 1024, mimeType: "application/pdf", type: "pdf" },
    targetRole: "Frontend Developer",
    skillCount: 3,
    analysis: { mode: "job", resume: { extractedSkills: [] }, job: null, analysisStatus: "completed" }
  });

  assert.equal(valid.validateSync(), undefined);
  assert.equal(Analysis.schema.path("analysis").instance, "Mixed");
  assert.equal(Analysis.schema.path("file.buffer"), undefined);
  assert.equal(Analysis.schema.path("file.path"), undefined);
  assert.equal(valid.file.name, "resume.pdf");
  assert.equal(valid.file.size, 1024);

  const badMode = new Analysis({
    user: userId,
    mode: "internship",
    file: { name: "resume.pdf", size: 10 },
    analysis: {}
  }).validateSync();
  assert.ok(badMode.errors.mode);

  const missingUser = new Analysis({
    mode: "resume",
    file: { name: "resume.pdf", size: 10 },
    analysis: {}
  }).validateSync();
  assert.ok(missingUser.errors.user);

  const missingFile = new Analysis({ user: userId, mode: "resume", analysis: {} }).validateSync();
  assert.ok(missingFile.errors.file);

  const negativeSize = new Analysis({
    user: userId,
    mode: "resume",
    file: { name: "resume.pdf", size: -1 },
    analysis: {}
  }).validateSync();
  assert.ok(negativeSize.errors["file.size"]);

  const missingAnalysis = new Analysis({
    user: userId,
    mode: "resume",
    file: { name: "resume.pdf", size: 10 }
  }).validateSync();
  assert.ok(missingAnalysis.errors.analysis);
});

test("Analysis schema has a user+createdAt index for history queries", () => {
  const indexes = Analysis.schema.indexes();
  const hasHistoryIndex = indexes.some(([fields]) => fields.user === 1 && fields.createdAt === -1);
  assert.equal(hasHistoryIndex, true);
});

test("Analysis roadmap schema stores progress fields separately from AI items", () => {
  const userId = new mongoose.Types.ObjectId();
  const valid = new Analysis({
    user: userId,
    mode: "resume",
    file: { name: "resume.pdf", size: 10 },
    analysis: {},
    roadmap: {
      items: [{ order: 1, skill: "React" }],
      stepCount: 1,
      completedSteps: [1],
      progressUpdatedAt: new Date("2026-01-02T03:04:05.000Z"),
      generatedAt: new Date("2026-01-01T00:00:00.000Z")
    }
  });

  assert.equal(valid.validateSync(), undefined);
  assert.deepEqual(valid.roadmap.completedSteps, [1]);
  assert.ok(valid.roadmap.progressUpdatedAt instanceof Date);
  assert.equal(Analysis.schema.path("roadmap.completedSteps").instance, "Array");
  assert.equal(Analysis.schema.path("roadmap.progressUpdatedAt").instance, "Date");

  const defaults = new Analysis({
    user: userId,
    mode: "resume",
    file: { name: "resume.pdf", size: 10 },
    analysis: {},
    roadmap: { items: [], stepCount: 0, generatedAt: new Date() }
  });
  assert.deepEqual(defaults.roadmap.completedSteps, []);
  assert.equal(defaults.roadmap.progressUpdatedAt, null);
});
