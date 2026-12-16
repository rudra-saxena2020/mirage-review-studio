export const PROVIDERS = {
  aimlapi: { label: "AIML API", env: "AIMLAPI_KEYS", url: "https://api.aimlapi.com/v1/chat/completions", model: "gpt-4o-mini", models: ["gpt-4o-mini"] },
  bytez: { label: "Bytez", env: "BYTEZ_KEYS", url: "https://api.bytez.com/models/v2/openai/v1/chat/completions", model: "openai/gpt-4o-mini", models: ["openai/gpt-4o-mini"] },
  openrouter: { label: "OpenRouter", env: "OPENROUTER_KEYS", url: "https://openrouter.ai/api/v1/chat/completions", model: "openai/gpt-oss-120b", models: ["openai/gpt-oss-120b"] },
  // Groq counts each model's allowance separately, so writing with both doubles the usable budget.
  groq: { label: "Groq", env: "GROQ_KEYS", url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b", models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"] },
  chutes: { label: "Chutes", env: "CHUTES_KEYS", url: "https://llm.chutes.ai/v1/chat/completions", model: "deepseek-ai/DeepSeek-V3.2-TEE", models: ["deepseek-ai/DeepSeek-V3.2-TEE"] },
  vps: { label: "VPS Gemma", env: "UDC_VPS_AI_API_KEY", url: "https://connector-gateway.lovable.dev/udc_vps_ai/v1/chat/completions", model: "gemma3:12b", models: ["gemma3:12b"] },
} as const;
export type ProviderId = keyof typeof PROVIDERS;

/** Every model a provider may write with. The first entry is the primary used for research and probes. */
export function providerModels(provider: ProviderId): string[] {
  return [...PROVIDERS[provider].models];
}
