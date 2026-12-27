const DEFAULT_API_BASE_URL = "http://localhost:5000/api/v1";

export function getApiBaseUrl() {
  return (import.meta.env && import.meta.env.VITE_API_BASE_URL) || DEFAULT_API_BASE_URL;
}

export function buildAuthHeaders(token) {
  const normalized = typeof token === "string" ? token.trim() : "";
  return normalized ? { Authorization: `Bearer ${normalized}` } : {};
}

export class AnalysisRequestError extends Error {
  constructor(message, { code = "ANALYSIS_FAILED", status = 0, retryable = false } = {}) {
    super(message);
    this.name = "AnalysisRequestError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

const STREAMED_STAGES = new Set(["extracting_text", "identifying_skills", "preparing_analysis"]);

function handleEventLine(rawLine, onProgress) {
  const line = rawLine.trim();
  if (!line) return null;

  let event;
  try {
    event = JSON.parse(line);
  } catch {
    throw new AnalysisRequestError("The analysis service sent an unreadable progress update. Please try again.", {
      code: "INVALID_PROGRESS_RESPONSE",
      retryable: true
    });
  }

  if (!event || typeof event !== "object") return null;

  if (event.type === "progress") {
    if (STREAMED_STAGES.has(event.stage)) onProgress(event.stage);
    return null;
  }

  if (event.type === "result") {
    return event.data ?? null;
  }

  if (event.type === "error") {
    throw new AnalysisRequestError(event.error?.message || "The analysis failed. Please try again.", {
      code: event.error?.code || "ANALYSIS_FAILED",
      retryable: event.error?.retryable ?? true
    });
  }

  return null;
}

/**
 * Submits the resume (and optional job description) to the backend analysis
 * endpoint. When the server responds with NDJSON, real progress stages are
 * forwarded to `onProgress`; otherwise a regular JSON response is accepted.
 */
export async function processAnalysisRequest({
  resumeFile,
  mode,
  jobDescription = "",
  token = null,
  onProgress = () => {},
  signal,
  baseUrl = getApiBaseUrl(),
  fetchImpl = fetch
}) {
  if (!resumeFile) {
    throw new AnalysisRequestError("Select a resume file before analyzing.", {
      code: "RESUME_REQUIRED",
      retryable: false
    });
  }

  const formData = new FormData();
  formData.append("mode", mode);
  formData.append("jobDescription", jobDescription ?? "");
  formData.append("resume", resumeFile, resumeFile.name || "resume");

  onProgress("uploading");

  let response;
  try {
    response = await fetchImpl(`${baseUrl}/analysis/process`, {
      method: "POST",
      headers: { Accept: "application/x-ndjson", ...buildAuthHeaders(token) },
      body: formData,
      signal
    });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new AnalysisRequestError("Could not reach the analysis service. Check your connection and try again.", {
      code: "NETWORK_ERROR",
      retryable: true
    });
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => null);

    throw new AnalysisRequestError(payload?.message || `The analysis request failed (HTTP ${response.status}).`, {
      code: payload?.error?.code || "REQUEST_FAILED",
      status: response.status,
      retryable: payload?.error?.retryable ?? response.status >= 500
    });
  }

  const contentType = (response.headers?.get?.("content-type") || "").toLowerCase();

  if (!contentType.includes("application/x-ndjson")) {
    const payload = await response.json().catch(() => null);

    if (!payload?.data) {
      throw new AnalysisRequestError("The analysis service returned an unexpected response. Please try again.", {
        code: "INVALID_RESPONSE",
        retryable: true
      });
    }

    return payload.data;
  }

  if (!response.body || typeof response.body.getReader !== "function") {
    throw new AnalysisRequestError("The analysis service returned an empty response. Please try again.", {
      code: "EMPTY_RESPONSE",
      retryable: true
    });
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let result = null;

  const consume = (line) => {
    const eventResult = handleEventLine(line, onProgress);
    if (eventResult) result = eventResult;
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });

      let newlineIndex = buffer.indexOf("\n");
      while (newlineIndex !== -1) {
        consume(buffer.slice(0, newlineIndex));
        buffer = buffer.slice(newlineIndex + 1);
        newlineIndex = buffer.indexOf("\n");
      }
    }

    buffer += decoder.decode();
    if (buffer.trim()) consume(buffer);
  } catch (error) {
    if (error instanceof AnalysisRequestError) throw error;
    if (error?.name === "AbortError") throw error;
    throw new AnalysisRequestError("The connection to the analysis service was interrupted. Please try again.", {
      code: "STREAM_INTERRUPTED",
      retryable: true
    });
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // The reader may already be released after a stream error.
    }
  }

  if (!result) {
    throw new AnalysisRequestError("The analysis ended without a result. Please try again.", {
      code: "INCOMPLETE_RESPONSE",
      retryable: true
    });
  }

  return result;
}

/**
 * Builds the minimal analysis payload the roadmap endpoint needs. Only the
 * extracted resume skills and job requirement names/categories are sent; raw
 * resume text, evidence, and job description are intentionally omitted.
 */
export function buildRoadmapPayload({ mode, analysis }) {
  const payload = {
    mode,
    analysis: {
      resume: {
        extractedSkills: (analysis?.resume?.extractedSkills ?? []).map((skill) => ({
          name: skill.name,
          category: skill.category ?? "",
          confidence: skill.confidence ?? 0,
          estimatedProficiency: {
            level: skill.estimatedProficiency?.level ?? "unknown",
            score: skill.estimatedProficiency?.score ?? 0
          }
        }))
      }
    }
  };

  if (analysis?.mode === "resume" || analysis?.mode === "job") {
    payload.analysis.mode = analysis.mode;
  }

  if (mode === "job") {
    if (!analysis?.job) {
      payload.analysis.job = null;
      return payload;
    }

    payload.analysis.job = {
      title: analysis.job.title ?? "",
      requiredSkills: (analysis.job.requiredSkills ?? []).map((skill) => ({
        name: skill.name,
        category: skill.category ?? ""
      })),
      preferredSkills: (analysis.job.preferredSkills ?? []).map((skill) => ({
        name: skill.name,
        category: skill.category ?? ""
      }))
    };
  }

  return payload;
}

/**
 * Requests a validated, AI-generated learning roadmap for a completed
 * analysis. No-gap analyses resolve with `roadmap: []` and a `reason`.
 */
export async function generateRoadmapRequest({
  mode,
  analysis,
  analysisId = null,
  token = null,
  signal,
  baseUrl = getApiBaseUrl(),
  fetchImpl = fetch
}) {
  if (mode !== "resume" && mode !== "job") {
    throw new AnalysisRequestError('Select a valid analysis mode: "resume" or "job".', {
      code: "INVALID_ANALYSIS_MODE",
      retryable: false
    });
  }

  if (analysisId !== null && analysisId !== undefined && typeof analysisId !== "string") {
    throw new AnalysisRequestError("The analysis id is not valid.", {
      code: "INVALID_ANALYSIS_ID",
      retryable: false
    });
  }

  const normalizedAnalysisId = typeof analysisId === "string" ? analysisId.trim() : "";

  // When a saved analysis id is supplied, the server loads and verifies the
  // stored analysis itself, so the client sends only the id and mode.
  if (!normalizedAnalysisId) {
    if (!analysis || !analysis.resume || !Array.isArray(analysis.resume.extractedSkills)) {
      throw new AnalysisRequestError("A completed analysis is required to generate a learning roadmap.", {
        code: "ANALYSIS_REQUIRED",
        retryable: false
      });
    }

    if (mode === "job" && !analysis.job) {
      throw new AnalysisRequestError("Job-based roadmap generation requires job requirements from a completed job analysis.", {
        code: "ANALYSIS_REQUIRED",
        retryable: false
      });
    }
  }

  const requestBody = normalizedAnalysisId
    ? { analysisId: normalizedAnalysisId, mode }
    : buildRoadmapPayload({ mode, analysis });

  let response;
  try {
    response = await fetchImpl(`${baseUrl}/analysis/roadmap`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...buildAuthHeaders(token)
      },
      body: JSON.stringify(requestBody),
      signal
    });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new AnalysisRequestError("Could not reach the analysis service. Check your connection and try again.", {
      code: "NETWORK_ERROR",
      retryable: true
    });
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new AnalysisRequestError(payload?.message || `The roadmap request failed (HTTP ${response.status}).`, {
      code: payload?.error?.code || "REQUEST_FAILED",
      status: response.status,
      retryable: payload?.error?.retryable ?? response.status >= 500
    });
  }

  if (!payload?.data || !Array.isArray(payload.data.roadmap)) {
    throw new AnalysisRequestError("The analysis service returned an unexpected roadmap response. Please try again.", {
      code: "INVALID_RESPONSE",
      retryable: true
    });
  }

  return payload.data;
}

/**
 * Authenticated JSON request helper for saved-analysis history endpoints.
 * Throws typed AnalysisRequestError instances, preserving AbortError.
 */
async function sendAuthorizedJsonRequest({ path, method = "GET", body, token, signal, baseUrl, fetchImpl }) {
  const normalizedToken = typeof token === "string" ? token.trim() : "";

  if (!normalizedToken) {
    throw new AnalysisRequestError("Sign in to access your saved analyses.", {
      code: "AUTH_REQUIRED",
      status: 401,
      retryable: false
    });
  }

  const headers = { Accept: "application/json", ...buildAuthHeaders(normalizedToken) };
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let response;
  try {
    response = await fetchImpl(`${baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal
    });
  } catch (error) {
    if (error?.name === "AbortError") throw error;
    throw new AnalysisRequestError("Could not reach the analysis service. Check your connection and try again.", {
      code: "NETWORK_ERROR",
      retryable: true
    });
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new AnalysisRequestError(payload?.message || `The request failed (HTTP ${response.status}).`, {
      code: payload?.error?.code || "REQUEST_FAILED",
      status: response.status,
      retryable: payload?.error?.retryable ?? response.status >= 500
    });
  }

  return payload;
}

function requireAnalysisId(analysisId) {
  const normalized = typeof analysisId === "string" ? analysisId.trim() : "";
  if (!normalized) {
    throw new AnalysisRequestError("The analysis id is not valid.", {
      code: "INVALID_ANALYSIS_ID",
      status: 400,
      retryable: false
    });
  }
  return normalized;
}

/**
 * Lists the signed-in user's saved analyses (newest first) as summaries.
 */
export async function listAnalysesRequest({
  token,
  signal,
  baseUrl = getApiBaseUrl(),
  fetchImpl = fetch
}) {
  const payload = await sendAuthorizedJsonRequest({
    path: "/analysis/history",
    token,
    signal,
    baseUrl,
    fetchImpl
  });

  if (!payload?.data || !Array.isArray(payload.data.items)) {
    throw new AnalysisRequestError("The analysis service returned an unexpected history response. Please try again.", {
      code: "INVALID_RESPONSE",
      retryable: true
    });
  }

  return payload.data;
}

/**
 * Loads one saved analysis (with its persisted roadmap, if any) for the owner.
 */
export async function getAnalysisRequest({
  analysisId,
  token,
  signal,
  baseUrl = getApiBaseUrl(),
  fetchImpl = fetch
}) {
  const id = requireAnalysisId(analysisId);
  const payload = await sendAuthorizedJsonRequest({
    path: `/analysis/history/${encodeURIComponent(id)}`,
    token,
    signal,
    baseUrl,
    fetchImpl
  });

  if (
    !payload?.data ||
    typeof payload.data !== "object" ||
    typeof payload.data.id !== "string" ||
    !payload.data.analysis
  ) {
    throw new AnalysisRequestError("The analysis service returned an unexpected saved analysis response. Please try again.", {
      code: "INVALID_RESPONSE",
      retryable: true
    });
  }

  return payload.data;
}

/**
 * Deletes one saved analysis owned by the signed-in user.
 */
export async function deleteAnalysisRequest({
  analysisId,
  token,
  signal,
  baseUrl = getApiBaseUrl(),
  fetchImpl = fetch
}) {
  const id = requireAnalysisId(analysisId);
  const payload = await sendAuthorizedJsonRequest({
    path: `/analysis/history/${encodeURIComponent(id)}`,
    method: "DELETE",
    token,
    signal,
    baseUrl,
    fetchImpl
  });

  return payload?.data ?? { id };
}

/**
 * Marks one step of a saved analysis's roadmap as complete/incomplete. Progress
 * is stored per step order on the server; the returned roadmap includes the
 * normalized `completedSteps` array and derived progress fields.
 */
export async function updateRoadmapProgressRequest({
  analysisId,
  order,
  completed,
  token,
  signal,
  baseUrl = getApiBaseUrl(),
  fetchImpl = fetch
}) {
  const id = requireAnalysisId(analysisId);

  if (typeof order !== "number" || !Number.isInteger(order) || order < 1) {
    throw new AnalysisRequestError("The roadmap step is not valid.", {
      code: "INVALID_PROGRESS_REQUEST",
      status: 400,
      retryable: false
    });
  }

  if (typeof completed !== "boolean") {
    throw new AnalysisRequestError("Choose whether the roadmap step is complete.", {
      code: "INVALID_PROGRESS_REQUEST",
      status: 400,
      retryable: false
    });
  }

  const payload = await sendAuthorizedJsonRequest({
    path: `/analysis/history/${encodeURIComponent(id)}/roadmap/progress`,
    method: "PATCH",
    body: { order, completed },
    token,
    signal,
    baseUrl,
    fetchImpl
  });

  if (
    !payload?.data ||
    payload.data.analysisId !== id ||
    !payload.data.roadmap ||
    typeof payload.data.roadmap !== "object" ||
    !Array.isArray(payload.data.roadmap.completedSteps)
  ) {
    throw new AnalysisRequestError(
      "The analysis service returned an unexpected roadmap progress response. Please try again.",
      {
        code: "INVALID_RESPONSE",
        retryable: true
      }
    );
  }

  return payload.data;
}
