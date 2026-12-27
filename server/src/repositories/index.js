import * as mongoUsers from "./mongoUserRepository.js";
import * as memoryUsers from "./memoryUserRepository.js";
import * as mongoAnalyses from "./mongoAnalysisRepository.js";
import * as memoryAnalyses from "./memoryAnalysisRepository.js";

function useMemoryStore() {
  return process.env.NODE_ENV === "test" || process.env.ANALYSIS_STORE === "memory";
}

function stores() {
  return useMemoryStore()
    ? { users: memoryUsers, analyses: memoryAnalyses }
    : { users: mongoUsers, analyses: mongoAnalyses };
}

export const userRepository = {
  create: (data) => stores().users.create(data),
  findByEmail: (email, options) => stores().users.findByEmail(email, options),
  findById: (id, options) => stores().users.findById(id, options),
  updateName: (id, name) => stores().users.updateName(id, name),
  updatePasswordHash: (id, passwordHash) => stores().users.updatePasswordHash(id, passwordHash),
  deleteById: (id) => stores().users.deleteById(id)
};

export const analysisRepository = {
  create: (data) => stores().analyses.create(data),
  findById: (id) => stores().analyses.findById(id),
  listByUser: (userId) => stores().analyses.listByUser(userId),
  attachRoadmap: (id, userId, roadmap) => stores().analyses.attachRoadmap(id, userId, roadmap),
  updateRoadmapProgress: (id, userId, progress) => stores().analyses.updateRoadmapProgress(id, userId, progress),
  deleteById: (id, userId) => stores().analyses.deleteById(id, userId),
  deleteByUser: (userId) => stores().analyses.deleteByUser(userId)
};
