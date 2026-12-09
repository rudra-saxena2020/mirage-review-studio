import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/drafts.functions', () => ({
  listDrafts: vi.fn(async () => ({ drafts: [], count: 0 })),
  listDraftSessions: vi.fn(async () => []),
  loadDraftWorkspace: vi.fn(async () => ({ jobs: [], research: {} })),
}));

import { draftsQuery, sessionsQuery } from '@/lib/draft-queries';

describe('saved draft freshness', () => {
  it('refreshes both draft rows and session counts while the library is visible', () => {
    const drafts = draftsQuery({ search: '', product: '', rating: 0, page: 0 });
    expect(drafts.refetchInterval).toBe(5000);
    expect(sessionsQuery.refetchInterval).toBe(5000);
    expect(drafts.refetchIntervalInBackground).toBe(false);
    expect(sessionsQuery.refetchIntervalInBackground).toBe(false);
  });

  it('refreshing the draft query family includes sessions', () => {
    expect(sessionsQuery.queryKey[0]).toBe('private-drafts');
    expect(draftsQuery({ search: '', product: '', rating: 0, page: 0 }).queryKey[0]).toBe('private-drafts');
  });
});