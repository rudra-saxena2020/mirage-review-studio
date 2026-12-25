import { fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode, ComponentType } from 'react';
import { PROVIDERS } from '@/lib/ai-providers';

const mocks = vi.hoisted(() => ({
  configure: vi.fn(), checkpoint: vi.fn(), write: vi.fn(), save: vi.fn(),
}));
vi.mock('@tanstack/react-start', async importOriginal => ({ ...await importOriginal<typeof import('@tanstack/react-start')>(), useServerFn: (fn: unknown) => fn }));
vi.mock('@tanstack/react-router', async importOriginal => ({ ...await importOriginal<typeof import('@tanstack/react-router')>(), Link: ({ children }: { children: ReactNode }) => <span>{children}</span> }));
vi.mock('@/components/owner-session', () => ({ OwnerGate: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/components/key-limits', () => ({ KeyLimits: () => null }));
vi.mock('@/components/csv-download', () => ({ CsvDownload: () => null }));
vi.mock('@/lib/drafts.functions', () => ({
  configureDraftQueue: mocks.configure, checkpointDraftJob: mocks.checkpoint,
  saveSessionDrafts: mocks.save, deleteDraftJob: vi.fn(),
  createDraftJob: vi.fn(async () => ({ ok: true })),
  claimDraftJob: vi.fn(async () => ({ token: 'test-token', revision: 0, progress: { state: 'queued', written: 0 } })),
  listDraftHistory: vi.fn(async () => ({ drafts: [], count: 0 })),
}));
vi.mock('@/lib/ai.functions', () => ({
  PROVIDERS,
  callModel: mocks.write,
  getKeyCounts: vi.fn(async () => ({ groq: 1 })),
  researchProduct: vi.fn(async () => ({ ok: true, dossier: 'Synthetic test product notes.' })),
  extractProducts: vi.fn(), planDirectBrief: vi.fn(),
}));
vi.mock('@/lib/draft-queries', () => ({
  workspaceQuery: { queryKey: ['private-workspace'], queryFn: async () => workspace },
}));
import { Route } from '@/routes/index';

const job = {
  id: 'b2fa2dd5-97d1-4f78-9a5d-d8cb20580aef', brand: 'Jacquemus',
  products: ['Le Chiquito Mini Bag'], perProduct: 75, req: 'Synthetic test brief', tags: [],
  st: { length: 'short', emoji: 'none', names: 'anonymous', headings: 'always', storeName: 'Mirage' },
  research: '', banned: [], state: 'queued', written: 0, runSelected: true,
};
const workspace = { jobs: [job], research: { 'jacquemus le chiquito mini bag': 'Synthetic test notes.' } };
function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['private-workspace'], structuredClone(workspace));
  const Component = Route.options.component as ComponentType;
  render(<QueryClientProvider client={client}><Component /></QueryClientProvider>);
  return client;
}
afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  mocks.configure.mockResolvedValue({ ok: true });
  mocks.checkpoint.mockResolvedValue({ ok: true, revision: 1 });
  mocks.save.mockResolvedValue({ ok: true });
});

describe('saved queue controls', () => {
  it('clears a queue tick immediately while its save is still pending', async () => {
    let finish!: () => void;
    mocks.configure.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    const client = open();
    const tick = screen.getByRole('checkbox', { name: 'Select queue 1: Le Chiquito Mini Bag' });
    fireEvent.click(tick);
    expect(tick).not.toBeChecked();
    await waitFor(() => expect(mocks.configure).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Write now · 0 drafts' })).toBeDisabled();
    finish();
    await screen.findByText('Queue order and selection saved.');
    expect(tick).not.toBeChecked();
    expect(client.getQueryData<typeof workspace>(['private-workspace'])?.jobs[0]?.runSelected).toBe(false);
  });

  it('reveals stop only on Made by Rudra and saves the settled wave before stopping the queue', async () => {
    let answer!: (result: { ok: true; content: string }) => void;
    const response = new Promise(resolve => { answer = resolve; });
    mocks.write.mockImplementation(() => response);
    open();
    expect(screen.queryByRole('button', { name: 'Stop all queues & save drafts' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Made by Rudra' }));
    expect(screen.getByRole('button', { name: 'Stop all queues & save drafts' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Write now · 75 drafts' }));
    await waitFor(() => expect(mocks.write).toHaveBeenCalled());
    const activeRequests = mocks.write.mock.calls.length;
    const request = mocks.write.mock.calls[0]?.[0] as { data: { prompt: string } };
    const rating = Number(request.data.prompt.match(/Ratings, one review each, in this order: ([\d.]+)/)?.[1]);
    fireEvent.click(screen.getByRole('button', { name: 'Stop all queues & save drafts' }));
    expect(screen.getByRole('button', { name: 'Stopping and saving…' })).toBeDisabled();
    answer({ ok: true, content: JSON.stringify([{ rating, heading: 'Synthetic test draft', name: 'Customer', review: 'A synthetic private draft used only to test stopping and saving safely.' }]) });
    await screen.findByText('Writing stopped. Completed drafts are saved privately; unfinished queues can be resumed.');
    expect(mocks.write).toHaveBeenCalledTimes(activeRequests);
    expect(mocks.checkpoint.mock.calls.some(([input]) => input.data.drafts.length === 1)).toBe(true);
    expect(mocks.checkpoint.mock.calls.some(([input]) => input.data.progress.state === 'stopped' && input.data.progress.remaining.length > 0)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Made by Rudra' }));
    expect(screen.queryByRole('button', { name: 'Stop all queues & save drafts' })).not.toBeInTheDocument();
  });

  it('restores the saved tick and shows the failure if selection cannot be saved', async () => {
    mocks.configure.mockRejectedValueOnce(new Error('Synthetic save failure'));
    open();
    const tick = screen.getByRole('checkbox', { name: 'Select queue 1: Le Chiquito Mini Bag' });
    fireEvent.click(tick);
    expect(tick).not.toBeChecked();
    await screen.findByText('Synthetic save failure');
    await waitFor(() => expect(tick).toBeChecked());
    expect(screen.queryByText('Queue order and selection saved.')).not.toBeInTheDocument();
  });
});