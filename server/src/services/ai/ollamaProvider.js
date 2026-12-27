import {
  DEFAULT_OLLAMA_KEEP_ALIVE,
  DEFAULT_OLLAMA_NUM_CTX,
  DEFAULT_OLLAMA_NUM_PREDICT
} from "../../config/analysisConfig.js";
import { ApiError } from "../../utils/ApiError.js";
import { postProviderJSON, resolvePositiveInt, validateProviderBaseUrl } from "./request.js";

export function createOllamaProvider(env = process.env, options = {}) {
  const baseUrl = String(env.OLLAMA_BASE_URL ?? "").trim().replace(/\/+$/, "");
  const model = String(env.OLLAMA_MODEL ?? "").trim();

  if (!baseUrl || !model) {
    throw new ApiError(
      503,
      "AI_PROVIDER_NOT_CONFIGURED",
      "No AI provider is configured on the server. Set OLLAMA_BASE_URL and OLLAMA_MODEL to enable AI analysis and roadmap generation.",
      { retryable: false }
    );
  }

  validateProviderBaseUrl(baseUrl, "OLLAMA_BASE_URL");

  const numCtx = resolvePositiveInt(env.OLLAMA_NUM_CTX, DEFAULT_OLLAMA_NUM_CTX);
  const numPredict = resolvePositiveInt(env.OLLAMA_NUM_PREDICT, DEFAULT_OLLAMA_NUM_PREDICT);
  const keepAlive =
    typeof env.OLLAMA_KEEP_ALIVE === "string" && env.OLLAMA_KEEP_ALIVE.trim()
      ? env.OLLAMA_KEEP_ALIVE.trim()
      : DEFAULT_OLLAMA_KEEP_ALIVE;
  const fetchImpl = options.fetchImpl ?? fetch;
  const headers = {};
  if (env.OLLAMA_API_KEY) headers.Authorization = `Bearer ${env.OLLAMA_API_KEY}`;

  return {
    name: "ollama",
    model,

    async generateJSON({ systemPrompt, userPrompt, signal, responseSchema = null }) {
      const payload = await postProviderJSON({
        url: `${baseUrl}/api/chat`,
        headers,
        env,
        fetchImpl,
        signal,
        providerName: "Ollama",
        model,
        body: {
          model,
          stream: false,
          // Keep the model warm between the analysis call and the roadmap call
          // so the second request does not pay a cold-start penalty.
          keep_alive: keepAlive,
          // Ollama accepts either "json" or a JSON Schema object. Passing the
          // schema constrains the model to the expected structure.
          format: responseSchema ?? "json",
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt }
          ],
          options: {
            temperature: 0.1,
            top_p: 0.9,
            num_ctx: numCtx,
            num_predict: numPredict
          }
        }
      });

      const content = payload?.message?.content;
      if (typeof content !== "string" || !content.trim()) {
        throw new ApiError(502, "AI_INVALID_RESPONSE", "The AI provider returned an empty response. Please try again.", {
          retryable: true
        });
      }

      // done_reason "length" means num_predict was exhausted and the JSON was
      // cut off. Surface it so callers can ask the repair retry to be shorter.
      return { text: content, provider: "ollama", model, truncated: payload?.done_reason === "length" };
    }
  };
}
