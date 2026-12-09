import { reviewSchema } from './drafts';
import { isDuplicate, type Review } from './reviews';

/** History is refreshed from storage; visible output belongs only to this run. */
export function newGenerationRun(history: Review[]) {
  return { duplicatePool: [...history], results: [] as Review[] };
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