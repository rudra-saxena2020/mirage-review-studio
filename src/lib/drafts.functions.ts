import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireOwner } from './owner-access';
import { jobSnapshotSchema, savedJobSnapshotSchema, jobProgressSchema, reviewSchema, draftSessionFilter, resumedJob, DRAFT_LIST_COLUMNS, DRAFT_SETTINGS_SELECT, draftListSettings } from './drafts';
import type { Json } from '@/integrations/supabase/types';
import { queueConfigurationSchema } from './queue-selection';
const json = (v: object): NonNullable<Json> => JSON.parse(JSON.stringify(v));
const fail = () => { throw new Error('Drafts could not be saved. Your current work is still here.'); };

export const createDraftJob = createServerFn({ method: 'POST' }).middleware([requireOwner])
  .inputValidator(jobSnapshotSchema).handler(async ({ data, context }) => {
    const { error } = await context.supabase.from('private_jobs').upsert({ id: data.id, user_id: context.userId, snapshot: json(data) }, { onConflict: 'id', ignoreDuplicates: true });
    if (error) fail();
    return { ok: true };
  });
export const checkpointDraftJob = createServerFn({ method: 'POST' }).middleware([requireOwner])
  .inputValidator(z.object({ id: z.string().uuid(), token: z.string().uuid(), revision: z.number().int().min(0), checkpointId: z.string().uuid(), progress: jobProgressSchema, drafts: z.array(reviewSchema).max(1000) }))
  .handler(async ({ data, context }) => {
    const { data: revision, error } = await context.supabase.rpc('checkpoint_claimed_private_job', { p_job_id: data.id, p_token: data.token, p_revision: data.revision, p_checkpoint: data.checkpointId, p_progress: json(data.progress), p_state: data.progress.state, p_drafts: json(data.drafts) });
    if (error || revision === null) fail();
    return { ok: true, revision: z.number().int().parse(revision) };
  });
export const claimDraftJob = createServerFn({ method: 'POST' }).middleware([requireOwner]).inputValidator(z.string().uuid()).handler(async ({ data, context }) => {
  const claimed = await context.supabase.rpc('claim_private_foreground', { p_job: data });
  if (claimed.error) throw new Error('This queue is already running, or is unavailable. Wait for the other session to finish.');
  return z.object({ token: z.string().uuid(), revision: z.number().int(), progress: jobProgressSchema }).parse(claimed.data);
});
export const loadDraftWorkspace = createServerFn({ method: 'GET' }).middleware([requireOwner]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from('private_jobs').select('snapshot, progress, state, background, run_selected').order('queue_position', { ascending: true }).order('created_at', { ascending: true }).order('id', { ascending: true });
  if (error) throw new Error('Your saved queue could not be opened.');
  const jobs = (data ?? []).map(row => ({
    ...resumedJob({
      ...savedJobSnapshotSchema.parse(row.snapshot),
      ...jobProgressSchema.parse({ ...(row.progress as Record<string, unknown>), state: row.state, background: row.background, written: (row.progress as Record<string, unknown>)['written'] ?? 0 }),
    }),
    runSelected: row.run_selected,
  }));
  return { jobs };
});
export const listProductResearch = createServerFn({ method: 'POST' }).middleware([requireOwner])
  .inputValidator(z.object({ offset: z.number().int().min(0) })).handler(async ({ data, context }) => {
    const { data: rows, error } = await context.supabase.from('private_product_research').select('product_key, dossier')
      .order('product_key', { ascending: true }).range(data.offset, data.offset + 999);
    if (error) throw new Error('Your saved product research could not be opened.');
    return rows ?? [];
  });
export const configureDraftQueue = createServerFn({ method: 'POST' }).middleware([requireOwner]).inputValidator(queueConfigurationSchema).handler(async ({ data, context }) => {
  const { error } = await context.supabase.rpc('configure_private_queue', { p_jobs: json(data) });
  if (error) throw new Error('Queue changes could not be saved. Stop any active writing, reload and try again.');
  return { ok: true };
});
export const deleteDraftJob = createServerFn({ method: 'POST' }).middleware([requireOwner]).inputValidator(z.string().uuid()).handler(async ({ data, context }) => {
  const { error } = await context.supabase.rpc('delete_private_queue_job', { p_job: data });
  if (error) throw new Error('The saved queue item could not be removed.');
  return { ok: true };
});
export const saveSessionDrafts = createServerFn({ method: 'POST' }).middleware([requireOwner])
  .inputValidator(z.object({ drafts: z.array(reviewSchema).min(1).max(1000), settings: jobSnapshotSchema }))
  .handler(async ({ data, context }) => {
    const settings = json(data.settings);
    const { error } = await context.supabase.from('private_drafts').upsert(data.drafts.map(r => ({ id: r.id, user_id: context.userId, product: r.product, brand: r.brand, heading: r.heading, body: r.review, draft_name: r.name, rating: r.rating, model: r.model, writing_context: settings })), { onConflict: 'id', ignoreDuplicates: true });
    if (error) fail();
    return { ok: true };
  });
const filterSchema = z.object({ search: z.string().max(200).default(''), product: z.string().max(200).default(''), rating: z.number().min(0).max(5).default(0), page: z.number().int().min(0).default(0) });
export const listDrafts = createServerFn({ method: 'POST' }).middleware([requireOwner]).inputValidator(filterSchema).handler(async ({ data, context }) => {
  let query = context.supabase.from('private_drafts').select(DRAFT_LIST_COLUMNS, { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false });
  const search = data.search.replace(/[(),%.\\]/g, ' ').trim();
  if (search) query = query.or(`body.ilike.%${search}%,heading.ilike.%${search}%,draft_name.ilike.%${search}%`);
  if (data.product) query = query.ilike('product', `%${data.product.replace(/[\\%_]/g, '\\$&')}%`);
  if (data.rating) query = query.eq('rating', data.rating);
  const { data: rows, count, error } = await query.range(data.page * 50, data.page * 50 + 49);
  if (error) throw new Error('Your saved drafts could not be opened.');
  const ids = (rows ?? []).map(r => r.id);
  const settings = ids.length ? await context.supabase.from('private_drafts').select(DRAFT_SETTINGS_SELECT).in('id', ids) : { data: [] };
  const byId = new Map((settings.data ?? []).map(row => [row.id, draftListSettings(row)]));
  return { drafts: (rows ?? []).map(r => ({ id: r.id, product: r.product, brand: r.brand, heading: r.heading, review: r.body, name: r.draft_name, rating: Number(r.rating), model: r.model, createdAt: r.created_at, context: byId.get(r.id) ?? {} })), count: count ?? 0 };
});
/** Owner-only: slim saved drafts for the duplicate check before a run, read by offset so short pages never skip rows. */
export const listDraftHistory = createServerFn({ method: 'POST' }).middleware([requireOwner]).inputValidator(z.object({ offset: z.number().int().min(0) })).handler(async ({ data, context }) => {
  const { data: rows, count, error } = await context.supabase.from('private_drafts').select('id,product,brand,heading,body,draft_name,rating,model', { count: 'exact' }).order('created_at', { ascending: false }).order('id', { ascending: false }).range(data.offset, data.offset + 999);
  if (error) throw new Error('Your saved drafts could not be opened.');
  return { drafts: (rows ?? []).map(r => ({ id: r.id, product: r.product, brand: r.brand, heading: r.heading, review: r.body, name: r.draft_name, rating: Number(r.rating), model: r.model })), count: count ?? 0 };
});
export const updateDraft = createServerFn({ method: 'POST' }).middleware([requireOwner])
  .inputValidator(reviewSchema.omit({ product: true, brand: true, model: true })).handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase.from('private_drafts').update({ heading: data.heading, body: data.review, draft_name: data.name, rating: data.rating, updated_at: new Date().toISOString() }).eq('id', data.id).select('id').single();
    if (error || !row) throw new Error('This draft could not be updated.');
    return { ok: true };
  });
export const deleteDraft = createServerFn({ method: 'POST' }).middleware([requireOwner]).inputValidator(z.string().uuid()).handler(async ({ data, context }) => {
  const { data: row, error } = await context.supabase.from('private_drafts').delete().eq('id', data).select('id').single();
  if (error || !row) throw new Error('This draft could not be deleted.');
  return { ok: true };
});

/** Owner-only summary of writing sessions: one per India-time day of each queue run, one per day for drafts saved outside a run. */
export const listDraftSessions = createServerFn({ method: 'GET' }).middleware([requireOwner]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.rpc('list_private_draft_sessions');
  if (error) throw new Error('Your sessions could not be opened.');
  return (data ?? []).map(row => ({ key: row.session_key, queueRun: row.job_id != null, startedAt: row.started_at, lastSavedAt: row.last_saved_at, drafts: Number(row.draft_count), productCount: Number(row.product_count), products: (row.products ?? []).slice(0, 4) }));
});
/** Owner-only: every draft of one session, oldest first, for its CSV. */
export const getSessionDrafts = createServerFn({ method: 'POST' }).middleware([requireOwner])
  .inputValidator(z.object({ key: z.string().max(60) }))
  .handler(async ({ data, context }) => {
    const filter = draftSessionFilter(data.key);
    if (!filter) throw new Error('This session could not be found.');
    const drafts: { id: string; product: string; brand: string; heading: string; review: string; name: string; rating: number; model: string; createdAt: string }[] = [];
    for (let from = 0; from < 5000; from += 1000) {
      let query = context.supabase.from('private_drafts').select('id,product,brand,heading,body,draft_name,rating,model,created_at');
      query = 'jobId' in filter ? query.eq('job_id', filter.jobId) : query.is('job_id', null);
      if (filter.from && filter.to) query = query.gte('created_at', filter.from).lt('created_at', filter.to);
      const { data: rows, error } = await query.order('created_at', { ascending: true }).order('id', { ascending: true }).range(from, from + 999);
      if (error) throw new Error('This session could not be opened.');
      for (const r of rows ?? []) drafts.push({ id: r.id, product: r.product, brand: r.brand, heading: r.heading, review: r.body, name: r.draft_name, rating: Number(r.rating), model: r.model, createdAt: r.created_at });
      if ((rows ?? []).length < 1000) break;
    }
    return { drafts };
  });
