function parseOrder(value) {
  const order = Number(value);
  return Number.isInteger(order) && order > 0 ? order : null;
}

/**
 * Returns the step orders of a roadmap's items. Generated roadmaps always set
 * sequential `order` values; the index fallback keeps calculation safe for
 * records without an explicit order.
 */
export function getRoadmapOrders(items) {
  if (!Array.isArray(items)) return [];
  return items.map((item, index) => parseOrder(item?.order) ?? index + 1);
}

export function buildSequentialOrders(stepCount) {
  const total = Number.isInteger(stepCount) && stepCount > 0 ? stepCount : 0;
  return Array.from({ length: total }, (_, index) => index + 1);
}

/**
 * Keeps only unique, positive integer step orders that exist in `validOrders`,
 * sorted ascending. Used for stored progress and incoming progress updates.
 */
export function normalizeCompletedSteps(completedSteps, validOrders) {
  if (!Array.isArray(completedSteps)) return [];
  const allowed = new Set(validOrders);
  const normalized = new Set();
  for (const value of completedSteps) {
    const order = parseOrder(value);
    if (order !== null && allowed.has(order)) normalized.add(order);
  }
  return [...normalized].sort((a, b) => a - b);
}

export function calculateProgressPercent(completedCount, totalSteps) {
  if (!Number.isInteger(totalSteps) || totalSteps <= 0) return 0;
  const completed = Math.min(Math.max(Number(completedCount) || 0, 0), totalSteps);
  return Math.round((completed / totalSteps) * 100);
}

/**
 * Adds derived progress fields to a roadmap without mutating stored values.
 * Detail responses include roadmap items, so their real step orders are used;
 * summary roadmaps omit items, so sequential orders are derived from stepCount.
 */
export function applyRoadmapProgress(roadmap) {
  if (!roadmap) return null;

  const items = Array.isArray(roadmap.items) ? roadmap.items : [];
  const totalSteps = typeof roadmap.stepCount === "number" ? roadmap.stepCount : items.length;
  const validOrders = items.length > 0 ? getRoadmapOrders(items) : buildSequentialOrders(totalSteps);
  const completedSteps = normalizeCompletedSteps(roadmap.completedSteps, validOrders);

  return {
    ...roadmap,
    completedSteps,
    completedStepCount: completedSteps.length,
    progressPercent: calculateProgressPercent(completedSteps.length, totalSteps)
  };
}
