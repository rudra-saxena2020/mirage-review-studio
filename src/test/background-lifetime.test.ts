// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

const fetchMock = vi.fn<(request: Request) => Promise<Response>>();
vi.mock('@tanstack/react-start/server-entry', () => ({ default: { fetch: (request: Request) => fetchMock(request) } }));

afterEach(() => { fetchMock.mockReset(); vi.useRealTimers(); });

async function server() {
  return (await import('@/server')).default;
}
const jobRequest = () => new Request('https://app.test/api/public/jobs/private-drafts', { method: 'POST', body: '{"kind":"private-drafts"}' });

describe('background queue step lifetime', () => {
  it('replies before the scheduler gives up while the platform keeps the step running until it saves', async () => {
    vi.useFakeTimers();
    let finish: (response: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise<Response>(resolve => { finish = resolve; }));
    const kept: Promise<unknown>[] = [];
    const reply = (await server()).fetch(jobRequest(), {}, { waitUntil: (promise: Promise<unknown>) => kept.push(promise) });
    await vi.advanceTimersByTimeAsync(3000);
    expect((await reply).status).toBe(202);
    expect(kept).toHaveLength(1);
    finish(Response.json({ processed: true }));
    expect(((await kept[0]) as Response).status).toBe(200);
  });
  it('returns a fast rejection unchanged', async () => {
    fetchMock.mockResolvedValue(new Response('Unauthorized', { status: 401 }));
    const response = await (await server()).fetch(jobRequest(), {}, { waitUntil: () => {} });
    expect(response.status).toBe(401);
  });
  it('leaves every other request on the normal path', async () => {
    fetchMock.mockResolvedValue(new Response('ok'));
    const kept: Promise<unknown>[] = [];
    await (await server()).fetch(new Request('https://app.test/'), {}, { waitUntil: (promise: Promise<unknown>) => kept.push(promise) });
    expect(kept).toHaveLength(0);
  });
});
