// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
// Keys added in the app are covered by saved-keys.test.ts; these tests use backend-secret keys only.
vi.mock('@/lib/saved-keys.server', () => ({ loadSavedKeys: async () => {}, savedKeysFor: () => [] }));
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { processBackgroundQueue } from '@/lib/background-queue.server';
import { backgroundFailure, keyRejected } from '@/lib/background-queue';
import { resumedJob, savedJobSnapshotSchema, jobSnapshotSchema } from '@/lib/drafts';

const jobId = '821226f0-38bc-4a55-b3b3-cda0788a8000';
const userId = '821226f0-38bc-4a55-b3b3-cda0788a8001';
const token = '821226f0-38bc-4a55-b3b3-cda0788a8002';
const snapshot = { id: jobId, brand: 'Sample', products: ['Bag'], perProduct: 40, req: 'Private samples', tags: [], research: 'Materials', banned: [], productContext: [{ name: 'Bag', info: 'Original description' }], st: { length: 'short' as const, emoji: 'none' as const, names: 'anonymous' as const, headings: 'never' as const, storeName: 'Mirage' } };
const ratings = Array.from({ length: 40 }, () => ({ product: 'Bag', rating: 5 }));
const claim = { userId, token, job: { id: jobId, snapshot, progress: { written: 0, remaining: ratings } }, slots: [], turn: 0, stalled: 0, failures: 0 };
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

function fixture(options: { idle?: boolean; paused?: boolean; status?: number; unknown?: boolean; duplicate?: boolean; missingResearch?: boolean } = {}) {
  for (const name of ['AIMLAPI_KEYS', 'BYTEZ_KEYS', 'OPENROUTER_KEYS', 'CHUTES_KEYS']) vi.stubEnv(name, '');
  vi.stubEnv('GROQ_KEYS', 'fixture-1,fixture-2,fixture-3,fixture-4');
  let calls = 0, active = 0, peak = 0;
  const checkpoints: Record<string, unknown>[] = [];
  const logs: Record<string, unknown>[] = [];
  const dbFetch: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.includes('/rpc/claim_private_queue')) return Response.json(options.idle ? null : claim);
    if (url.includes('/rpc/dispatch_private_queue')) return Response.json(!options.paused);
    if (url.includes('/rpc/finish_private_queue')) { checkpoints.push(JSON.parse(String(init?.body)) as Record<string, unknown>); return Response.json(null); }
    if (url.includes('/rpc/abort_private_queue')) return Response.json(null);
    if (url.includes('private_product_research')) return Response.json(options.missingResearch ? [] : [{ product_key: 'sample bag', dossier: 'Saved notes' }]);
    if (url.includes('private_queue_log')) { logs.push(JSON.parse(String(init?.body)) as Record<string, unknown>); return Response.json(null, { status: 201 }); }
    if (url.includes('private_drafts')) return Response.json([]);
    throw new Error('Unexpected fixture database request');
  };
  vi.stubGlobal('fetch', async () => {
    calls++; active++; peak = Math.max(peak, active);
    await Promise.resolve(); active--;
    if (options.unknown) throw new Error('Synthetic network interruption');
    if (options.status) return new Response('', { status: options.status, headers: { 'retry-after': '17' } });
    return Response.json({ choices: [{ message: { content: JSON.stringify([{ rating: 5, name: 'Customer', heading: '', review: 'A distinctive synthetic writing fixture about the clasp and lining.' }]) } }] });
  });
  const db = createClient<Database>('http://queue.fixture', 'fixture-publishable', { auth: { persistSession: false }, global: { fetch: dbFetch } });
  return { db, checkpoints, logs, calls: () => calls, peak: () => peak };
}

describe('bounded private background queue', () => {
  it('does no provider work when no durable claim is acquired', async () => {
    const f = fixture({ idle: true });
    expect(await processBackgroundQueue(f.db)).toEqual({ processed: false });
    expect(f.calls()).toBe(0);
  });
  it('checks pause state immediately before dispatch and keeps all pending work', async () => {
    const f = fixture({ paused: true });
    await processBackgroundQueue(f.db);
    expect(f.calls()).toBe(0);
    expect(f.checkpoints[0]?.['p_progress']).toEqual({ state: 'running', written: 0, remaining: ratings });
  });
  it('logs each writing step with what it saved and nothing about keys', async () => {
    const f = fixture();
    await processBackgroundQueue(f.db);
    const saved = (f.checkpoints[0]?.['p_drafts'] as unknown[]).length;
    expect(f.logs).toHaveLength(1);
    expect(f.logs[0]).toMatchObject({ step: 'writing', product: 'Bag', saved, requests: 4, rate_limited: 0, keys_total: 4, keys_off: 0 });
    expect(JSON.stringify(f.logs[0])).not.toMatch(/fixture-|groq/i);
  });
  it('runs only one wave with every ready key and merges into one duplicate pool', async () => {
    const f = fixture();
    await processBackgroundQueue(f.db);
    expect(f.calls()).toBe(4);
    expect(f.peak()).toBe(4);
    const progress = f.checkpoints[0]?.['p_progress'] as { written: number; remaining: unknown[] };
    expect(progress.written).toBe(1);
    expect(progress.remaining).toHaveLength(39);
    expect(f.checkpoints[0]?.['p_drafts']).toHaveLength(1);
  });
  it('persists explicit rate-limit cooldowns and requeues the rejected ratings first', async () => {
    const f = fixture({ status: 429 });
    const now = Date.now();
    await processBackgroundQueue(f.db);
    const progress = f.checkpoints[0]?.['p_progress'] as { written: number; remaining: typeof ratings };
    expect(progress.remaining).toEqual(ratings);
    expect(progress.written).toBe(0);
    const slots = f.checkpoints[0]?.['p_slots'] as { availableAt: number }[];
    expect(slots).toHaveLength(4);
    expect(slots.every(slot => slot.availableAt >= now + 17000)).toBe(true);
    expect(f.checkpoints[0]?.['p_stalled']).toBe(1);
    expect(f.checkpoints[0]?.['p_reason']).toBe('');
  });
  it('pauses an uncertain provider outcome without automatically replaying it', async () => {
    const f = fixture({ unknown: true });
    await processBackgroundQueue(f.db);
    expect(f.calls()).toBe(4);
    expect(f.checkpoints[0]?.['p_reason']).toContain('may already have run');
    const progress = f.checkpoints[0]?.['p_progress'] as { remaining: unknown[] };
    expect(progress.remaining).toHaveLength(40);
  });
  it('retires rejected keys and keeps the queue running for the remaining keys', async () => {
    const f = fixture({ status: 402 });
    await processBackgroundQueue(f.db);
    expect(f.calls()).toBe(4);
    expect(f.checkpoints[0]?.['p_reason']).toBe('');
    expect((f.checkpoints[0]?.['p_slots'] as { dead: boolean }[]).every(slot => slot.dead)).toBe(true);
    expect((f.checkpoints[0]?.['p_progress'] as { remaining: unknown[] }).remaining).toHaveLength(40);
  });
  it('does at most one uncached product research operation in a run, trying each key once', async () => {
    const f = fixture({ missingResearch: true, status: 403 });
    await processBackgroundQueue(f.db);
    expect(f.calls()).toBe(4);
    expect(f.checkpoints[0]?.['p_reason']).toContain('could not complete');
  });
  it('preserves running background status and pending work across page reloads', () => {
    const job = { ...snapshot, state: 'running' as const, written: 1, remaining: ratings, background: true };
    expect(resumedJob(job)).toEqual(job);
  });
  it('snapshots new product descriptions without rewriting historical snapshots', () => {
    const saved = jobSnapshotSchema.parse(snapshot);
    const edited = { ...snapshot, productContext: [{ name: 'Bag', info: 'Changed later' }] };
    expect(saved.productContext?.[0]?.info).toBe('Original description');
    expect(jobSnapshotSchema.parse(edited).productContext?.[0]?.info).toBe('Changed later');
    const { productContext: _context, ...old } = snapshot;
    expect(savedJobSnapshotSchema.parse(old)).toEqual(old);
  });
  it('does not treat credits, policy denial or content refusal as rate-limit retries', () => {
    expect(backgroundFailure({ error: '', status: 402 })).toContain('credits');
    expect(backgroundFailure({ error: '', status: 403 })).toContain('access was denied');
    expect(backgroundFailure({ error: '', refusal: true })).toContain('declined this content');
  });

  it('retires a key without credits or access instead of pausing the whole queue', () => {
    expect([401, 402, 403, 404].map(keyRejected)).toEqual([true, true, true, true]);
    expect([429, 500, undefined].map(keyRejected)).toEqual([false, false, false]);
  });
});
