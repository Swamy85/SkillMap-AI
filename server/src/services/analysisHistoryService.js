import { analysisRepository } from "../repositories/index.js";
import { ApiError } from "../utils/ApiError.js";
import { isObjectIdLike } from "../utils/objectId.js";
import {
  applyRoadmapProgress,
  buildSequentialOrders,
  calculateProgressPercent,
  getRoadmapOrders,
  normalizeCompletedSteps
} from "../utils/roadmapProgress.js";

export function validateAnalysisId(rawId) {
  if (typeof rawId !== "string" || !isObjectIdLike(rawId.trim())) {
    throw new ApiError(400, "INVALID_ANALYSIS_ID", "The analysis id is not valid.");
  }
  return rawId.trim();
}

function clip(value, maxLength, fallback = "") {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return (trimmed || fallback).slice(0, maxLength);
}

/**
 * Builds the stored file metadata from the analysis result and the validated
 * upload. File bytes are never part of this object.
 */
export function buildFileMetadata({ analysis, file } = {}) {
  const size = Number(file?.size);
  return {
    name: clip(analysis?.resume?.fileName ?? file?.originalname, 255, "resume"),
    size: Number.isFinite(size) && size >= 0 ? size : 0,
    mimeType: clip(file?.mimetype, 120),
    type: clip(analysis?.resume?.fileType, 12)
  };
}

/**
 * Loads an analysis record and enforces ownership:
 * - malformed id -> 400 INVALID_ANALYSIS_ID
 * - missing record -> 404 ANALYSIS_NOT_FOUND
 * - record owned by another user -> 403 FORBIDDEN
 */
export async function getOwnedAnalysis({ analysisId, userId }) {
  const id = validateAnalysisId(analysisId);
  const record = await analysisRepository.findById(id);

  if (!record) {
    throw new ApiError(404, "ANALYSIS_NOT_FOUND", "The requested analysis was not found.");
  }

  if (String(record.userId) !== String(userId)) {
    throw new ApiError(403, "FORBIDDEN", "You do not have permission to access this analysis.");
  }

  return record;
}

export function toAnalysisDetail(record) {
  return {
    id: record.id,
    mode: record.mode,
    file: record.file,
    analysis: record.analysis,
    roadmap: applyRoadmapProgress(record.roadmap),
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
}

export function toAnalysisSummary(record) {
  const extractedSkills = record.analysis?.resume?.extractedSkills;
  const roadmap = record.roadmap;
  const roadmapStepCount =
    typeof roadmap?.stepCount === "number"
      ? roadmap.stepCount
      : Array.isArray(roadmap?.items)
        ? roadmap.items.length
        : 0;
  const completedSteps = normalizeCompletedSteps(roadmap?.completedSteps, buildSequentialOrders(roadmapStepCount));

  return {
    id: record.id,
    mode: record.mode,
    fileName: record.file?.name || record.analysis?.resume?.fileName || "resume",
    targetRole:
      record.targetRole ?? (record.mode === "job" ? record.analysis?.job?.title ?? null : null),
    skillCount:
      typeof record.skillCount === "number"
        ? record.skillCount
        : Array.isArray(extractedSkills)
          ? extractedSkills.length
          : 0,
    hasRoadmap: Boolean(roadmap?.generatedAt),
    roadmapStepCount,
    roadmapCompletedCount: completedSteps.length,
    roadmapProgressPercent: calculateProgressPercent(completedSteps.length, roadmapStepCount),
    roadmapReason: roadmap?.reason ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt
  };
}

/**
 * Persists a completed analysis for an authenticated user. Returns null for
 * guests (no persistence).
 */
export async function saveCompletedAnalysis({ user, file, analysis }) {
  if (!user) return null;

  const mode = analysis?.mode === "job" ? "job" : "resume";
  const extractedSkills = analysis?.resume?.extractedSkills;

  return analysisRepository.create({
    userId: user.id,
    mode,
    file: buildFileMetadata({ analysis, file }),
    targetRole: mode === "job" ? analysis?.job?.title ?? null : null,
    skillCount: Array.isArray(extractedSkills) ? extractedSkills.length : 0,
    analysis
  });
}

/**
 * Attaches a generated roadmap (including no-gap/no-skill empty roadmaps) to a
 * saved analysis record owned by the user.
 */
export async function saveRoadmapForAnalysis({ user, analysis, roadmapResult }) {
  if (!user || !analysis) return null;

  return analysisRepository.attachRoadmap(analysis.id, user.id, {
    items: Array.isArray(roadmapResult?.roadmap) ? roadmapResult.roadmap : [],
    reason: roadmapResult?.reason ?? null,
    targetRole: roadmapResult?.targetRole ?? null,
    meta: roadmapResult?.meta ?? null,
    generatedAt: roadmapResult?.meta?.generatedAt ?? new Date().toISOString()
  });
}

export async function listAnalysisHistory(user) {
  const records = await analysisRepository.listByUser(user.id);
  return records.map(toAnalysisSummary);
}

export async function deleteAnalysisHistoryItem({ analysisId, user }) {
  const record = await getOwnedAnalysis({ analysisId, userId: user.id });
  await analysisRepository.deleteById(record.id, user.id);
  return record.id;
}

function parseRoadmapProgressBody(body) {
  const isObjectBody = Boolean(body) && typeof body === "object" && !Array.isArray(body);
  if (!isObjectBody) {
    throw new ApiError(400, "INVALID_PROGRESS_REQUEST", "Provide a roadmap step order and completion state.");
  }

  const { order, completed } = body;
  if (typeof order !== "number" || !Number.isInteger(order) || order < 1 || typeof completed !== "boolean") {
    throw new ApiError(
      400,
      "INVALID_PROGRESS_REQUEST",
      "Provide a valid roadmap step order and completion state."
    );
  }

  return { order, completed };
}

/**
 * Toggles completion for one step of a saved analysis's generated roadmap.
 * The AI roadmap items stay untouched; only the persisted `completedSteps`
 * list (step `order` values) is updated. Regenerating a roadmap resets it.
 */
export async function updateRoadmapProgressForAnalysis({ analysisId, user, body }) {
  const { order, completed } = parseRoadmapProgressBody(body);
  const record = await getOwnedAnalysis({ analysisId, userId: user.id });

  if (!record.roadmap?.generatedAt) {
    throw new ApiError(409, "ROADMAP_NOT_GENERATED", "Generate a roadmap for this analysis before tracking progress.");
  }

  const validOrders = getRoadmapOrders(record.roadmap.items);
  if (!validOrders.includes(order)) {
    throw new ApiError(400, "INVALID_PROGRESS_REQUEST", "The selected roadmap step does not exist.");
  }

  const current = normalizeCompletedSteps(record.roadmap.completedSteps, validOrders);
  const nextCompletedSteps = completed
    ? [...new Set([...current, order])].sort((a, b) => a - b)
    : current.filter((value) => value !== order);

  const updated = await analysisRepository.updateRoadmapProgress(record.id, user.id, {
    completedSteps: nextCompletedSteps,
    progressUpdatedAt: new Date().toISOString()
  });

  if (!updated) {
    throw new ApiError(500, "PROGRESS_UPDATE_FAILED", "Could not save roadmap progress. Please try again.", {
      retryable: true
    });
  }

  return {
    analysisId: updated.id,
    roadmap: applyRoadmapProgress(updated.roadmap)
  };
}
