export const PROVIDERS = {
  aimlapi: { label: "AIML API", env: "AIMLAPI_KEYS", url: "https://api.aimlapi.com/v1/chat/completions", model: "gpt-4o-mini" },
  bytez: { label: "Bytez", env: "BYTEZ_KEYS", url: "https://api.bytez.com/models/v2/openai/v1/chat/completions", model: "openai/gpt-4o-mini" },
  openrouter: { label: "OpenRouter", env: "OPENROUTER_KEYS", url: "https://openrouter.ai/api/v1/chat/completions", model: "openai/gpt-oss-120b" },
  groq: { label: "Groq", env: "GROQ_KEYS", url: "https://api.groq.com/openai/v1/chat/completions", model: "openai/gpt-oss-120b" },
  chutes: { label: "Chutes", env: "CHUTES_KEYS", url: "https://llm.chutes.ai/v1/chat/completions", model: "deepseek-ai/DeepSeek-V3.2-TEE" },
} as const;
export type ProviderId = keyof typeof PROVIDERS;
