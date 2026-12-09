// @vitest-environment node
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { describe, it, expect, afterAll } from 'vitest';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';

// Run only against a temporary test-owner session, never an end user's account.
// PRIVATE_DRAFT_SECURITY_TEST=1 bunx vitest run src/test/draft-security.test.ts
const enabled = process.env['PRIVATE_DRAFT_SECURITY_TEST'] === '1';
describe.runIf(enabled)('live private draft access and checkpoints', () => {
  const session = enabled ? JSON.parse(readFileSync(`${homedir()}/.cache/lovable-auth/session.json`, 'utf8')) : null;
  const url = process.env['SUPABASE_URL'] ?? '';
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'] ?? '';
  const userId: string = session?.user_id ?? '';
  const token: string = session?.session?.access_token ?? '';
  const makeClient = (bearer?: string) => createClient<Database>(url || 'http://localhost', key || 'unused', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { ...(bearer ? { headers: { Authorization: `Bearer ${bearer}` } } : {}), fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization');
      headers.set('apikey', key);
      return fetch(input, { ...init, headers });
    } },
  });
  const owner = makeClient(token);
  const anon = makeClient();
  const jobId = randomUUID(); const draftId = randomUUID();
  afterAll(async () => { if (enabled) { await owner.from('private_drafts').delete().eq('id', draftId); await owner.from('private_jobs').delete().eq('id', jobId); } });
  it('requires an explicitly temporary test owner', () => {
    expect(session?.email?.startsWith('agent-test+')).toBe(true);
    expect(token.length).toBeGreaterThan(20);
  });
  it('denies anonymous draft and queue reads', async () => {
    const fixtureId = randomUUID();
    const fixture = await owner.from('private_drafts').insert({ id: fixtureId, user_id: userId, product: 'Privacy fixture', body: 'Private fixture.', rating: 5 });
    expect(fixture.error === null).toBe(true);
    const privateRow = await owner.from('private_drafts').select('id').eq('id', fixtureId);
    expect(privateRow.data?.length).toBe(1);
    for (const table of ['private_drafts', 'private_jobs'] as const) {
      const result = await anon.from(table).select('id').limit(1);
      expect(result.data?.length ?? 0).toBe(0);
    }
    await owner.from('private_drafts').delete().eq('id', fixtureId);
  });
  it('prevents assigning owner roles through the user client', async () => {
    const result = await owner.from('user_roles').insert({ user_id: randomUUID(), role: 'admin' });
    expect(result.error !== null).toBe(true);
  });
  it('prevents writing drafts under another account', async () => {
    const result = await owner.from('private_drafts').insert({ id: randomUUID(), user_id: randomUUID(), product: 'test', body: 'Private sample.', rating: 5 });
    expect(result.error !== null).toBe(true);
  });
  it('atomically saves drafts and pending work and is idempotent on an identical retry', async () => {
    const create = await owner.from('private_jobs').insert({ id: jobId, user_id: userId, snapshot: { research: 'capacity', tags: ['gifting'] } });
    expect(create.error === null).toBe(true);
    const input = { p_job_id: jobId, p_state: 'stopped', p_progress: { written: 1, remaining: [{ product: 'Test product', rating: 5 }] },
      p_drafts: [{ id: draftId, product: 'Test product', review: 'Private checkpoint sample.', rating: 4.5 }] };
    for (let n = 0; n < 2; n++) {
      const result = await owner.rpc('checkpoint_private_job', input);
      expect(result.error === null).toBe(true);
    }
    const saved = await owner.from('private_drafts').select('id, rating, provenance').eq('id', draftId);
    expect(saved.data?.length).toBe(1);
    expect(saved.data?.[0]?.rating).toBe(4.5);
    expect(saved.data?.[0]?.provenance).toBe('private_ai_draft');
    const job = await owner.from('private_jobs').select('progress, state').eq('id', jobId).single();
    expect(job.data?.state).toBe('stopped');
    expect(job.data?.progress).toEqual(input.p_progress);
  });
  it('rejects edits to saved queue research and settings', async () => {
    const result = await owner.from('private_jobs').update({ snapshot: { research: 'changed' } }).eq('id', jobId);
    expect(result.error !== null).toBe(true);
    const saved = await owner.from('private_jobs').select('snapshot').eq('id', jobId).single();
    expect(saved.data?.snapshot).toEqual({ research: 'capacity', tags: ['gifting'] });
  });
  it('rejects relabeling generated drafts as genuine customer reviews', async () => {
    const result = await owner.from('private_drafts').update({ provenance: 'customer_review' }).eq('id', draftId);
    expect(result.error !== null).toBe(true);
    const saved = await owner.from('private_drafts').select('provenance').eq('id', draftId).single();
    expect(saved.data?.provenance).toBe('private_ai_draft');
  });
});
