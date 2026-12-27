import { ApiError } from "../../utils/ApiError.js";
import { createOllamaProvider } from "./ollamaProvider.js";
import { createOpenAICompatibleProvider } from "./openAICompatibleProvider.js";
import { createOpenRouterProvider } from "./openRouterProvider.js";

export function resolveAIProviderName(env = process.env) {
  return String(env.AI_PROVIDER ?? "ollama").trim().toLowerCase() || "ollama";
}

export function createAIProvider(env = process.env, options = {}) {
  const providerName = resolveAIProviderName(env);

  if (providerName === "ollama") return createOllamaProvider(env, options);
  if (providerName === "openrouter" || providerName === "open-router" || providerName === "open_router") {
    return createOpenRouterProvider(env, options);
  }
  if (providerName === "openai" || providerName === "openai-compatible" || providerName === "openai_compatible") {
    return createOpenAICompatibleProvider(env, options);
  }

  throw new ApiError(
    503,
    "AI_PROVIDER_NOT_CONFIGURED",
    `Unsupported AI_PROVIDER "${providerName}". Use "ollama", "openrouter", or "openai-compatible".`,
    { retryable: false }
  );
}

/**
 * Safe provider summary for diagnostics/health checks. Never includes keys.
 */
export function getAIProviderStatus(env = process.env) {
  const providerName = resolveAIProviderName(env);
  try {
    const provider = createAIProvider(env);
    return { provider: provider.name, model: provider.model, configured: true };
  } catch {
    return { provider: providerName, model: null, configured: false };
  }
}

export { createOllamaProvider, createOpenAICompatibleProvider, createOpenRouterProvider };
