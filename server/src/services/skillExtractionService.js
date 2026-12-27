import { aiAnalysisResponseSchema, normalizeAIResponse } from "../schemas/analysisSchemas.js";
import { buildAIResponseJsonSchema } from "../schemas/aiResponseJsonSchema.js";
import { ApiError } from "../utils/ApiError.js";
import { createAIProvider } from "./ai/index.js";
import { buildSkillExtractionPrompts } from "./prompts/skillExtractionPrompt.js";

const MAX_AI_ATTEMPTS = 2;

export function parseAIJsonResponse(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("AI response is empty.");
  }

  let cleaned = text.trim();

  if (cleaned.startsWith("```")) {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
  }

  try {
    return JSON.parse(cleaned);
  } catch {
    // Fall through and try to recover a JSON object surrounded by prose.
  }

  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      // Fall through to the standardized error below.
    }
  }

  throw new Error("AI response is not valid JSON.");
}

function summarizeIssues(error) {
  return error.issues
    .slice(0, 8)
    .map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`)
    .join("; ")
    .slice(0, 600);
}

/**
 * Calls the configured AI provider and validates its JSON output. A single
 * repair attempt is made when the model returns malformed JSON or a payload
 * that fails schema validation. Provider/network/timeout errors propagate
 * immediately. No fallback or synthetic analysis data is ever produced.
 */
export async function extractAnalysisWithAI({
  resumeText,
  jobDescription = "",
  mode,
  signal,
  provider = null,
  onValidated = () => {}
}) {
  const aiProvider = provider ?? createAIProvider();
  const includeJob = Boolean(jobDescription && jobDescription.trim());
  const responseSchema = buildAIResponseJsonSchema({ includeJob });
  let retryFeedback = null;

  const withTruncationHint = (feedback, truncated) =>
    truncated ? `${feedback} The previous response was cut off because it was too long; return shorter content.` : feedback;

  for (let attempt = 1; attempt <= MAX_AI_ATTEMPTS; attempt += 1) {
    const { systemPrompt, userPrompt } = buildSkillExtractionPrompts({ resumeText, jobDescription, retryFeedback });
    const { text, truncated = false } = await aiProvider.generateJSON({
      systemPrompt,
      userPrompt,
      signal,
      responseSchema
    });

    let parsed;

    try {
      const candidate = normalizeAIResponse(parseAIJsonResponse(text));
      const validation = aiAnalysisResponseSchema.safeParse(candidate);

      if (!validation.success) {
        retryFeedback = withTruncationHint(
          `Schema validation failed: ${summarizeIssues(validation.error)}`,
          truncated
        );
        continue;
      }

      parsed = validation.data;
    } catch (error) {
      retryFeedback = withTruncationHint(
        `The response was not valid JSON (${String(error?.message || "parse error").slice(0, 120)}).`,
        truncated
      );
      continue;
    }

    if ((mode === "job" || includeJob) && !parsed.job) {
      retryFeedback = 'The job description was provided, but "job" was null. Extract the job requirements.';
      continue;
    }

    if (!includeJob) parsed.job = null;

    onValidated();

    return { parsed, provider: aiProvider };
  }

  throw new ApiError(
    502,
    "AI_INVALID_RESPONSE",
    "The AI provider returned a response that could not be validated. Please try again.",
    { retryable: true }
  );
}
