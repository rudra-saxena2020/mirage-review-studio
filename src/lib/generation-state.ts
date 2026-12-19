import { reviewSchema } from './drafts';
import { isDuplicate, type Review } from './reviews';

/** History is refreshed from storage; visible output belongs only to this run. */
export function newGenerationRun(history: Review[]) {
  return { duplicatePool: [...history], results: [] as Review[] };
}

/** Reads every saved draft for the duplicate check in large pages, retrying a dropped request instead of abandoning the run. */
export async function loadDraftHistory(fetchPage: (offset: number) => Promise<{ drafts: Review[]; count: number }>, attempts = 3, pauseMs = 1500): Promise<Review[]> {
  const history: Review[] = [];
  for (;;) {
    let page: { drafts: Review[]; count: number } | undefined;
    for (let attempt = 1; !page; attempt++) {
      try { page = await fetchPage(history.length); }
      catch (failure) {
        if (attempt >= attempts) throw failure;
        await new Promise(resolve => setTimeout(resolve, pauseMs));
      }
    }
    history.push(...page.drafts);
    if (!page.drafts.length || history.length >= page.count) return history;
  }
}

export function acceptDraft(candidate: unknown, duplicatePool: Review[]): Review | null {
  const parsed = reviewSchema.safeParse(candidate);
  if (!parsed.success || isDuplicate(parsed.data, duplicatePool)) return null;
  return parsed.data;
}

/** Brand-prefixed catalog names and manually selected names share completed notes. */
export function productResearchKey(name: string, brand = ''): string {
  const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const product = normalize(name);
  const vendor = normalize(brand);
  return vendor && !product.startsWith(`${vendor} `) ? `${vendor} ${product}` : product;
}

export function reuseProductResearch<T extends { name: string }>(products: T[], brand: string, research: Record<string, string>) {
  return products.map(product => {
    const dossier = research[productResearchKey(product.name, brand)];
    return dossier ? { ...product, dossier, state: 'done' as const } : product;
  });
}

/** Read to an empty page: the Cloud row cap can be lower than the requested page size. */
export async function loadProductResearch(fetchPage: (offset: number) => Promise<{ product_key: string; dossier: string }[]>) {
  const research: Record<string, string> = {};
  let offset = 0;
  for (;;) {
    const rows = await fetchPage(offset);
    if (!rows.length) return research;
    for (const row of rows) if (row.dossier.trim()) research[row.product_key] = row.dossier;
    offset += rows.length;
  }
}

/** Replay the same idempotent checkpoint on transport loss, never a rejected claim. */
export async function retryCheckpoint<T>(request: () => Promise<T>, sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try { return await request(); }
    catch (error) {
      if (attempt >= 2 || !(error instanceof Error) || !/failed to fetch|network|load failed|connection|timeout/i.test(error.message)) throw error;
      await sleep(1000 * (attempt + 1));
    }
  }
}

/** A nonempty JSON response is not necessarily usable research. */
export function parseProductResearch(content: string): string | null {
  try {
    const match = content.match(/\[[\s\S]*\]|\{[\s\S]*\}/);
    let value: unknown = JSON.parse(match?.[0] ?? content);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const wrapper = value as Record<string, unknown>;
      value = wrapper['research'] ?? wrapper['reviews'] ?? value;
    }
    const object: unknown = Array.isArray(value) ? value[0] : value;
    if (!object || typeof object !== 'object' || Array.isArray(object)) return null;
    const row = object as Record<string, unknown>;
    const lines: string[] = [];
    for (const [key, label] of [['summary', ''], ['materials', 'Materials: '], ['size_fit', 'Size/fit: '], ['details', 'Details: '], ['praise', 'Possible praise themes: '], ['gripes', 'Possible complaint themes: ']]) {
      const item = key ? row[key] : undefined;
      const text = typeof item === 'string' ? item.trim() : Array.isArray(item) ? item.filter((x): x is string => typeof x === 'string' && !!x.trim()).join('; ') : '';
      if (text) lines.push(`${label}${text}`);
    }
    return lines.length ? lines.join('\n') : null;
  } catch { return null; }
}