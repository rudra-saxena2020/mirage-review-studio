import type { CatalogProductRef } from './drafts';

export const CSV_CATALOG_TIMEOUT_MS = 15_000;

/** Bound the optional catalog lookup; late responses cannot finish a cancelled export. */
export function loadCsvCatalog(
  load: () => Promise<CatalogProductRef[]>,
  signal: AbortSignal,
): Promise<CatalogProductRef[]> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new Error('CSV preparation cancelled.')); return; }
    let settled = false;
    const finish = (action: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      action();
    };
    const cancel = () => finish(() => reject(new Error('CSV preparation cancelled.')));
    const timer = setTimeout(() => finish(() => reject(new Error('Product matching took too long. Try again or prepare without product IDs.'))), CSV_CATALOG_TIMEOUT_MS);
    signal.addEventListener('abort', cancel, { once: true });
    Promise.resolve().then(load).then(
      catalog => finish(() => resolve(catalog)),
      () => finish(() => reject(new Error('Product matching is unavailable. Try again or prepare without product IDs.'))),
    );
  });
}