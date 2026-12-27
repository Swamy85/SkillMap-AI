import { ApiError } from "../../utils/ApiError.js";
import { createChatCompletionsProvider } from "./openAICompatibleProvider.js";

export const DEFAULT_OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
// OpenRouter's free router selects among currently available free models (and
// filters for models that support the request's features). Users can pin a
// specific `:free` model with OPENROUTER_MODEL instead.
export const DEFAULT_OPENROUTER_MODEL = "openrouter/free";

/**
 * Resolves the OpenRouter `reasoning` control from OPENROUTER_REASONING.
 * Many free OpenRouter models are reasoning models that spend 60s+ thinking on
 * the full extraction prompt, so reasoning is disabled by default. Accepted
 * values: off/disabled/false/none (default), auto/default/on/true (omit the
 * field and let the provider decide), minimal/low/medium/high (effort), or a
 * positive integer (reasoning max_tokens).
 */
export function resolveOpenRouterReasoning(env = process.env) {
  const value = String(env.OPENROUTER_REASONING ?? "").trim().toLowerCase();
  if (!value || ["off", "disabled", "false", "none"].includes(value)) return { enabled: false };
  if (["auto", "default", "on", "true"].includes(value)) return null;
  if (["minimal", "low", "medium", "high"].includes(value)) return { effort: value };
  if (/^\d+$/.test(value) && Number(value) > 0) return { max_tokens: Number(value) };
  return { enabled: false };
}

/**
 * Adapter for OpenRouter's OpenAI-compatible chat-completions API. Configure
 * with OPENROUTER_API_KEY; OPENROUTER_MODEL defaults to the free models router
 * and OPENROUTER_BASE_URL defaults to OpenRouter's public API.
 */
export function createOpenRouterProvider(env = process.env, options = {}) {
  const apiKey = String(env.OPENROUTER_API_KEY ?? "").trim();
  const model = String(env.OPENROUTER_MODEL ?? "").trim() || DEFAULT_OPENROUTER_MODEL;
  const baseUrl =
    String(env.OPENROUTER_BASE_URL ?? "").trim().replace(/\/+$/, "") || DEFAULT_OPENROUTER_BASE_URL;

  if (!apiKey) {
    throw new ApiError(
      503,
      "AI_PROVIDER_NOT_CONFIGURED",
      "No AI provider is configured on the server. Set OPENROUTER_API_KEY to enable OpenRouter analysis and roadmap generation.",
      { retryable: false }
    );
  }

  const headers = { "X-Title": "SkillMap-AI" };
  const siteUrl = String(env.OPENROUTER_SITE_URL ?? "").trim();
  if (siteUrl) headers["HTTP-Referer"] = siteUrl;

  const reasoning = resolveOpenRouterReasoning(env);

  return createChatCompletionsProvider({
    providerName: "openrouter",
    providerLabel: "OpenRouter",
    apiKey,
    model,
    baseUrl,
    baseUrlEnvName: "OPENROUTER_BASE_URL",
    headers,
    extraBody: reasoning ? { reasoning } : {},
    env,
    fetchImpl: options.fetchImpl ?? fetch
  });
}
