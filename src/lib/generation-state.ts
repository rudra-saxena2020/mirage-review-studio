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