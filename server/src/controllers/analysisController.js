import { toApiError } from "../middleware/errorHandler.js";
import { saveCompletedAnalysis } from "../services/analysisHistoryService.js";
import { processAnalysis } from "../services/analysisService.js";

/**
 * Saves a completed analysis when the request was authenticated. Persistence
 * failures never hide a completed analysis from the user; the response simply
 * omits savedAnalysisId so the client keeps the result in memory only.
 */
async function persistCompletedAnalysis(req, analysis) {
  if (!req.user) return analysis;

  try {
    const saved = await saveCompletedAnalysis({ user: req.user, file: req.file, analysis });
    if (!saved) return analysis;
    return { ...analysis, savedAnalysisId: saved.id, savedAt: saved.createdAt };
  } catch (error) {
    // Log only metadata, never analysis contents.
    console.error(`[persistence] failed to save analysis (${error?.name || "Error"}).`);
    return analysis;
  }
}

function sendErrorJSON(res, apiError) {
  return res.status(apiError.status).json({
    success: false,
    message: apiError.message,
    error: {
      code: apiError.code,
      retryable: apiError.retryable
    }
  });
}

/**
 * POST /api/v1/analysis/process
 *
 * Returns a standard JSON envelope by default. When the client sends
 * `Accept: application/x-ndjson`, real processing stages are streamed as
 * newline-delimited JSON events followed by a final result or error event.
 */
export async function processAnalysisRequest(req, res, next) {
  const wantsProgressStream = String(req.get("accept") || "").toLowerCase().includes("application/x-ndjson");
  const abortController = new AbortController();
  const handleClose = () => {
    if (!res.writableEnded) abortController.abort();
  };
  res.on("close", handleClose);

  const body = req.body && typeof req.body === "object" ? req.body : {};

  if (!wantsProgressStream) {
    try {
      const result = await processAnalysis({
        file: req.file,
        mode: body.mode,
        jobDescription: body.jobDescription,
        signal: abortController.signal
      });
      const data = await persistCompletedAnalysis(req, result);

      res.status(200).json({
        success: true,
        message: "Resume analysis completed.",
        data
      });
    } catch (error) {
      next(error);
    } finally {
      res.off("close", handleClose);
    }
    return;
  }

  let streamStarted = false;
  const canWrite = () => !res.writableEnded && !res.destroyed;
  const sendEvent = (event) => {
    if (canWrite()) res.write(`${JSON.stringify(event)}\n`);
  };
  const startStream = () => {
    if (streamStarted || !canWrite()) return;
    streamStarted = true;
    res.status(200);
    res.set({
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no"
    });
    res.flushHeaders?.();
  };

  try {
    const result = await processAnalysis({
      file: req.file,
      mode: body.mode,
      jobDescription: body.jobDescription,
      signal: abortController.signal,
      onProgress: (stage) => {
        startStream();
        sendEvent({ type: "progress", stage });
      }
    });

    const data = await persistCompletedAnalysis(req, result);
    startStream();
    sendEvent({ type: "result", data });
    if (canWrite()) res.end();
  } catch (error) {
    const apiError = toApiError(error);

    if (!streamStarted) {
      if (canWrite()) sendErrorJSON(res, apiError);
      return;
    }

    if (apiError.status >= 500) {
      console.error(`[analysis] stream failed: ${apiError.code}`);
    }
    sendEvent({
      type: "error",
      error: {
        code: apiError.code,
        message: apiError.message,
        retryable: apiError.retryable
      }
    });
    if (canWrite()) res.end();
  } finally {
    res.off("close", handleClose);
  }
}
