import { describe, expect, it } from 'vitest';
import { acceptDraft, newGenerationRun, productResearchKey, reuseProductResearch } from '@/lib/generation-state';

const draft = { id: '821226f0-38bc-4a55-b3b3-cda0788a8001', product: 'Le Bambino', brand: 'Jacquemus', rating: 5, heading: 'Compact companion', review: 'The small bag comfortably holds my essentials for a dinner out.', name: 'Customer', model: 'test' };

describe('new writing results', () => {
  it('keeps 104 saved drafts out of the output when one new draft is written', () => {
    const history = Array.from({ length: 104 }, (_, i) => ({ ...draft, id: String(i) }));
    const run = newGenerationRun(history);
    run.results.push({ ...draft, id: 'new' });
    expect(run.results).toHaveLength(1);
    expect(run.results[0]?.id).toBe('new');
    expect(run.duplicatePool).toHaveLength(104);
  });
  it('uses refreshed edits and deletions rather than stale copies from the previous run', () => {
    const edited = { ...draft, review: 'Updated notes about the clasp and the lining.' };
    const run = newGenerationRun([edited]);
    expect(run.duplicatePool[0]?.review).toBe(edited.review);
    expect(newGenerationRun([]).duplicatePool).toEqual([]);
    expect(run.results).toEqual([]);
  });
  it('rejects an already written draft even when its heading differs', () => {
    expect(acceptDraft({ ...draft, heading: 'Another title' }, [draft])).toBeNull();
  });
  it('does not count invalid candidates or consume their pending rating', () => {
    for (const review of ['   ', 'x'.repeat(12001)]) {
      const pending = [5];
      const accepted = acceptDraft({ ...draft, review }, []);
      if (accepted) pending.splice(0, 1);
      expect(accepted).toBeNull();
      expect(pending).toEqual([5]);
    }
  });
});

describe('completed product research', () => {
  it('reuses notes for the same product after restoring a different product list', () => {
    const key = productResearchKey('Le Bambino', 'Jacquemus');
    const restored = reuseProductResearch([{ name: 'Jacquemus Le Bambino', info: '' }], '', { [key]: 'Saved product details' });
    expect(restored[0]).toMatchObject({ dossier: 'Saved product details', state: 'done' });
  });
  it('does not reuse notes for another product or brand', () => {
    const restored = reuseProductResearch([{ name: 'Le Bambino' }], 'Other brand', { [productResearchKey('Le Bambino', 'Jacquemus')]: 'Saved notes' });
    expect(restored[0]).not.toHaveProperty('dossier');
  });
});
describe('saved draft history before a run', () => {
  const draft = (n: number) => ({ id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, rating: 5, heading: `Heading ${n}`, review: `Review number ${n}`, name: 'Asha', product: 'Bag', brand: 'Mirage', model: 'Groq' });
  const all = Array.from({ length: 2500 }, (_, n) => draft(n));

  it('reads every saved draft in a few large pages', async () => {
    const offsets: number[] = [];
    const { loadDraftHistory } = await import('@/lib/generation-state');
    const history = await loadDraftHistory(async offset => { offsets.push(offset); return { drafts: all.slice(offset, offset + 1000), count: all.length }; });
    expect(history).toHaveLength(2500);
    expect(offsets).toEqual([0, 1000, 2000]);
  });

  it('retries a dropped request and continues from the rows actually received', async () => {
    let calls = 0;
    const { loadDraftHistory } = await import('@/lib/generation-state');
    const history = await loadDraftHistory(async offset => {
      if (++calls === 2) throw new Error('network');
      return { drafts: all.slice(offset, offset + 700), count: all.length };
    }, 3, 0);
    expect(history.map(item => item.id)).toEqual(all.map(item => item.id));
  });

  it('gives up after repeated failures instead of running without the duplicate check', async () => {
    const { loadDraftHistory } = await import('@/lib/generation-state');
    await expect(loadDraftHistory(async () => { throw new Error('network'); }, 2, 0)).rejects.toThrow('network');
  });
});
