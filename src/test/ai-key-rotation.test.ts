import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// Keys added in the app are covered by saved-keys.test.ts; these tests use backend-secret keys only.
vi.mock('@/lib/saved-keys.server', () => ({ loadSavedKeys: async () => {}, savedKeysFor: () => [] }));

type MockBuilder = {
  middleware: () => MockBuilder;
  inputValidator: () => MockBuilder;
  handler: (handler: (args: unknown) => unknown) => (args: unknown) => unknown;
};

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder: MockBuilder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handler: (args: unknown) => unknown) => handler,
    };
    return builder;
  },
}));
vi.mock("@/lib/owner-access", () => ({ requireOwner: {} }));

beforeEach(() => { vi.stubEnv('UDC_VPS_AI_API_KEY', ''); });
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("automatic AI requests", () => {
  it('falls through empty research to the next key and never regenerates saved notes', async () => {
    for (const name of ['AIMLAPI_KEYS', 'BYTEZ_KEYS', 'OPENROUTER_KEYS', 'CHUTES_KEYS']) vi.stubEnv(name, '');
    vi.stubEnv('GROQ_KEYS', 'fixture-one,fixture-two');
    const fetchMock = vi.fn(async () => Response.json({ choices: [{ message: { content: fetchMock.mock.calls.length === 1 ? '[{}]' : '[{"summary":"Useful saved product notes"}]' } }] }));
    vi.stubGlobal('fetch', fetchMock);
    let saved: { dossier: string } | null = null;
    const chain = {
      select: () => chain, eq: () => chain,
      maybeSingle: async () => ({ data: saved, error: null }),
      upsert: async (row: { dossier: string }) => { saved = row; return { error: null }; },
    };
    const { researchInternal } = await import('@/lib/ai.server');
    const db = { from: () => chain } as unknown as Parameters<typeof researchInternal>[1];
    const data = { name: 'Sample bag', brand: 'Brand', info: '' };
    expect(await researchInternal(data, db, 'fixture-owner')).toMatchObject({ ok: true, dossier: 'Useful saved product notes' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(await researchInternal({ ...data, instructions: 'New priorities' }, db, 'fixture-owner')).toMatchObject({ ok: true, dossier: 'Useful saved product notes' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it("answers with the provider's second model when every key has used up the first model's allowance", async () => {
    for (const name of ['AIMLAPI_KEYS', 'BYTEZ_KEYS', 'OPENROUTER_KEYS', 'CHUTES_KEYS']) vi.stubEnv(name, '');
    vi.stubEnv('GROQ_KEYS', 'fixture-one,fixture-two');
    const models: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init: { body: string }) => {
      const model = String((JSON.parse(init.body) as { model: string }).model);
      models.push(model);
      return model.endsWith('120b')
        ? new Response('{"error":{"message":"Please try again in 14m24s."}}', { status: 429 })
        : Response.json({ choices: [{ message: { content: '[1]' } }] });
    }));
    const { anyChat } = await import('@/lib/ai.server');
    expect(await anyChat('prompt')).toMatchObject({ ok: true, content: '[1]' });
    expect(models).toEqual(['openai/gpt-oss-120b', 'openai/gpt-oss-120b', 'openai/gpt-oss-20b']);
  });

  it("returns Bytez's explicit server failure for isolated writing recovery without resubmitting", async () => {
    vi.stubEnv("BYTEZ_KEYS", "fixture-bytez");
    const fetchMock = vi.fn(async () => new Response("unavailable", { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    const { chat } = await import("@/lib/ai.server");
    const { retireUnavailableWriter } = await import("@/lib/writing-wave");
    const result = await chat("bytez", 0, "", "Synthetic private draft");
    expect(result).toMatchObject({ ok: false, status: 500 });
    expect(!result.ok && retireUnavailableWriter({ dead: false }, result)).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("tries independent Groq slots before other providers and uses the earliest reset after exhaustion", async () => {
    for (const name of ["BYTEZ_KEYS", "OPENROUTER_KEYS", "CHUTES_KEYS"]) vi.stubEnv(name, "");
    vi.stubEnv("GROQ_KEYS", "fixture-one,fixture-two");
    vi.stubEnv("AIMLAPI_KEYS", "fixture-other");
    const attempted: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      const key = new Headers(init?.headers).get("Authorization") ?? "";
      attempted.push(key);
      return new Response("", { status: 429, headers: { "retry-after": key.endsWith("fixture-two") ? "17" : "120" } });
    }));
    const { planDirectBrief } = await import("@/lib/ai.functions");
    const current = {
      perProduct: 1, brief: "Private drafts", tags: [], research: "Materials",
      settings: { length: "mixed" as const, emoji: "none" as const, names: "anonymous" as const, headings: "never" as const, storeName: "Mirage" },
    };
    const result = await planDirectBrief({ data: { instruction: "One private draft", products: ["Sample"], current } });
    // Groq keys are tried once per Groq model (rotation continues between models) before any other provider.
    expect(attempted).toEqual(["Bearer fixture-one", "Bearer fixture-two", "Bearer fixture-two", "Bearer fixture-one", "Bearer fixture-other"]);
    expect(result.ok).toBe(false);
    expect("retryAfterMs" in result && result.retryAfterMs).toBe(17000);
  });
  it("uses successive Groq slots for planning and preserves sequential fallback", async () => {
    // Synthetic fixtures only; never read or log real credentials in this test.
    for (const name of ["AIMLAPI_KEYS", "BYTEZ_KEYS", "OPENROUTER_KEYS", "CHUTES_KEYS"]) vi.stubEnv(name, "");
    vi.stubEnv("GROQ_KEYS", "fixture-one,fixture-two");
    const current = {
      perProduct: 1, brief: "Private writing samples", tags: [], research: "Materials",
      settings: { length: "mixed" as const, emoji: "none" as const, names: "anonymous" as const, headings: "never" as const, storeName: "Mirage" },
    };
    let active = 0;
    let peak = 0;
    let attempts = 0;
    const fetchMock = vi.fn(async (_url: unknown, _init: RequestInit) => {
      active++;
      peak = Math.max(peak, active);
      attempts++;
      await Promise.resolve();
      active--;
      if (attempts === 2) return new Response("", { status: 429, headers: { 'retry-after': '17' } });
      return Response.json({ choices: [{ message: { content: JSON.stringify([current]) } }] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const { planDirectBrief } = await import("@/lib/ai.functions");
    const data = { instruction: "Write one private draft", products: ["Sample product"], current };
    expect((await planDirectBrief({ data })).ok).toBe(true);
    expect((await planDirectBrief({ data })).ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const headers = fetchMock.mock.calls.map((call) => call[1].headers);
    expect(headers).toEqual([
      { "Content-Type": "application/json", Authorization: "Bearer fixture-one" },
      { "Content-Type": "application/json", Authorization: "Bearer fixture-two" },
      { "Content-Type": "application/json", Authorization: "Bearer fixture-one" },
    ]);
    expect(peak).toBe(1);
  });
  it("switches extraction to the next key after a rate-limit rejection", async () => {
    for (const name of ["AIMLAPI_KEYS", "BYTEZ_KEYS", "OPENROUTER_KEYS", "CHUTES_KEYS"]) vi.stubEnv(name, "");
    vi.stubEnv("GROQ_KEYS", "fixture-one,fixture-two");
    const attempted: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (!url.includes('chat/completions')) return url.includes('products.json') ? Response.json({ products: [] }) : new Response('Sample product page');
      const authorization = new Headers(init?.headers).get('Authorization') ?? '';
      attempted.push(authorization);
      if (attempted.length === 1) return new Response('', { status: 429, headers: { 'retry-after': '17' } });
      return Response.json({ choices: [{ message: { content: '["Sample bag"]' } }] });
    }));
    const { extractProducts } = await import('@/lib/ai.functions');
    const result = await extractProducts({ data: { url: 'https://example.test/collection' } });
    expect(result.ok).toBe(true);
    expect(attempted).toEqual(['Bearer fixture-one', 'Bearer fixture-two']);
  });
  it("switches fresh research to the next key while cached research makes no AI request", async () => {
    for (const name of ["AIMLAPI_KEYS", "BYTEZ_KEYS", "OPENROUTER_KEYS", "CHUTES_KEYS"]) vi.stubEnv(name, "");
    vi.stubEnv("GROQ_KEYS", "fixture-one,fixture-two");
    const attempted: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      attempted.push(new Headers(init?.headers).get('Authorization') ?? '');
      if (attempted.length === 1) return new Response('', { status: 429, headers: { 'retry-after': '17' } });
      return Response.json({ choices: [{ message: { content: '[{"summary":"Synthetic product notes"}]' } }] });
    }));
    let saved: { dossier: string } | null = null;
    type ResearchChain = {
      select: () => ResearchChain; eq: () => ResearchChain;
      maybeSingle: () => Promise<{ data: { dossier: string } | null; error: null }>;
      upsert: () => Promise<{ error: null }>;
    };
    const chain: ResearchChain = {
      select: () => chain, eq: () => chain,
      maybeSingle: async () => ({ data: saved, error: null }),
      upsert: async () => ({ error: null }),
    };
    const { researchProduct } = await import('@/lib/ai.functions');
    // The mock exposes the handler to test its context without bypassing real app auth.
    const handler = researchProduct as unknown as (args: {
      data: { name: string; brand: string; info: string };
      context: { userId: string; supabase: { from: () => typeof chain } };
    }) => Promise<{ ok: boolean; dossier?: string }>;
    const args = { data: { name: 'Sample bag', brand: '', info: '' }, context: { userId: 'test-owner', supabase: { from: () => chain } } };
    expect((await handler(args)).ok).toBe(true);
    expect(attempted).toEqual(['Bearer fixture-one', 'Bearer fixture-two']);
    saved = { dossier: 'Saved notes' };
    expect((await handler(args)).dossier).toBe('Saved notes');
    expect(attempted).toHaveLength(2);
  });

  it("retires a key whose account the provider has restricted, without stopping the run for other 400s", async () => {
    vi.stubEnv("GROQ_KEYS", "fixture-one");
    const { isKeyRejection } = await import("@/lib/writing-wave");
    const { chat } = await import("@/lib/ai.server");
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { message: "Organization has been restricted. Please reach out to support." } }, { status: 400 })));
    const restricted = await chat("groq", 0, "openai/gpt-oss-120b", "Sample");
    expect(restricted).toMatchObject({ ok: false, rejected: true });
    expect(!restricted.ok && isKeyRejection(restricted)).toBe(true);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: { message: "max_tokens is too large" } }, { status: 400 })));
    const invalid = await chat("groq", 0, "openai/gpt-oss-120b", "Sample");
    expect(!invalid.ok && isKeyRejection(invalid)).toBe(false);
    expect(isKeyRejection({ error: "Groq key 2 → 401: request unavailable" })).toBe(true);
  });
});
