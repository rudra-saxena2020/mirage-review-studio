/** Every ready key writes at once; the cap only bounds one step's simultaneous requests. */
export const MAX_PARALLEL_WRITING = 24;
export type PendingRating = { product: string; rating: number };
export type WritingSlot = { dead: boolean; p?: string; availableAt?: number };

export function coolWritingSlot(slot: WritingSlot, retryAfterMs: number, now = Date.now()) {
  const delay = Number.isFinite(retryAfterMs) ? Math.max(1000, retryAfterMs) : 60_000;
  slot.availableAt = now + delay;
}

/** A key the provider refuses outright is retired for the run; this is separate from a service outage. */
export function isKeyRejection(result: { error: string; rejected?: boolean }) {
  return result.rejected === true || /→ 40[1-4]/.test(result.error);
}

/** Explicit server failures disable only this slot until Resume; never replay an unknown request outcome. */
export function retireUnavailableWriter(slot: WritingSlot, result: { error?: string; status?: number; unknown?: boolean }) {
  if (result.unknown || typeof result.status !== "number" || result.status < 500 || result.status > 599) return false;
  slot.dead = true;
  return true;
}

export const MAX_STALLED_WRITING_WAVES = 10;

/** Rate-limited waves that wrote nothing count as stalled; any written draft clears the count. */
export function nextStalledWaves(stalled: number, wrote: boolean, rateLimited: boolean) {
  if (wrote) return 0;
  return rateLimited ? stalled + 1 : stalled;
}

/** Empty responses stop a run only after consecutive failures; progress clears earlier failures. */
export function nextWritingFailures(current: number, failedBatches: number, wrote: boolean) {
  return wrote ? 0 : current + failedBatches;
}

/**
 * Most drafts one request may carry. Daily request and token quotas are the ceiling, and every request
 * repeats the whole prompt, so fuller requests yield more drafts per day; beyond this, drafts get shorter.
 */
export const MAX_WRITING_BATCH = 20;
/** Measured on the tuned VPS: a 20-draft queued job returns in about two and a half minutes, well inside the deadline. */
export const VPS_WRITING_BATCH = 20;

/** Output allowance for one writing request; providers reserve it against the per-minute budget up front. */
export function writingMaxTokens(count: number) {
  const reviews = Number.isFinite(count) ? Math.min(MAX_WRITING_BATCH, Math.max(1, Math.trunc(count))) : 8;
  return 300 + 280 * reviews;
}

/**
 * Largest batch whose prompt plus output allowance still fits one per-minute token budget; a request
 * above that budget is rejected outright, so long briefs get smaller batches.
 */
export function writingBatchSize(promptChars: number, tokensPerMinute = 8000) {
  if (!Number.isFinite(promptChars) || promptChars < 0) return 8;
  const fit = Math.floor((tokensPerMinute * 0.95 - Math.ceil(promptChars / 3) - 300) / 280);
  return Math.min(MAX_WRITING_BATCH, Math.max(1, fit));
}

/**
 * How long a key should rest after a successful request so its per-minute token budget can admit
 * another one. Providers admit a request only when prompt plus output allowance (`need`) is free;
 * `remaining` is the provider's figure at admission, before this request's output was counted.
 */
export function writingPaceMs(budget: { limit: number; remaining: number; completion: number; need: number }) {
  const { limit, remaining, completion } = budget;
  if (![limit, remaining, completion, budget.need].every(Number.isFinite) || limit <= 0 || budget.need <= 0) return 0;
  const need = Math.min(limit, budget.need);
  const left = remaining - completion;
  if (left >= need) return 0;
  return Math.min(60_000, Math.ceil(((need - left) / limit) * 60_000));
}

/** Rest a key after a successful request; never shortens a longer cooldown. */
export function paceWritingSlot(slot: WritingSlot, readyInMs: number, now = Date.now()) {
  if (!Number.isFinite(readyInMs) || readyInMs <= 0) return;
  slot.availableAt = Math.max(slot.availableAt ?? 0, now + readyInMs);
}

/** Keep a foreground run from blocking for more than a minute when every key is cooling down. */
export const MAX_WRITING_WAIT_MS = 60_000;

/** Wait only when no usable slot remains, until the earliest key reset (bounded, cancellable with Stop). */
export async function waitForWritingSlot(
  slots: WritingSlot[], stopped: () => boolean, waiting: (seconds: number) => void,
  sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)), now = Date.now,
) {
  const deadline = now() + MAX_WRITING_WAIT_MS;
  while (!stopped()) {
    const live = slots.filter(slot => !slot.dead);
    if (!live.length) return false;
    const delay = Math.min(...live.map(slot => Math.max(0, (slot.availableAt ?? 0) - now())));
    if (!delay) return true;
    const remainingWait = deadline - now();
    if (remainingWait <= 0) return false;
    waiting(Math.ceil(Math.min(delay, remainingWait) / 1000));
    await sleep(Math.min(1000, delay, remainingWait));
  }
  return false;
}

/** Reserve disjoint work before dispatch; callers checkpoint only after settlement. */
export function takeWritingWave<S extends WritingSlot>(pending: PendingRating[], slots: S[], turn: number, now = Date.now(), maxBatch = 8) {
  const live = slots.filter(slot => !slot.dead && (slot.availableAt ?? 0) <= now);
  // A minutes-long VPS job must never hold a settled wave open; it runs beside waves (takeSideBatch).
  const candidates = live.filter(slot => slot.p !== 'vps');
  const selected: S[] = [];
  const providers = new Set<string>();
  let traversed = 0;
  for (; traversed < candidates.length && selected.length < Math.min(MAX_PARALLEL_WRITING, pending.length); traversed++) {
    const slot = candidates[(turn + traversed) % candidates.length];
    if (!slot) continue;
    // Only Groq organization independence is confirmed. Other providers share one lane.
    if (slot.p && slot.p !== "groq") {
      if (providers.has(slot.p)) continue;
      providers.add(slot.p);
    }
    selected.push(slot);
  }
  const width = selected.length;
  const remaining = [...pending];
  const requests: { slot: S; batch: PendingRating[] }[] = [];
  if (!width) return { requests, remaining, nextTurn: turn };
  const batchSize = Math.min(maxBatch, Math.ceil(pending.length / width));
  for (let lane = 0; lane < width && remaining.length; lane++) {
    const slot = selected[lane];
    const first = remaining[0];
    if (!slot || !first) break;
    const batch: PendingRating[] = [];
    for (let i = 0; i < remaining.length && batch.length < batchSize;) {
      if (remaining[i]?.product === first.product) batch.push(...remaining.splice(i, 1));
      else i++;
    }
    requests.push({ slot, batch });
  }
  return { requests, remaining, nextTurn: turn + traversed };
}

/**
 * Whether the slow side writer should take work now: always when no fast writer is ready, otherwise only
 * while enough work is left that the fast writers would not finish it before the slow job returns.
 */
export function sideWriterShouldStart(pendingCount: number, fastReady: boolean, size = VPS_WRITING_BATCH) {
  return pendingCount > 0 && (!fastReady || pendingCount > size * 2);
}

/** Reserve one product's work from the end of the queue for the side writer, away from what waves take first. */
export function takeSideBatch(pending: PendingRating[], size = VPS_WRITING_BATCH) {
  const remaining = [...pending];
  const batch: PendingRating[] = [];
  const last = remaining[remaining.length - 1];
  if (!last) return { batch, remaining };
  for (let i = remaining.length - 1; i >= 0 && batch.length < size; i--) {
    if (remaining[i]?.product === last.product) batch.push(...remaining.splice(i, 1));
  }
  return { batch, remaining };
}

/** Drain every in-flight result, including failures, before progress can be saved. */
export async function runWritingWave<T, R>(requests: T[], execute: (request: T) => Promise<R>) {
  return Promise.allSettled(requests.map(async request => execute(request)));
}