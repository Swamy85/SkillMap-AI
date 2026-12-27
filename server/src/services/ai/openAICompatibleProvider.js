import { ApiError } from "../../utils/ApiError.js";
import { postProviderJSON, validateProviderBaseUrl } from "./request.js";

const isResponseFormatRejection = (error) =>
  error?.code === "AI_PROVIDER_ERROR" && (error.providerStatus === 400 || error.providerStatus === 422);

function buildRequestBody({ model, systemPrompt, userPrompt, jsonMode, extraBody }) {
  return {
    model,
    temperature: 0.1,
    ...extraBody,
    ...(jsonMode ? { response_format: { type: "json_object" } } : {}),
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt }
    ]
  };
}

/**
 * Shared OpenAI chat-completions transport used by the generic adapter and the
 * OpenRouter adapter. Sends `response_format: { type: "json_object" }` plus any
 * provider-specific `extraBody` fields first; if the endpoint rejects an
 * optional parameter (HTTP 400/422, common for some hosted models), it retries
 * once with only the core fields. The prompts still require JSON and the
 * existing parse/validation/repair loop handles malformed output.
 */
export function createChatCompletionsProvider({
  providerName,
  providerLabel,
  apiKey,
  model,
  baseUrl,
  baseUrlEnvName,
  headers = {},
  extraBody = {},
  env = process.env,
  fetchImpl = fetch
}) {
  validateProviderBaseUrl(baseUrl, baseUrlEnvName);
  const requestHeaders = { Authorization: `Bearer ${apiKey}`, ...headers };

  return {
    name: providerName,
    model,

    async generateJSON({ systemPrompt, userPrompt, signal }) {
      const send = (includeOptionalParams) =>
        postProviderJSON({
          url: `${baseUrl}/chat/completions`,
          headers: requestHeaders,
          env,
          fetchImpl,
          signal,
          providerName: providerLabel,
          model,
          body: buildRequestBody({
            model,
            systemPrompt,
            userPrompt,
            jsonMode: includeOptionalParams,
            extraBody: includeOptionalParams ? extraBody : {}
          })
        });

      let payload;
      try {
        payload = await send(true);
      } catch (error) {
        if (!isResponseFormatRejection(error)) throw error;
        payload = await send(false);
      }

      const choice = payload?.choices?.[0];
      const content = choice?.message?.content;
      if (typeof content !== "string" || !content.trim()) {
        throw new ApiError(502, "AI_INVALID_RESPONSE", "The AI provider returned an empty response. Please try again.", {
          retryable: true
        });
      }

      return {
        text: content,
        provider: providerName,
        model,
        truncated: choice?.finish_reason === "length"
      };
    }
  };
}

/**
 * Adapter for OpenAI and OpenAI-compatible chat-completions APIs. Configure with
 * OPENAI_API_KEY, OPENAI_MODEL, and optionally OPENAI_BASE_URL.
 */
export function createOpenAICompatibleProvider(env = process.env, options = {}) {
  const apiKey = String(env.OPENAI_API_KEY ?? "").trim();
  const model = String(env.OPENAI_MODEL ?? "").trim();
  const baseUrl = String(env.OPENAI_BASE_URL ?? "https://api.openai.com/v1").trim().replace(/\/+$/, "");

  if (!apiKey || !model) {
    throw new ApiError(
      503,
      "AI_PROVIDER_NOT_CONFIGURED",
      "No AI provider is configured on the server. Set OPENAI_API_KEY and OPENAI_MODEL to enable AI analysis and roadmap generation.",
      { retryable: false }
    );
  }

  return createChatCompletionsProvider({
    providerName: "openai-compatible",
    providerLabel: "OpenAI-compatible",
    apiKey,
    model,
    baseUrl,
    baseUrlEnvName: "OPENAI_BASE_URL",
    env,
    fetchImpl: options.fetchImpl ?? fetch
  });
}
