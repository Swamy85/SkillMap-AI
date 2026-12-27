import Analysis from "../models/Analysis.js";
import { isObjectIdLike } from "../utils/objectId.js";

function toIso(value) {
  if (value instanceof Date) return value.toISOString();
  return value ?? null;
}

function toRecord(doc) {
  if (!doc) return null;

  const roadmapDoc = doc.roadmap;
  const roadmap =
    roadmapDoc && roadmapDoc.generatedAt
      ? {
          items: Array.isArray(roadmapDoc.items) ? roadmapDoc.items : [],
          reason: roadmapDoc.reason ?? null,
          targetRole: roadmapDoc.targetRole ?? null,
          meta: roadmapDoc.meta ?? null,
          stepCount:
            typeof roadmapDoc.stepCount === "number"
              ? roadmapDoc.stepCount
              : Array.isArray(roadmapDoc.items)
                ? roadmapDoc.items.length
                : 0,
          completedSteps: Array.isArray(roadmapDoc.completedSteps)
            ? roadmapDoc.completedSteps.filter((order) => Number.isInteger(order) && order > 0)
            : [],
          progressUpdatedAt: toIso(roadmapDoc.progressUpdatedAt),
          generatedAt: toIso(roadmapDoc.generatedAt)
        }
      : null;

  return {
    id: String(doc._id),
    userId: String(doc.user),
    mode: doc.mode,
    file: {
      name: doc.file?.name ?? "",
      size: doc.file?.size ?? 0,
      mimeType: doc.file?.mimeType ?? "",
      type: doc.file?.type ?? ""
    },
    targetRole: doc.targetRole ?? null,
    skillCount: doc.skillCount ?? 0,
    analysis: doc.analysis ?? null,
    roadmap,
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt)
  };
}

export async function create({ userId, mode, file, targetRole = null, skillCount = 0, analysis }) {
  const doc = await Analysis.create({
    user: userId,
    mode,
    file,
    targetRole,
    skillCount,
    analysis
  });
  return toRecord(doc.toObject());
}

export async function findById(id) {
  if (!isObjectIdLike(id)) return null;
  const doc = await Analysis.findById(id).lean();
  return toRecord(doc);
}

export async function listByUser(userId) {
  if (!isObjectIdLike(userId)) return [];
  // The heavy analysis JSON and roadmap step bodies are not needed for the
  // history list; summary fields are stored at the top level.
  const docs = await Analysis.find({ user: userId })
    .select({ analysis: 0, "roadmap.items": 0 })
    .sort({ createdAt: -1, _id: -1 })
    .lean();
  return docs.map(toRecord);
}

export async function attachRoadmap(id, userId, roadmapInput) {
  if (!isObjectIdLike(id) || !isObjectIdLike(userId)) return null;
  const items = Array.isArray(roadmapInput.items) ? roadmapInput.items : [];
  const generatedAt = roadmapInput.generatedAt ? new Date(roadmapInput.generatedAt) : new Date();

  const doc = await Analysis.findOneAndUpdate(
    { _id: id, user: userId },
    {
      $set: {
        roadmap: {
          items,
          reason: roadmapInput.reason ?? null,
          targetRole: roadmapInput.targetRole ?? null,
          meta: roadmapInput.meta ?? null,
          stepCount: items.length,
          completedSteps: [],
          progressUpdatedAt: null,
          generatedAt
        }
      }
    },
    { new: true, runValidators: true }
  ).lean();

  return toRecord(doc);
}

export async function updateRoadmapProgress(id, userId, { completedSteps, progressUpdatedAt }) {
  if (!isObjectIdLike(id) || !isObjectIdLike(userId)) return null;

  const doc = await Analysis.findOneAndUpdate(
    { _id: id, user: userId, "roadmap.generatedAt": { $ne: null } },
    {
      $set: {
        "roadmap.completedSteps": Array.isArray(completedSteps) ? completedSteps : [],
        "roadmap.progressUpdatedAt": progressUpdatedAt ? new Date(progressUpdatedAt) : new Date()
      }
    },
    { new: true, runValidators: true }
  ).lean();

  return toRecord(doc);
}

export async function deleteById(id, userId) {
  if (!isObjectIdLike(id) || !isObjectIdLike(userId)) return false;
  const result = await Analysis.deleteOne({ _id: id, user: userId });
  return result.deletedCount === 1;
}

export async function deleteByUser(userId) {
  if (!isObjectIdLike(userId)) return 0;
  const result = await Analysis.deleteMany({ user: userId });
  return result.deletedCount ?? 0;
}
