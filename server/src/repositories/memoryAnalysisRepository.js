import { getMemoryState, memoryNow, nextMemoryId } from "./memoryStore.js";

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

function toRecord(record) {
  return record ? clone(record) : null;
}

export async function create({ userId, mode, file, targetRole = null, skillCount = 0, analysis }) {
  const timestamp = memoryNow().toISOString();
  const record = {
    id: nextMemoryId(),
    userId,
    mode,
    file: clone(file),
    targetRole,
    skillCount,
    analysis: clone(analysis),
    roadmap: null,
    createdAt: timestamp,
    updatedAt: timestamp
  };

  getMemoryState().analyses.push(record);
  return toRecord(record);
}

export async function findById(id) {
  const record = getMemoryState().analyses.find((item) => item.id === id);
  return toRecord(record);
}

export async function listByUser(userId) {
  return getMemoryState()
    .analyses.filter((item) => item.userId === userId)
    .sort((a, b) => {
      if (a.createdAt === b.createdAt) return 0;
      return a.createdAt < b.createdAt ? 1 : -1;
    })
    .map(toRecord);
}

export async function attachRoadmap(id, userId, roadmapInput) {
  const record = getMemoryState().analyses.find((item) => item.id === id && item.userId === userId);
  if (!record) return null;

  const items = Array.isArray(roadmapInput.items) ? clone(roadmapInput.items) : [];
  record.roadmap = {
    items,
    reason: roadmapInput.reason ?? null,
    targetRole: roadmapInput.targetRole ?? null,
    meta: clone(roadmapInput.meta ?? null),
    stepCount: items.length,
    completedSteps: [],
    progressUpdatedAt: null,
    generatedAt: roadmapInput.generatedAt ? new Date(roadmapInput.generatedAt).toISOString() : memoryNow().toISOString()
  };
  record.updatedAt = memoryNow().toISOString();

  return toRecord(record);
}

export async function updateRoadmapProgress(id, userId, { completedSteps, progressUpdatedAt }) {
  const record = getMemoryState().analyses.find((item) => item.id === id && item.userId === userId);
  if (!record || !record.roadmap?.generatedAt) return null;

  record.roadmap.completedSteps = Array.isArray(completedSteps) ? [...completedSteps] : [];
  const parsedProgressAt = progressUpdatedAt ? new Date(progressUpdatedAt) : null;
  record.roadmap.progressUpdatedAt =
    parsedProgressAt && !Number.isNaN(parsedProgressAt.getTime())
      ? parsedProgressAt.toISOString()
      : memoryNow().toISOString();
  record.updatedAt = memoryNow().toISOString();

  return toRecord(record);
}

export async function deleteById(id, userId) {
  const state = getMemoryState();
  const index = state.analyses.findIndex((item) => item.id === id && item.userId === userId);
  if (index === -1) return false;
  state.analyses.splice(index, 1);
  return true;
}

export async function deleteByUser(userId) {
  const state = getMemoryState();
  let deleted = 0;
  for (let index = state.analyses.length - 1; index >= 0; index -= 1) {
    if (state.analyses[index].userId === userId) {
      state.analyses.splice(index, 1);
      deleted += 1;
    }
  }
  return deleted;
}
