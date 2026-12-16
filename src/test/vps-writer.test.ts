import { afterEach, describe, expect, it, vi } from 'vitest';
import { takeWritingWave } from '@/lib/writing-wave';

vi.mock('@/lib/saved-keys.server', () => ({ loadSavedKeys: async () => {}, savedKeysFor: () => [] }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });

describe('private VPS writer', () => {
  it('keeps fast writers moving and uses one VPS lane to fill their cooldowns', () => {
    const pending = Array.from({ length: 40 }, () => ({ product: 'Sample', rating: 5 }));
    const slots = [{ p: 'vps', dead: false }, { p: 'vps', dead: false }, { p: 'groq', dead: false, availableAt: 0 }];
    const wave = takeWritingWave(pending, slots, 0, 0, 20);
    expect(wave.requests.filter(r => r.slot.p === 'vps')).toHaveLength(0);
    expect(wave.requests.find(r => r.slot.p === 'groq')?.batch).toHaveLength(20);
    expect(wave.remaining).toHaveLength(20);
    const groq = slots[2];
    if (!groq) throw new Error('Expected a fast writer');
    groq.availableAt = 60_000;
    const fill = takeWritingWave(wave.remaining, slots, wave.nextTurn, 0, 20);
    expect(fill.requests.filter(r => r.slot.p === 'vps')).toHaveLength(1);
    expect(fill.requests[0]?.batch).toHaveLength(12);
    expect(fill.remaining).toHaveLength(8);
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
      .mockResolvedValueOnce(Response.json({ job_id: 'abc123', status: 'queued' }))
      .mockResolvedValueOnce(Response.json({ status: 'running' }))
      .mockRejectedValueOnce(new Error('missed status read'))
      .mockResolvedValueOnce(Response.json({ status: 'done', text: content, finish_reason: 'stop' }));
    vi.stubGlobal('fetch', fetchMock);
    const { vpsChat } = await import('@/lib/ai.server');
    const result = await vpsChat('synthetic-connection', 'Write private samples', 1420, async () => {});
    expect(result.ok && result.content).toBe(content);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://connector-gateway.lovable.dev/udc_vps_ai/generate/jobs');
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer synthetic-gateway', 'X-Connection-Api-Key': 'synthetic-connection' }, body: expect.stringContaining('"model":"fast"') });
    expect(fetchMock.mock.calls[1]?.[0]).toBe('https://connector-gateway.lovable.dev/udc_vps_ai/generate/jobs/abc123');
    expect(fetchMock.mock.calls.filter(call => (call[1] as RequestInit | undefined)?.method === 'POST')).toHaveLength(1);
  });

  it('rejects truncated answers and never resubmits an uncertain job', async () => {
    vi.stubEnv('UDC_VPS_AI_API_KEY', 'synthetic-connection');
    vi.stubEnv('LOVABLE_API_KEY', 'synthetic-gateway');
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json({ job_id: 'abc123' }))
      .mockResolvedValueOnce(Response.json({ status: 'done', text: '[', finish_reason: 'length' }))
      .mockRejectedValueOnce(new Error('timeout'));
    vi.stubGlobal('fetch', fetchMock);
    const { vpsChat } = await import('@/lib/ai.server');
    expect((await vpsChat('synthetic-connection', 'Sample', 580, async () => {})).ok).toBe(false);
    expect(await vpsChat('synthetic-connection', 'Sample', 580, async () => {})).toMatchObject({ ok: false, unknown: true });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    let clock = 0;
    const stuck = vi.fn(async (_url: string, init?: RequestInit) => Response.json(init?.method === 'POST' ? { job_id: 'abc123' } : { status: 'running' }));
    vi.stubGlobal('fetch', stuck);
    expect(await vpsChat('synthetic-connection', 'Sample', 580, async ms => { clock += ms; }, () => clock)).toMatchObject({ ok: false, unknown: true });
    expect(stuck.mock.calls.filter(call => call[1]?.method === 'POST')).toHaveLength(1);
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
});