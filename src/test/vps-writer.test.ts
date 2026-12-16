import { parseDraftOutput } from '@/lib/draft-writing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sideWriterShouldStart, takeSideBatch, takeWritingWave } from '@/lib/writing-wave';

vi.mock('@/lib/saved-keys.server', () => ({ loadSavedKeys: async () => {}, savedKeysFor: () => [] }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });

describe('private VPS writer', () => {
  it('never puts the VPS in a wave, so fast writers are not held by its long job', () => {
    const pending = Array.from({ length: 40 }, () => ({ product: 'Sample', rating: 5 }));
    const slots = [{ p: 'vps', dead: false }, { p: 'groq', dead: false, availableAt: 0 }];
    const wave = takeWritingWave(pending, slots, 0, 0, 20);
    expect(wave.requests.map(r => r.slot.p)).toEqual(['groq']);
    expect(takeWritingWave(pending, [{ p: 'vps', dead: false }], 0, 0, 20).requests).toEqual([]);
  });

  it('gives the VPS 20 drafts of one product from the end of the queue, beside the waves', () => {
    const pending = [
      ...Array.from({ length: 30 }, () => ({ product: 'First', rating: 5 })),
      ...Array.from({ length: 30 }, (_, i) => ({ product: 'Last', rating: i % 2 ? 5 : 4 })),
    ];
    const side = takeSideBatch(pending);
    expect(side.batch).toHaveLength(20);
    expect(side.batch.every(r => r.product === 'Last')).toBe(true);
    expect(side.remaining).toHaveLength(40);
    expect(pending).toHaveLength(60);
    const wave = takeWritingWave(side.remaining, [{ p: 'groq', dead: false }], 0, 0, 20);
    expect(wave.requests[0]?.batch.every(r => r.product === 'First')).toBe(true);
    expect(takeSideBatch([{ product: 'Only', rating: 5 }]).batch).toHaveLength(1);
    expect(takeSideBatch([]).batch).toEqual([]);
  });

  it('starts the VPS during cooldowns and on long queues, not on work fast writers finish first', () => {
    expect(sideWriterShouldStart(5, false)).toBe(true);
    expect(sideWriterShouldStart(500, true)).toBe(true);
    expect(sideWriterShouldStart(24, true)).toBe(false);
    expect(sideWriterShouldStart(0, false)).toBe(false);
  });

  it('requires both gateway credentials and exposes a single slot', async () => {
    vi.stubEnv('UDC_VPS_AI_API_KEY', 'synthetic-connection');
    vi.stubEnv('LOVABLE_API_KEY', '');
    const { keysFor } = await import('@/lib/ai.server');
    expect(keysFor('vps')).toEqual([]);
    vi.stubEnv('LOVABLE_API_KEY', 'synthetic-gateway');
    expect(keysFor('vps')).toHaveLength(1);
  });

  it('submits one queued job through the gateway and reads its status until done', async () => {
    vi.stubEnv('UDC_VPS_AI_API_KEY', 'synthetic-connection');
    vi.stubEnv('LOVABLE_API_KEY', 'synthetic-gateway');
    const content = '[{"rating":5,"review":"Private sample"}]';
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ ok: true, queued_jobs: 0 }))
      .mockResolvedValueOnce(Response.json({ job_id: 'abc123', status: 'queued' }))
      .mockResolvedValueOnce(Response.json({ status: 'running' }))
      .mockRejectedValueOnce(new Error('missed status read'))
      .mockResolvedValueOnce(Response.json({ status: 'done', text: content, finish_reason: 'stop' }));
    vi.stubGlobal('fetch', fetchMock);
    const { vpsChat } = await import('@/lib/ai.server');
    const result = await vpsChat('synthetic-connection', 'Write private samples', 1420, async () => {});
    expect(result.ok && result.content).toBe(content);
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://connector-gateway.lovable.dev/udc_vps_ai/health');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://connector-gateway.lovable.dev/udc_vps_ai/generate/jobs');
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer synthetic-gateway', 'X-Connection-Api-Key': 'synthetic-connection' }, body: expect.stringContaining('"model":"fast"') });
    const request = JSON.parse(String((fetchMock.mock.calls[1]?.[1] as RequestInit).body));
    expect(request.json_output).toBe(false);
    expect(request.prompt).toContain('"reviews" property containing the requested array');
    expect(fetchMock.mock.calls[2]?.[0]).toBe('https://connector-gateway.lovable.dev/udc_vps_ai/generate/jobs/abc123');
    expect(fetchMock.mock.calls.filter(call => (call[1] as RequestInit | undefined)?.method === 'POST')).toHaveLength(1);
  });

  it('rejects truncated answers and never resubmits an uncertain job', async () => {
    vi.stubEnv('UDC_VPS_AI_API_KEY', 'synthetic-connection');
    vi.stubEnv('LOVABLE_API_KEY', 'synthetic-gateway');
    const idle = () => Response.json({ ok: true, queued_jobs: 0 });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(idle())
      .mockResolvedValueOnce(Response.json({ job_id: 'abc123' }))
      .mockResolvedValueOnce(Response.json({ status: 'done', text: '[', finish_reason: 'length' }))
      .mockResolvedValueOnce(idle())
      .mockRejectedValueOnce(new Error('timeout'));
    vi.stubGlobal('fetch', fetchMock);
    const { vpsChat } = await import('@/lib/ai.server');
    expect((await vpsChat('synthetic-connection', 'Sample', 580, async () => {})).ok).toBe(false);
    expect(await vpsChat('synthetic-connection', 'Sample', 580, async () => {})).toMatchObject({ ok: false, unknown: true });
    expect(fetchMock).toHaveBeenCalledTimes(5);
    let clock = 0;
    const stuck = vi.fn(async (url: string, init?: RequestInit) => url.endsWith('/health') ? idle() : Response.json(init?.method === 'POST' ? { job_id: 'abc123' } : { status: 'running' }));
    vi.stubGlobal('fetch', stuck);
    expect(await vpsChat('synthetic-connection', 'Sample', 580, async ms => { clock += ms; }, () => clock)).toMatchObject({ ok: false, unknown: true });
    expect(stuck.mock.calls.filter(call => call[1]?.method === 'POST')).toHaveLength(1);
  });

  it('rests the VPS lane instead of adding to a queue that is backed up, silent or not moving', async () => {
    vi.stubEnv('UDC_VPS_AI_API_KEY', 'synthetic-connection');
    vi.stubEnv('LOVABLE_API_KEY', 'synthetic-gateway');
    const { vpsChat } = await import('@/lib/ai.server');
    const backedUp = vi.fn(async () => Response.json({ ok: true, queued_jobs: 3 }));
    vi.stubGlobal('fetch', backedUp);
    expect(await vpsChat('synthetic-connection', 'Sample', 580, async () => {})).toMatchObject({ ok: false, retryAfterMs: 180_000 });
    expect(backedUp).toHaveBeenCalledTimes(1);
    const silent = vi.fn(async () => { throw new Error('timeout'); });
    vi.stubGlobal('fetch', silent);
    expect(await vpsChat('synthetic-connection', 'Sample', 580, async () => {})).toMatchObject({ ok: false, retryAfterMs: 180_000 });
    expect(silent).toHaveBeenCalledTimes(1);
    let clock = 0;
    const neverStarts = vi.fn(async (url: string, init?: RequestInit) => url.endsWith('/health') ? Response.json({ ok: true, queued_jobs: 0 }) : Response.json(init?.method === 'POST' ? { job_id: 'abc123' } : { status: 'queued' }));
    vi.stubGlobal('fetch', neverStarts);
    expect(await vpsChat('synthetic-connection', 'Sample', 580, async ms => { clock += ms; }, () => clock)).toMatchObject({ ok: false, retryAfterMs: 180_000 });
    expect(clock).toBeLessThan(200_000);
    expect(neverStarts.mock.calls.filter(call => call[1]?.method === 'POST')).toHaveLength(1);
  });

  it('never uses the VPS for retired scheduled research', async () => {
    for (const name of ['GROQ_KEYS', 'AIMLAPI_KEYS', 'BYTEZ_KEYS', 'OPENROUTER_KEYS', 'CHUTES_KEYS']) vi.stubEnv(name, '');
    vi.stubEnv('UDC_VPS_AI_API_KEY', 'synthetic-connection');
    vi.stubEnv('LOVABLE_API_KEY', 'synthetic-gateway');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const { anyChat } = await import('@/lib/ai.server');
    expect((await anyChat('Synthetic notes', true)).ok).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('repairs a string closed with a curly quote instead of losing the whole batch', () => {
    const answer = '{"reviews":[{"rating":5,"name":"A","heading":"Lovely","review":"Got it from Mirage, love it.\u201D},{"rating":4,"name":"B","heading":"Good","review":"She said \u201Cnice\u201D and i agree."}]}';
    const drafts = parseDraftOutput(answer);
    expect(drafts.map(d => d.review)).toEqual(['Got it from Mirage, love it.', 'She said \u201Cnice\u201D and i agree.']);
    expect(parseDraftOutput('[{"rating":5,"review":"cut off')).toEqual([]);
  });
});