import { getOwnedAnalysis, saveRoadmapForAnalysis } from "../services/analysisHistoryService.js";
import { processRoadmapGeneration } from "../services/roadmapService.js";
import { ApiError } from "../utils/ApiError.js";

/**
 * POST /api/v1/analysis/roadmap
 *
 * Accepts a completed analysis (or the subset needed for planning) and returns
 * a validated, AI-generated learning roadmap. Requests with no skill gaps get
 * an empty roadmap and a reason without calling the AI provider.
 *
 * Signed-in users may send `{ "analysisId": "<saved id>" }` instead of the
 * analysis body. The saved analysis is loaded and verified for ownership, and
 * the generated roadmap (including empty no-gap roadmaps) is persisted on that
 * record. Supplying an analysisId as a guest returns 401.
 */
export async function generateRoadmapRequest(req, res, next) {
  const abortController = new AbortController();
  const handleClose = () => {
    if (!res.writableEnded) abortController.abort();
  };
  res.on("close", handleClose);

  try {
    const body = req.body;
    const isObjectBody = Boolean(body) && typeof body === "object" && !Array.isArray(body);
    let requestBody = body;
    let savedAnalysis = null;

    if (isObjectBody && body.analysisId !== undefined && body.analysisId !== null) {
      if (typeof body.analysisId !== "string" || body.analysisId.trim() === "") {
        throw new ApiError(400, "INVALID_ANALYSIS_ID", "The analysis id is not valid.");
      }
      if (!req.user) {
        throw new ApiError(401, "AUTH_REQUIRED", "Sign in to generate a roadmap for a saved analysis.");
      }

      savedAnalysis = await getOwnedAnalysis({ analysisId: body.analysisId, userId: req.user.id });
      requestBody = {
        mode: body.mode ?? savedAnalysis.mode,
        analysis: savedAnalysis.analysis
      };
    }

    const result = await processRoadmapGeneration({
      body: requestBody,
      signal: abortController.signal
    });

    let data = result;
    if (savedAnalysis && req.user) {
      try {
        const updated = await saveRoadmapForAnalysis({
          user: req.user,
          analysis: savedAnalysis,
          roadmapResult: result
        });
        if (updated) data = { ...result, analysisId: savedAnalysis.id };
      } catch (error) {
        // Keep returning the generated roadmap even if persistence fails.
        console.error(`[persistence] failed to save roadmap (${error?.name || "Error"}).`);
      }
    }

    res.status(200).json({
      success: true,
      message:
        result.roadmap.length > 0
          ? "Learning roadmap generated."
          : "No learning roadmap is needed for this analysis.",
      data
    });
  } catch (error) {
    next(error);
  } finally {
    res.off("close", handleClose);
  }
}
