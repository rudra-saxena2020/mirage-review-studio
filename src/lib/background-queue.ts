import { z } from 'zod';

export const queueSlotSchema = z.object({
  p: z.enum(['aimlapi', 'bytez', 'openrouter', 'groq', 'chutes']),
  keyIndex: z.number().int().min(0), dead: z.boolean(), availableAt: z.number().default(0),
});
export const queueSlotsSchema = z.array(queueSlotSchema).max(128);
export type QueueSlot = z.infer<typeof queueSlotSchema>;
export const queueControlSchema = z.object({
  enabled: z.boolean(), reason: z.string(), phase: z.enum(['idle', 'claimed', 'dispatched']),
  lease_expires: z.string().nullable(), updated_at: z.string(),
  job_id: z.string().uuid().nullable().default(null), next_at: z.string().default(''),
});
export type QueueControl = z.infer<typeof queueControlSchema>;

/** Saved checkpoint counts drive the display; no browser timer estimates writing progress. */
export function queueJobProgress(job: { products: string[]; perProduct: number; written: number; remaining?: { product: string; rating?: number }[] | undefined }) {
  const total = job.products.length * job.perProduct;
  const written = Math.min(total, Math.max(0, Math.floor(job.written)));
  const currentProduct = job.remaining?.[0]?.product ?? (written < total ? job.products[0] ?? null : null);
  return { total, written, percent: total ? Math.round((written / total) * 100) : 0, currentProduct };
}

/** A key the service definitely rejected (bad key, no credits, no access) is retired so the remaining keys keep writing. */
export const keyRejected = (status: number | undefined) => status === 401 || status === 402 || status === 403 || status === 404;

/** Only explicit rate-limit rejection permits automatic requeue. */
export function backgroundFailure(result: { error: string; status?: number; retryAfterMs?: number; unknown?: boolean; refusal?: boolean }): string {
  if (result.refusal) return 'The provider declined this content. Adjust the brief before starting new work.';
  if (result.status === 402) return 'Writing paused: service credits need attention.';
  if (result.status === 403) return 'Writing paused: provider access was denied. Restore access before resuming.';
  if (result.unknown) return 'A request was interrupted and may already have run. Review saved drafts before resuming.';
  return 'Writing paused: a request could not complete. Your saved drafts are kept.';
}

export function queueStatus(control: QueueControl | null, ready: boolean) {
  if (!ready) return 'Background awaiting activation';
  if (!control) return 'Ready';
  if (control.enabled) return 'Rudra is processing in background';
  if (control.phase !== 'idle' && control.lease_expires && Date.parse(control.lease_expires) > Date.now()) return 'Rudra is finishing the current wave';
  return control.reason || 'Paused';
}

export type QueueLogStep = 'writing' | 'research' | 'waiting' | 'paused' | 'finished';
/** One activity-log row per background step: counts and timings only, never keys, service names or review text. */
export function queueLogEntry(step: { userId: string; jobId: string; step: 'writing' | 'research' | 'waiting'; done: boolean; reason: string; detail?: string; product: string; saved: number; requests: number; rateLimited: number; keysOff: number; keysTotal: number; waitSeconds: number; durationMs: number }) {
  const kind: QueueLogStep = step.done ? 'finished' : step.reason ? 'paused' : step.step;
  return { user_id: step.userId, job_id: step.jobId, step: kind, product: step.product.slice(0, 200), saved: step.saved, requests: step.requests, rate_limited: step.rateLimited, keys_off: step.keysOff, keys_total: step.keysTotal, wait_seconds: Math.max(0, Math.round(step.waitSeconds)), duration_ms: Math.max(0, Math.round(step.durationMs)), note: (step.reason || step.detail || '').slice(0, 300) };
}

/** Why a writing step saved fewer drafts than it requested, without naming any key or service. */
export function queueLogDetail(counts: { retired: number; empty: number; similar: number; filtered: number }): string {
  const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  return [
    counts.retired && `${plural(counts.retired, 'key', 'keys')} switched off (no credits or access)`,
    counts.empty && `${plural(counts.empty, 'reply', 'replies')} empty or unreadable`,
    counts.similar && `${counts.similar} too similar to saved drafts`,
    counts.filtered && `${counts.filtered} broke a brief rule`,
  ].filter(Boolean).join(', ');
}

export type QueueLogLine = { id: number; at: string; step: QueueLogStep; product: string; saved: number; requests: number; rateLimited: number; keysOff: number; keysTotal: number; waitSeconds: number; durationMs: number; note: string };

/** Drafts the background run saved inside the last 10 and 60 minutes, and when it last saved one. */
export function queueLogSpeed(lines: Pick<QueueLogLine, 'at' | 'saved'>[], now: number) {
  let lastTen = 0, lastHour = 0, lastSavedAt: string | null = null;
  for (const line of lines) {
    const age = now - Date.parse(line.at);
    if (!line.saved || !(age >= 0)) continue;
    if (age <= 600_000) lastTen += line.saved;
    if (age <= 3_600_000) lastHour += line.saved;
    if (!lastSavedAt || Date.parse(line.at) > Date.parse(lastSavedAt)) lastSavedAt = line.at;
  }
  return { lastTen, lastHour, lastSavedAt };
}

/** Plain words for one log row, so a slow run explains itself. */
export function queueLogText(line: QueueLogLine): string {
  const seconds = (line.durationMs / 1000).toFixed(1);
  const keys = line.keysOff ? ` · ${line.keysTotal - line.keysOff} of ${line.keysTotal} keys working` : '';
  const wait = line.waitSeconds > 0 ? ` · next step in ${line.waitSeconds}s` : '';
  if (line.step === 'finished') return `Finished the queue${line.saved ? ` · saved ${line.saved}` : ''}`;
  if (line.step === 'paused') return `Paused: ${line.note || 'needs attention'}${line.saved ? ` · saved ${line.saved}` : ''}`;
  if (line.step === 'waiting') return `Every key is resting after its limit${wait}${keys}`;
  if (line.step === 'research') return `Researched ${line.product || 'a product'} in ${seconds}s${line.rateLimited ? ' · asked to wait' : ''}${wait}`;
  const limited = line.rateLimited ? ` · ${line.rateLimited} asked to wait` : '';
  return `Saved ${line.saved} of ${line.requests} requested${line.product ? ` · ${line.product}` : ''} · ${seconds}s${limited}${line.note ? ` · ${line.note}` : ''}${wait}${keys}`;
}
