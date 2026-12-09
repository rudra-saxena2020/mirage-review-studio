import { describe, expect, it } from 'vitest';
import { queueJobProgress, queueLogDetail, queueLogEntry, queueLogSpeed, queueLogText } from '@/lib/background-queue';

describe('background queue progress', () => {
  it('shows 12 saved drafts out of 40 as 30 percent and names the current product', () => {
    expect(queueJobProgress({
      products: ['Bag', 'Shoes'], perProduct: 20, written: 12,
      remaining: [{ product: 'Shoes', rating: 5 }],
    })).toEqual({ total: 40, written: 12, percent: 30, currentProduct: 'Shoes' });
  });

  it('shows a completed queue at 100 percent without a current product', () => {
    expect(queueJobProgress({ products: ['Bag'], perProduct: 40, written: 40, remaining: [] }))
      .toEqual({ total: 40, written: 40, percent: 100, currentProduct: null });
  });

  it('starts an untouched one-draft queue at zero percent', () => {
    expect(queueJobProgress({ products: ['Bag'], perProduct: 1, written: 0 }))
      .toEqual({ total: 1, written: 0, percent: 0, currentProduct: 'Bag' });
  });
});

describe('background activity log', () => {
  const now = Date.parse('2026-12-08T06:00:00Z');
  it('counts drafts written in the last 10 minutes and the last hour', () => {
    expect(queueLogSpeed([
      { at: '2026-12-08T05:58:00Z', saved: 3 }, { at: '2026-12-08T05:51:00Z', saved: 2 },
      { at: '2026-12-08T05:20:00Z', saved: 4 }, { at: '2026-12-08T04:30:00Z', saved: 9 }, { at: '2026-12-08T05:59:00Z', saved: 0 },
    ], now)).toEqual({ lastTen: 5, lastHour: 9, lastSavedAt: '2026-12-08T05:58:00Z' });
  });
  it('records a pause reason as a paused step and keeps only counts', () => {
    const entry = queueLogEntry({ userId: 'u', jobId: 'j', step: 'writing', done: false, reason: 'Writing paused: a request could not complete.', product: 'Bag', saved: 1, requests: 4, rateLimited: 2, keysOff: 9, keysTotal: 23, waitSeconds: 12.4, durationMs: 3100.6 });
    expect(entry).toMatchObject({ step: 'paused', saved: 1, requests: 4, rate_limited: 2, keys_off: 9, keys_total: 23, wait_seconds: 12, duration_ms: 3101 });
    expect(Object.keys(entry).sort()).toEqual(['duration_ms', 'job_id', 'keys_off', 'keys_total', 'note', 'product', 'rate_limited', 'requests', 'saved', 'step', 'user_id', 'wait_seconds']);
  });
  it('explains a slow writing step in plain words', () => {
    expect(queueLogText({ id: 1, at: '', step: 'writing', product: 'Bag', saved: 1, requests: 4, rateLimited: 3, keysOff: 18, keysTotal: 23, waitSeconds: 40, durationMs: 2500, note: '' }))
      .toBe('Saved 1 of 4 requested · Bag · 2.5s · 3 asked to wait · next step in 40s · 5 of 23 keys working');
  });
  it('says why a step saved less than it asked for', () => {
    expect(queueLogDetail({ retired: 1, empty: 2, similar: 3, filtered: 0 })).toBe('1 key switched off (no credits or access), 2 replies empty or unreadable, 3 too similar to saved drafts');
    expect(queueLogDetail({ retired: 0, empty: 0, similar: 0, filtered: 0 })).toBe('');
  });
});
