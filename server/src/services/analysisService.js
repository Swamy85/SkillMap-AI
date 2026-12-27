import {
  JOB_DESCRIPTION_MAX_LENGTH,
  JOB_DESCRIPTION_MIN_LENGTH
} from "../config/analysisConfig.js";
import { ApiError } from "../utils/ApiError.js";
import { validateResumeFile } from "../utils/fileValidation.js";
import { formatAnalysisResult } from "./analysisFormatter.js";
import { createAIProvider } from "./ai/index.js";
import { extractResumeText } from "./documentService.js";
import { extractAnalysisWithAI } from "./skillExtractionService.js";

export function validateAnalysisRequest({ mode, jobDescription } = {}) {
  const normalizedMode = typeof mode === "string" ? mode.trim().toLowerCase() : "";

  if (normalizedMode !== "resume" && normalizedMode !== "job") {
    throw new ApiError(400, "INVALID_ANALYSIS_MODE", 'Select a valid analysis mode: "resume" or "job".');
  }

  if (jobDescription !== undefined && jobDescription !== null && typeof jobDescription !== "string") {
    throw new ApiError(400, "INVALID_JOB_DESCRIPTION", "The job description must be provided as text.");
  }

  const normalizedDescription =
    typeof jobDescription === "string" ? jobDescription.replace(/\r\n?/g, "\n").trim() : "";

  if (normalizedMode === "job" && !normalizedDescription) {
    throw new ApiError(400, "JOB_DESCRIPTION_REQUIRED", "A job description is required for job-based analysis.");
  }

  if (normalizedDescription && normalizedDescription.length < JOB_DESCRIPTION_MIN_LENGTH) {
    throw new ApiError(
      400,
      "JOB_DESCRIPTION_TOO_SHORT",
      `The job description must be at least ${JOB_DESCRIPTION_MIN_LENGTH} characters long.`
    );
  }

  if (normalizedDescription.length > JOB_DESCRIPTION_MAX_LENGTH) {
    throw new ApiError(
      400,
      "JOB_DESCRIPTION_TOO_LONG",
      `Keep the job description under ${JOB_DESCRIPTION_MAX_LENGTH.toLocaleString("en-US")} characters.`
    );
  }

  return { mode: normalizedMode, jobDescription: normalizedDescription };
}

/**
 * Orchestrates validation, document text extraction, AI extraction, and
 * response formatting. Progress callbacks are emitted only at real stage
 * boundaries.
 */
export async function processAnalysis({
  file,
  mode,
  jobDescription,
  onProgress = () => {},
  signal,
  provider = null,
  now = () => new Date()
} = {}) {
  const request = validateAnalysisRequest({ mode, jobDescription });
  const fileInfo = validateResumeFile(file);

  // Fail fast with a clear configuration error before extracting text.
  const aiProvider = provider ?? createAIProvider();

  onProgress("extracting_text");
  const { text } = await extractResumeText({ buffer: file.buffer, extension: fileInfo.extension });

  onProgress("identifying_skills");
  const { parsed } = await extractAnalysisWithAI({
    resumeText: text,
    jobDescription: request.jobDescription,
    mode: request.mode,
    signal,
    provider: aiProvider,
    onValidated: () => onProgress("preparing_analysis")
  });

  return formatAnalysisResult({
    mode: request.mode,
    parsed,
    fileInfo,
    jobDescription: request.jobDescription,
    provider: aiProvider,
    generatedAt: now().toISOString()
  });
}
