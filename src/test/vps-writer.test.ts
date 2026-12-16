import { afterEach, describe, expect, it, vi } from 'vitest';
import { takeWritingWave } from '@/lib/writing-wave';

vi.mock('@/lib/saved-keys.server', () => ({ loadSavedKeys: async () => {}, savedKeysFor: () => [] }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetModules(); });

describe('private VPS writer', () => {
  it('sends one draft on one VPS lane while other writers retain batches', () => {
    const pending = Array.from({ length: 20 }, () => ({ product: 'Sample', rating: 5 }));
    const wave = takeWritingWave(pending, [{ p: 'vps', dead: false }, { p: 'vps', dead: false }, { p: 'groq', dead: false }], 0);
    expect(wave.requests.filter(r => r.slot.p === 'vps')).toHaveLength(1);
    expect(wave.requests.find(r => r.slot.p === 'vps')?.batch).toHaveLength(1);
    expect(wave.requests.find(r => r.slot.p === 'groq')?.batch).toHaveLength(8);
    expect(wave.remaining).toHaveLength(11);
  });

  it('requires both gateway credentials and exposes a single slot', async () => {
    vi.stubEnv('UDC_VPS_AI_API_KEY', 'synthetic-connection');
    vi.stubEnv('LOVABLE_API_KEY', '');
    const { keysFor } = await import('@/lib/ai.server');
    expect(keysFor('vps')).toEqual([]);
    vi.stubEnv('LOVABLE_API_KEY', 'synthetic-gateway');
    expect(keysFor('vps')).toHaveLength(1);
  });

  it('calls only the connector gateway with the writer model and preserves JSON drafts', async () => {
    vi.stubEnv('UDC_VPS_AI_API_KEY', 'synthetic-connection');
    vi.stubEnv('LOVABLE_API_KEY', 'synthetic-gateway');
    const content = '[{"rating":5,"review":"Private sample"}]';
    const fetchMock = vi.fn(async () => Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }] }));
    vi.stubGlobal('fetch', fetchMock);
    const { chat } = await import('@/lib/ai.server');
    const result = await chat('vps', 0, 'gemma3:12b', 'Write one private sample', 580);
    expect(result.ok && result.content).toBe(content);
    expect(fetchMock).toHaveBeenCalledWith('https://connector-gateway.lovable.dev/udc_vps_ai/v1/chat/completions', expect.objectContaining({
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer synthetic-gateway', 'X-Connection-Api-Key': 'synthetic-connection' },
      body: expect.stringContaining('"model":"gemma3:12b"'),
    }));
  });

  it('rejects truncated responses and does not retry uncertain requests', async () => {
    vi.stubEnv('UDC_VPS_AI_API_KEY', 'synthetic-connection');
    vi.stubEnv('LOVABLE_API_KEY', 'synthetic-gateway');
    const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '[' }, finish_reason: 'length' }] })).mockRejectedValueOnce(new Error('timeout'));
    vi.stubGlobal('fetch', fetchMock);
    const { chat } = await import('@/lib/ai.server');
    expect((await chat('vps', 0, 'gemma3:12b', 'Sample')).ok).toBe(false);
    const interrupted = await chat('vps', 0, 'gemma3:12b', 'Sample');
    expect(interrupted).toMatchObject({ ok: false, unknown: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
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