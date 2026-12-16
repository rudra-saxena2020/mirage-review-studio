import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { PROVIDERS, type ProviderId } from './ai-providers';
import { retryDelay } from './request-retry';
import { createKeyRotation } from './key-rotation';
import { writingPaceMs } from './writing-wave';
import { productResearchKey } from './generation-state';
import { loadSavedKeys, savedKeysFor } from './saved-keys.server';

export { loadSavedKeys };

/** Backend-secret keys first, then keys added from the Keys page; await loadSavedKeys() before reading positions. */
export const keysFor = (p: ProviderId) => p === 'vps'
  ? (process.env['UDC_VPS_AI_API_KEY'] && process.env['LOVABLE_API_KEY'] ? [process.env['UDC_VPS_AI_API_KEY']] : [])
  : [...new Set([...(process.env[PROVIDERS[p].env] ?? "").split(/[\s,;]+/).map((k) => k.trim().replace(/^["']|["']$/g, "")).filter(Boolean), ...savedKeysFor(p)])];
export const rotatingOrder = createKeyRotation();
export const providerOrder = (Object.keys(PROVIDERS) as ProviderId[]).sort((a, b) => Number(b === "groq") - Number(a === "groq"));

const VPS_JOBS_URL = 'https://connector-gateway.lovable.dev/udc_vps_ai/generate/jobs';
const VPS_HEALTH_URL = 'https://connector-gateway.lovable.dev/udc_vps_ai/health';
const VPS_BUSY = 'VPS Gemma is busy or not answering, so the other writers continue without it. Ask your VPS administrator to check its writing service.';
const VPS_BUSY_REST_MS = 3 * 60_000;
const VPS_QUEUED_LIMIT_MS = 3 * 60_000;
const VPS_INTERRUPTED = 'VPS Gemma was interrupted and may still be processing. No automatic retry was started; check your VPS before resuming.';

/**
 * The gateway drops any single request after about a minute, far less than CPU writing takes, so the VPS
 * writes through its queued-job endpoint and short status reads. One job is submitted; it is never resubmitted.
 */
export async function vpsChat(key: string, prompt: string, maxTokens: number, sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)), now = Date.now) {
  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env['LOVABLE_API_KEY']}`, 'X-Connection-Api-Key': key };
  const deadline = now() + 600_000;
  let jobId = '';
  // Never add to a queue that is not moving: an unanswered or backed-up server rests this lane and keeps its work.
  try {
    const res = await fetch(VPS_HEALTH_URL, { headers, signal: AbortSignal.timeout(10_000) });
    const health = res.ok ? (await res.json()) as { ok?: boolean; queued_jobs?: number } : {};
    if (health.ok !== true || Number(health.queued_jobs ?? 0) > 0) return { ok: false as const, error: VPS_BUSY, retryAfterMs: VPS_BUSY_REST_MS };
  } catch { return { ok: false as const, error: VPS_BUSY, retryAfterMs: VPS_BUSY_REST_MS }; }
  const submitted = now();
  try {
    const res = await fetch(VPS_JOBS_URL, { method: 'POST', headers, signal: AbortSignal.timeout(30_000), body: JSON.stringify({
      model: 'fast', temperature: 1, max_tokens: maxTokens, json_output: false, // strict JSON mode aborted long answers on the VPS ("token repeat limit"); plain answers parse
      prompt: `You write fictional, private AI-generated review drafts, never genuine customer testimonials. Follow instructions exactly.\n\n${prompt}\n\nReturn one JSON object with a "reviews" property containing the requested array, as compact JSON on a single line with straight double quotes. No markdown, line breaks, indentation or other text.`,
    }) });
    if (!res.ok) return { ok: false as const, error: `VPS Gemma → ${res.status}: request unavailable`, status: res.status };
    jobId = String(((await res.json()) as { job_id?: string }).job_id ?? '');
  } catch { return { ok: false as const, error: VPS_INTERRUPTED, unknown: true }; }
  if (!/^[\w-]+$/.test(jobId)) return { ok: false as const, error: VPS_INTERRUPTED, unknown: true };
  while (now() < deadline) {
    await sleep(8000);
    let job: { status?: string; text?: string; finish_reason?: string };
    try {
      const res = await fetch(`${VPS_JOBS_URL}/${jobId}`, { headers, signal: AbortSignal.timeout(20_000) });
      if (res.status === 404) return { ok: false as const, error: VPS_INTERRUPTED, unknown: true };
      if (!res.ok) continue;
      job = (await res.json()) as typeof job;
    } catch { continue; } // A missed status read does not lose the job; read again.
    // A job still waiting its turn after three minutes means the server is stuck; stop waiting on it.
    if (job.status === 'queued' && now() - submitted > VPS_QUEUED_LIMIT_MS) return { ok: false as const, error: VPS_BUSY, retryAfterMs: VPS_BUSY_REST_MS };
    if (job.status === 'queued' || job.status === 'running') continue;
    if (job.status !== 'done') return { ok: false as const, error: 'VPS Gemma could not finish this request. Check your VPS before resuming.', unknown: true };
    if (job.finish_reason === 'length') return { ok: false as const, error: 'VPS Gemma reached its answer limit. Shorten the draft length or brief before resuming.' };
    return { ok: true as const, content: String(job.text ?? ''), readyInMs: 0 };
  }
  return { ok: false as const, error: VPS_INTERRUPTED, unknown: true };
}

export async function chat(provider: ProviderId, keyIndex: number, model: string, prompt: string, maxTokens = 3000, background = false) {
  const p = PROVIDERS[provider];
  await loadSavedKeys();
  const keys = keysFor(provider);
  const key = keys[keyIndex % Math.max(1, keys.length)];
  if (!key) return { ok: false as const, error: `${p.label}: no key saved` };
  if (provider === 'vps') return vpsChat(key, prompt, maxTokens);
  try {
    const res = await fetch(p.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      // Groq's reasoning model otherwise spends most of a key's per-minute budget thinking, sometimes leaving no answer.
      body: JSON.stringify({ model: model || p.model, temperature: 1, max_tokens: maxTokens, ...(provider === "groq" ? { reasoning_effort: "low" } : {}), messages: [
        { role: "system", content: "You write authentic, varied customer reviews and follow instructions exactly. Reply ONLY with a JSON array." },
        { role: "user", content: prompt },
      ] }),
      ...(background ? {} : { signal: AbortSignal.timeout(90_000) }),
    });
    const text = await res.text();
    if (!res.ok) {
      if (res.status === 429) return { ok: false as const, error: "This key is rate-limited.", retryAfterMs: retryDelay(res.headers, text) };
      // A provider that has shut the key's account answers 400; that key is unusable, not the request.
      const rejected = res.status === 400 && /organi[sz]ation has been restricted|account.{0,40}(restricted|suspended|deactivated)/i.test(text);
      return { ok: false as const, error: `${p.label} key ${keyIndex + 1} → ${res.status}: request unavailable`, status: res.status, ...(rejected ? { rejected: true as const } : {}) };
    }
    const j = JSON.parse(text) as { usage?: { completion_tokens?: number; prompt_tokens?: number }; choices?: { message?: { content?: string; refusal?: string }; finish_reason?: string }[] };
    if (j.choices?.[0]?.message?.refusal || j.choices?.[0]?.finish_reason === 'content_filter') return { ok: false as const, error: 'The provider declined this content.', refusal: true };
    const readyInMs = writingPaceMs({
      limit: Number(res.headers.get("x-ratelimit-limit-tokens")), remaining: Number(res.headers.get("x-ratelimit-remaining-tokens")),
      completion: Number(j.usage?.completion_tokens), need: Number(j.usage?.prompt_tokens) + maxTokens,
    });
    return { ok: true as const, content: String(j.choices?.[0]?.message?.content ?? ""), readyInMs };
  } catch (e) {
    return { ok: false as const, error: `${p.label}: ${e instanceof Error ? e.message : "request failed"}`, unknown: true };
  }
}

export async function anyChat(prompt: string, background = false) {
  let rateLimit: { ok: false; error: string; retryAfterMs: number } | undefined;
  await loadSavedKeys();
  for (const p of providerOrder) {
    if (background && p === 'vps') continue;
    for (const i of rotatingOrder(p, keysFor(p).length)) {
      const r = await chat(p, i, PROVIDERS[p].model, prompt, 3000, background);
      if (r.ok && r.content.trim()) return r;
      // A definite key rejection (no credits, no access) falls through to the next key; only uncertain outcomes stop.
      if (background && !r.ok && ("unknown" in r || "refusal" in r)) return r;
      const retryAfterMs = !r.ok && "retryAfterMs" in r ? r.retryAfterMs : 0;
      if (retryAfterMs && (!rateLimit || retryAfterMs < rateLimit.retryAfterMs)) {
        rateLimit = { ok: false, error: "All available keys are rate-limited. Try again later; your completed drafts and queued work are kept.", retryAfterMs };
      }
    }
  }
  return rateLimit ?? { ok: false as const, error: "Rudra is unavailable. Please check the saved service credits or try again later." };
}

export async function researchInternal(data: { name: string; brand: string; info: string; instructions?: string }, db: SupabaseClient<Database>, userId: string, background = false) {
    const productKey = productResearchKey(data.name, data.brand);
    const { data: saved, error: readError } = await db.from('private_product_research')
      .select('dossier').eq('user_id', userId).eq('product_key', productKey).maybeSingle();
    if (readError) return { ok: false as const, error: "Your saved product research could not be opened. Please try again." };
    if (saved) return { ok: true as const, dossier: saved.dossier, readyInMs: 0 };
    const prompt = `Research this luxury product so it can be described accurately in customer reviews.
Product: ${data.brand ? data.brand + " " : ""}${data.name}
Store description (may be empty): ${data.info || "—"}
Research priorities: ${data.instructions || "Materials, size, practical details and fit."}
Return ONLY a JSON array with ONE object: [{"summary":"1 sentence what it is","materials":"...","size_fit":"...","details":["5-7 concrete details: hardware, closure, colours, logo, lining, comfort, capacity"],"praise":["3 things owners love"],"gripes":["3 realistic minor complaints"]}]
Be specific and factual; if unsure, describe what is typical for this model.`;
    const result = await anyChat(prompt, background);
    if (!result.ok) return result;
    const out = result.content;
    const m = out.match(/\[[\s\S]*\]|\{[\s\S]*\}/);
    let dossier: string;
    try {
      const v = JSON.parse(m?.[0] ?? "") as { summary?: string; materials?: string; size_fit?: string; details?: string[]; praise?: string[]; gripes?: string[] } | { summary?: string; materials?: string; size_fit?: string; details?: string[]; praise?: string[]; gripes?: string[] }[];
      const o = Array.isArray(v) ? v[0] : v;
      if (!o) throw new Error("Empty research");
      const lines = [o.summary, o.materials && `Materials: ${o.materials}`, o.size_fit && `Size/fit: ${o.size_fit}`, o.details?.length && `Details: ${o.details.join("; ")}`, o.praise?.length && `Owners love: ${o.praise.join("; ")}`, o.gripes?.length && `Minor gripes: ${o.gripes.join("; ")}`].filter(Boolean);
      dossier = lines.join("\n");
    } catch { dossier = out.slice(0, 1500); }
    if (!dossier.trim()) return { ok: false as const, error: "Rudra returned empty research. Please retry this product." };
    const { error: saveError } = await db.from('private_product_research').upsert({
      user_id: userId, product_key: productKey, product_name: data.name, dossier,
    }, { onConflict: 'user_id,product_key', ignoreDuplicates: true });
    if (saveError) return { ok: false as const, error: "Product research could not be saved. Please try again." };
    return { ok: true as const, dossier, readyInMs: result.readyInMs };
}
