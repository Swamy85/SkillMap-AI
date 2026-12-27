import { DEFAULT_AI_TIMEOUT_MS } from "../../config/analysisConfig.js";
import { ApiError } from "../../utils/ApiError.js";

export function resolveTimeoutMs(env = process.env) {
  const configured = Number(env.AI_TIMEOUT_MS);
  return Number.isFinite(configured) && configured >= 1000 ? configured : DEFAULT_AI_TIMEOUT_MS;
}

export function resolvePositiveInt(value, fallback) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function validateProviderBaseUrl(baseUrl, envVarName) {
  let parsed;
  try {
    parsed = new URL(baseUrl);
  } catch {
    throw new ApiError(503, "AI_PROVIDER_NOT_CONFIGURED", `${envVarName} is not a valid URL. Check the server's AI configuration.`, {
      retryable: false
    });
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new ApiError(503, "AI_PROVIDER_NOT_CONFIGURED", `${envVarName} must use http or https.`, { retryable: false });
  }
}

/**
 * Sends a JSON POST to an AI provider with a hard timeout and client-abort
 * propagation. Provider error bodies are never logged or returned because they
 * may contain prompt content.
 */
export async function postProviderJSON({
  url,
  headers = {},
  body,
  env = process.env,
  fetchImpl = fetch,
  signal,
  providerName,
  model
}) {
  const timeoutMs = resolveTimeoutMs(env);
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) controller.abort();
    else signal.addEventListener("abort", onAbort, { once: true });
  }

  try {
    let response;
    try {
      response = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify(body),
        signal: controller.signal
      });
    } catch {
      if (signal?.aborted) {
        throw new ApiError(408, "ANALYSIS_ABORTED", "The analysis request was cancelled.", { retryable: true });
      }
      if (timedOut) {
        throw new ApiError(
          504,
          "AI_PROVIDER_TIMEOUT",
          `The AI provider did not respond within ${Math.round(timeoutMs / 1000)} seconds. Please try again.`,
          { retryable: true }
        );
      }
      throw new ApiError(
        503,
        "AI_PROVIDER_UNAVAILABLE",
        "The AI provider could not be reached. Check that the AI service is running and try again.",
        { retryable: true }
      );
    }

    if (!response.ok) {
      if (response.status === 404) {
        throw new ApiError(
          503,
          "AI_MODEL_UNAVAILABLE",
          `The configured AI model "${model}" is not available from the ${providerName} provider.`,
          { retryable: false }
        );
      }
      if (response.status === 401 || response.status === 403) {
        throw new ApiError(
          502,
          "AI_PROVIDER_AUTH_FAILED",
          "The AI provider rejected the server's credentials. Check the server's AI configuration.",
          { retryable: false }
        );
      }
      if (response.status === 429) {
        throw new ApiError(503, "AI_PROVIDER_BUSY", "The AI provider is busy or rate-limited. Please try again shortly.", {
          retryable: true
        });
      }
      const error = new ApiError(
        502,
        "AI_PROVIDER_ERROR",
        `The AI provider rejected the analysis request (HTTP ${response.status}). Please try again.`,
        { retryable: response.status >= 500 }
      );
      // Keep the upstream status for adapter-level decisions such as retrying
      // without optional parameters, without exposing the provider body.
      error.providerStatus = response.status;
      throw error;
    }

    try {
      return await response.json();
    } catch {
      if (timedOut) {
        throw new ApiError(504, "AI_PROVIDER_TIMEOUT", "The AI provider did not respond in time. Please try again.", {
          retryable: true
        });
      }
      throw new ApiError(502, "AI_INVALID_RESPONSE", "The AI provider returned an unreadable response. Please try again.", {
        retryable: true
      });
    }
  } finally {
    clearTimeout(timer);
    if (signal) signal.removeEventListener("abort", onAbort);
  }
}
