import {
  deleteAnalysisHistoryItem,
  getOwnedAnalysis,
  listAnalysisHistory,
  toAnalysisDetail,
  updateRoadmapProgressForAnalysis
} from "../services/analysisHistoryService.js";

/**
 * GET /api/v1/analysis/history
 *
 * Lists the signed-in user's saved analyses, newest first, as lightweight
 * summaries (no heavy analysis JSON or roadmap step bodies).
 */
export async function listHistoryRequest(req, res, next) {
  try {
    const items = await listAnalysisHistory(req.user);

    res.status(200).json({
      success: true,
      message: "Analysis history loaded.",
      data: {
        items,
        count: items.length
      }
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/analysis/history/:id
 *
 * Returns the full saved analysis and its persisted roadmap (if generated) for
 * the record's owner.
 */
export async function getHistoryItemRequest(req, res, next) {
  try {
    const record = await getOwnedAnalysis({ analysisId: req.params.id, userId: req.user.id });

    res.status(200).json({
      success: true,
      message: "Saved analysis loaded.",
      data: toAnalysisDetail(record)
    });
  } catch (error) {
    next(error);
  }
}

/**
 * PATCH /api/v1/analysis/history/:id/roadmap/progress
 *
 * Persists per-step completion for a saved analysis's generated roadmap.
 * Body: `{ "order": 1, "completed": true }`.
 */
export async function updateRoadmapProgressRequest(req, res, next) {
  try {
    const data = await updateRoadmapProgressForAnalysis({
      analysisId: req.params.id,
      user: req.user,
      body: req.body
    });

    res.status(200).json({
      success: true,
      message: "Roadmap progress updated.",
      data
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/v1/analysis/history/:id
 */
export async function deleteHistoryItemRequest(req, res, next) {
  try {
    const id = await deleteAnalysisHistoryItem({ analysisId: req.params.id, user: req.user });

    res.status(200).json({
      success: true,
      message: "Analysis deleted.",
      data: { id }
    });
  } catch (error) {
    next(error);
  }
}
