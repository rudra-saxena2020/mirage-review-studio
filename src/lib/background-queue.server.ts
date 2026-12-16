import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import type { Database, Json } from '@/integrations/supabase/types';
import { savedJobSnapshotSchema, jobProgressSchema } from './drafts';
import { queueSlotsSchema, backgroundFailure, keyRejected, queueLogEntry, queueLogDetail, type QueueSlot } from './background-queue';
import { chat, keysFor, loadSavedKeys, providerOrder, researchInternal } from './ai.server';
import { PROVIDERS } from './ai-providers';
import { buildPrompt, hasBanned, parseDraftOutput } from './draft-writing';
import { acceptDraft, productResearchKey } from './generation-state';
import { planRatings, type Review } from './reviews';
import { coolWritingSlot, paceWritingSlot, takeWritingWave, runWritingWave, writingMaxTokens, nextStalledWaves, MAX_STALLED_WRITING_WAVES } from './writing-wave';

const claimSchema = z.object({
  userId: z.string().uuid(), token: z.string().uuid(),
  job: z.object({ id: z.string().uuid(), snapshot: savedJobSnapshotSchema, progress: z.unknown() }),
  slots: queueSlotsSchema, turn: z.number().int(), stalled: z.number().int(), failures: z.number().int(),
});
const json = (value: unknown): Json => JSON.parse(JSON.stringify(value));

/** One invocation owns at most one research item or one settled writing wave. */
export async function processBackgroundQueue(db: SupabaseClient<Database>) {
  const claimed = await db.rpc('claim_private_queue');
  if (claimed.error) throw new Error('Queue claim failed');
  if (!claimed.data) return { processed: false };
  await loadSavedKeys();
  const identity = z.object({ userId: z.string().uuid(), token: z.string().uuid() }).parse(claimed.data);
  try {
    const claim = claimSchema.parse(claimed.data);
    const job = claim.job.snapshot;
    const progress = jobProgressSchema.parse({ ...(typeof claim.job.progress === 'object' && claim.job.progress ? claim.job.progress : {}), state: 'running', written: (claim.job.progress && typeof claim.job.progress === 'object' && 'written' in claim.job.progress) ? claim.job.progress.written : 0 });
    let pending = progress.remaining ?? job.products.flatMap(product => planRatings(job.perProduct).map(rating => ({ product, rating })));
    let written = progress.written, turn = claim.turn, stalled = claim.stalled, failures = claim.failures;
    let reason = '', delay = 0;
    const started = Date.now();
    let step: 'writing' | 'research' | 'waiting' = 'waiting', product = '', requests = 0, rateLimited = 0, retired = 0, empty = 0, similar = 0, filtered = 0;
    const drafts: Review[] = [];
    // The slow VPS writer is foreground-only; the scheduled runtime remains retired.
    const slots: QueueSlot[] = providerOrder.filter((p): p is Exclude<typeof p, 'vps'> => p !== 'vps').flatMap(p => Array.from({ length: Math.min(128, keysFor(p).length) }, (_, keyIndex) => {
      const saved = claim.slots.find(slot => slot.p === p && slot.keyIndex === keyIndex);
      return saved ?? { p, keyIndex, dead: false, availableAt: 0 };
    }));
    if (slots.length > 128) throw new Error('Too many configured slots');
    const finish = async () => {
      const args = { p_user: claim.userId, p_token: claim.token, p_progress: json({ state: !pending.length ? 'done' : 'running', written, remaining: pending }), p_drafts: json(drafts), p_slots: json(slots), p_turn: turn, p_stalled: stalled, p_failures: failures, p_reason: reason, p_delay: delay };
      let result = await db.rpc('finish_private_queue', args);
      // An identical checkpoint retry is safe; never repeat the provider calls.
      if (result.error) result = await db.rpc('finish_private_queue', args);
      if (result.error) throw new Error('Queue checkpoint failed');
      // The activity log is best-effort: a failed log line must never undo or repeat saved work.
      try {
        await db.from('private_queue_log').insert(queueLogEntry({ userId: claim.userId, jobId: claim.job.id, step, done: !pending.length, reason, detail: queueLogDetail({ retired, empty, similar, filtered }), product, saved: drafts.length, requests, rateLimited, keysOff: slots.filter(slot => slot.dead).length, keysTotal: slots.length, waitSeconds: delay, durationMs: Date.now() - started }));
        if (Math.random() < 0.02) await db.from('private_queue_log').delete().eq('user_id', claim.userId).lt('created_at', new Date(Date.now() - 3 * 86_400_000).toISOString());
      } catch { /* ignored */ }
    };
    if (!pending.length) { await finish(); return { processed: true }; }
    if (!slots.length) { reason = 'No writing keys are available.'; await finish(); return { processed: true }; }

    const research = await db.from('private_product_research').select('product_key,dossier').eq('user_id', claim.userId);
    if (research.error) throw new Error('Saved research could not be opened');
    const notes = new Map((research.data ?? []).map(row => [row.product_key, row.dossier]));
    const missing = job.products.find(name => pending.some(item => item.product === name) && !notes.has(productResearchKey(name, job.brand)));
    if (missing) {
      step = 'research'; product = missing;
      const context = job.productContext?.find(product => product.name === missing);
      if (!context && !job.productContext) {
        reason = 'This older job has no saved product description or research. Research its product first, or add it as a new queue item.';
      } else {
        const dispatched = await db.rpc('dispatch_private_queue', { p_user: claim.userId, p_token: claim.token });
        if (dispatched.error) throw new Error('Queue dispatch failed');
        if (dispatched.data) {
          requests = 1;
          const result = await researchInternal({ name: missing, brand: job.brand, info: context?.info ?? '', instructions: job.research }, db, claim.userId, true);
          if (!result.ok) {
            if ('retryAfterMs' in result && typeof result.retryAfterMs === 'number') { delay = Math.ceil(result.retryAfterMs / 1000); stalled++; rateLimited = 1; }
            else reason = backgroundFailure(result);
          } else delay = Math.ceil(result.readyInMs / 1000);
        }
      }
      if (stalled >= MAX_STALLED_WRITING_WAVES) reason = 'Every key stayed rate-limited. Your progress is saved; resume later.';
      await finish(); return { processed: true };
    }

    const pool: Review[] = [];
    for (let page = 0; page < 100; page++) {
      const history = await db.from('private_drafts').select('id,product,brand,heading,body,draft_name,rating,model').eq('user_id', claim.userId).order('created_at').order('id').range(page * 1000, page * 1000 + 999);
      if (history.error) throw new Error('Duplicate history could not be read');
      for (const row of history.data ?? []) pool.push({ id: row.id, product: row.product, brand: row.brand, heading: row.heading, review: row.body, name: row.draft_name, rating: Number(row.rating), model: row.model });
      if ((history.data ?? []).length < 1000) break;
      if (page === 99) throw new Error('Duplicate history exceeds the bounded scan');
    }
    // Scheduled checks must save within a short invocation; use one review per distinct key.
    const wave = takeWritingWave(pending, slots, turn, Date.now(), 1);
    if (!wave.requests.length) {
      const live = slots.filter(slot => !slot.dead);
      // Clearing the retired flags lets an explicit Resume probe every key again.
      if (!live.length) { reason = 'Every writing key was rejected. Check service credits and access before resuming.'; for (const slot of slots) slot.dead = false; }
      else delay = Math.max(1, Math.ceil((Math.min(...live.map(slot => slot.availableAt)) - Date.now()) / 1000));
      await finish(); return { processed: true };
    }
    const dispatched = await db.rpc('dispatch_private_queue', { p_user: claim.userId, p_token: claim.token });
    if (dispatched.error) throw new Error('Queue dispatch failed');
    if (!dispatched.data) { await finish(); return { processed: true }; }
    step = 'writing'; product = wave.requests[0]?.batch[0]?.product ?? ''; requests = wave.requests.length;
    const results = await runWritingWave(wave.requests, async ({ slot, batch }) => {
      const name = batch[0]?.product;
      if (!name) throw new Error('Missing wave product');
      const context = job.productContext?.find(product => product.name === name);
      return chat(slot.p, slot.keyIndex, PROVIDERS[slot.p].model, buildPrompt(job.brand, { name, info: context?.info ?? '', dossier: notes.get(productResearchKey(name, job.brand)) ?? '' }, batch.map(item => item.rating), pool.map(draft => draft.heading).filter(Boolean), job.req, job.st, job.tags, job.banned), writingMaxTokens(batch.length), true);
    });
    pending = [...wave.remaining]; turn = wave.nextTurn;
    const retryFirst: typeof pending = [];
    let limited = false;
    for (let index = 0; index < wave.requests.length; index++) {
      const request = wave.requests[index];
      if (!request) continue;
      const settled = results[index];
      const result = settled?.status === 'fulfilled' ? settled.value : { ok: false as const, error: 'Request interrupted', unknown: true };
      if (!result.ok) {
        if ('retryAfterMs' in result && typeof result.retryAfterMs === 'number') {
          coolWritingSlot(request.slot, result.retryAfterMs); retryFirst.push(...request.batch); limited = true; rateLimited++;
        } else {
          pending.push(...request.batch);
          if ('status' in result && keyRejected(result.status)) { request.slot.dead = true; retired++; }
          else reason = backgroundFailure(result);
        }
        continue;
      }
      paceWritingSlot(request.slot, result.readyInMs);
      const left = [...request.batch];
      const items = parseDraftOutput(result.content);
      if (!items.length) empty++;
      for (const item of items) {
        const match = left.findIndex(rating => rating.rating === item.rating);
        const product = request.batch[0]?.product;
        const heading = job.st.headings === 'never' ? '' : (item.heading ?? '').trim();
        if (match < 0 || !product || hasBanned(`${heading} ${item.review}`, job.banned) || (job.st.headings === 'always' && !heading)) { filtered++; continue; }
        const draft = acceptDraft({ id: crypto.randomUUID(), product, brand: job.brand || '—', model: PROVIDERS[request.slot.p].label, heading, review: item.review, rating: item.rating, name: job.st.names === 'anonymous' ? 'Customer' : (item.name || 'Customer').trim() }, pool);
        if (!draft) { similar++; continue; }
        left.splice(match, 1); pool.push(draft); drafts.push(draft); written++;
      }
      pending.push(...left);
      if (left.length === request.batch.length) failures++;
    }
    pending.unshift(...retryFirst);
    stalled = nextStalledWaves(stalled, drafts.length > 0, limited);
    if (stalled >= MAX_STALLED_WRITING_WAVES) reason = 'Every key stayed rate-limited. Your progress is saved; resume later.';
    if (failures >= 80) reason = 'Repeated responses contained no usable drafts. Adjust the brief before resuming.';
    await finish();
    return { processed: true };
  } catch {
    const result = await db.rpc('abort_private_queue', { p_user: identity.userId, p_token: identity.token });
    if (result.error) throw new Error('Background queue needs recovery');
    return { processed: false };
  }
}