import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Download, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { draftExportCsv, groupDraftsByProduct, matchCatalogProduct, productCsvFilename, productTitleKey, type CatalogProductRef, type ExportableReview } from '@/lib/drafts';
import { deliverCsv } from '@/lib/file-download';
import { loadCsvCatalog } from '@/lib/csv-preparation';

const PRODUCT_MAPPING_STORAGE_KEY = 'mirage.private-draft-product-mappings.v1';

function readProductMappings(): Record<string, CatalogProductRef> {
  if (typeof window === 'undefined') return {};
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(PRODUCT_MAPPING_STORAGE_KEY) ?? '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    return Object.fromEntries(Object.entries(value).flatMap(([key, item]) => {
      if (!item || typeof item !== 'object') return [];
      const product = item as Partial<CatalogProductRef>;
      if (!Number.isSafeInteger(product.externalId) || (product.externalId ?? 0) <= 0) return [];
      if (typeof product.title !== 'string' || typeof product.handle !== 'string') return [];
      return [[key, { id: product.externalId as number, externalId: product.externalId as number, title: product.title, handle: product.handle }]];
    }));
  } catch {
    return {};
  }
}

function writeProductMappings(mappings: Record<string, CatalogProductRef>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PRODUCT_MAPPING_STORAGE_KEY, JSON.stringify(mappings));
  } catch {
    // The current export still uses in-memory mappings when browser storage is unavailable.
  }
}

type Props = {
  reviews: ExportableReview[];
  loadCatalog: (products: string[]) => Promise<CatalogProductRef[]>;
  searchCatalog?: (query: string) => Promise<CatalogProductRef[]>;
  label: string;
  perProduct?: boolean;
  /** Fetch the rows on demand (a whole session) instead of using `reviews`. */
  loadReviews?: () => Promise<ExportableReview[]>;
};

export function CsvDownload({ reviews, loadCatalog, searchCatalog, label, perProduct = false, loadReviews }: Props) {
  const [preparing, setPreparing] = useState(false);
  const [files, setFiles] = useState<{ name: string; csv: string }[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [pendingReviews, setPendingReviews] = useState<ExportableReview[]>([]);
  const [savedCatalog, setSavedCatalog] = useState<CatalogProductRef[]>([]);
  const [unmatchedNames, setUnmatchedNames] = useState<string[]>([]);
  const [mappingTarget, setMappingTarget] = useState<string | null>(null);
  const [mappings, setMappings] = useState<Record<string, CatalogProductRef>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [searchResults, setSearchResults] = useState<CatalogProductRef[]>([]);
  const [searching, setSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function buildFiles(snapshot: ExportableReview[], catalog: CatalogProductRef[], productMappings: Record<string, CatalogProductRef> = {}) {
    const now = new Date();
    const unmatched = [...new Set(snapshot.map(review => review.product))]
      .filter(product => !productMappings[product] && !productMappings[productTitleKey(product)] && !matchCatalogProduct(product, catalog));
    const groups = groupDraftsByProduct(snapshot);
    setFiles(perProduct ? groups.map((group) => ({
      name: productCsvFilename(group.product),
      csv: draftExportCsv(group.reviews, now, catalog, productMappings),
    })) : [{ name: groups.length === 1 ? productCsvFilename(groups[0]?.product ?? '') : 'Mirage products.csv', csv: draftExportCsv(snapshot, now, catalog, productMappings) }]);
    setNote(unmatched.length ? `No saved store product matched: ${unmatched.slice(0, 6).join(', ')}${unmatched.length > 6 ? ` and ${unmatched.length - 6} more` : ''}. Their product IDs and handles stay blank.` : '');
    setMappingTarget(null);
  }
  function startMapping(snapshot: ExportableReview[], catalog: CatalogProductRef[], initialMappings: Record<string, CatalogProductRef> = {}) {
    const unmatched = [...new Set(snapshot.map(review => review.product))]
      .filter(product => !initialMappings[productTitleKey(product)] && !matchCatalogProduct(product, catalog));
    setPendingReviews(snapshot);
    setSavedCatalog(catalog);
    setUnmatchedNames(unmatched);
    setMappings(initialMappings);
    setSearchResults([]);
    setHasSearched(false);
    setError('');
    if (!unmatched.length) {
      buildFiles(snapshot, catalog, initialMappings);
      return;
    }
    setNote('Choose the matching saved Shopify product for each unmatched draft name. Your choices are remembered for future exports on this browser.');
    setSearchTerm(unmatched[0] ?? '');
    setMappingTarget(unmatched[0] ?? null);
  }
  function chooseProduct(product: CatalogProductRef) {
    if (!mappingTarget) return;
    const key = productTitleKey(mappingTarget);
    const updated = { ...mappings, [key]: product };
    setMappings(updated);
    writeProductMappings({ ...readProductMappings(), [key]: product });
    const next = unmatchedNames.find(name => !updated[productTitleKey(name)]);
    setError('');
    setSearchResults([]);
    setHasSearched(false);
    if (next) {
      setMappingTarget(next);
      setSearchTerm(next);
    } else {
      buildFiles(pendingReviews, savedCatalog, updated);
    }
  }
  async function searchProducts(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!searchCatalog) {
      setError('Saved product search is unavailable right now.');
      return;
    }
    if (searchTerm.trim().length < 2) {
      setError('Enter at least two characters to search saved products.');
      return;
    }
    setSearching(true);
    setError('');
    setHasSearched(true);
    try {
      setSearchResults(await searchCatalog(searchTerm.trim()));
    } catch {
      setError('Saved products could not be searched. Try again.');
    } finally {
      setSearching(false);
    }
  }
  function closeDialog() {
    setFiles([]);
    setMappingTarget(null);
    setError('');
    setNote('');
  }
  function cancel() {
    request.current?.abort();
    request.current = null;
    setPreparing(false);
  }
  async function prepare() {
    if ((!loadReviews && !reviews.length) || preparing) return;
    const controller = new AbortController();
    request.current = controller;
    setPreparing(true); setError(''); setNote(''); setFiles([]); setMappingTarget(null);
    let snapshot: ExportableReview[] = [];
    try {
      snapshot = loadReviews ? await loadReviews() : [...reviews];
      if (controller.signal.aborted) return;
      if (!snapshot.length) { setError('No drafts to download.'); return; }
      const names = [...new Set(snapshot.map(review => review.product))];
      const stored = readProductMappings();
      const relevantMappings = Object.fromEntries(names.flatMap(name => {
        const product = stored[productTitleKey(name)];
        return product ? [[productTitleKey(name), product]] : [];
      }));
      const cachedProductNames = Object.values(relevantMappings).flatMap(product => [product.handle, product.title]).filter(Boolean);
      const lookupNames = [...new Set([...names, ...cachedProductNames])].slice(0, 300);
      const catalog = await loadCsvCatalog(() => loadCatalog(lookupNames), controller.signal);
      if (!controller.signal.aborted) {
        const validatedMappings = Object.fromEntries(Object.entries(relevantMappings).flatMap(([key, cached]) => {
          const current = catalog.find(product => product.externalId === cached.externalId);
          return current ? [[key, current]] : [];
        }));
        startMapping(snapshot, catalog, validatedMappings);
      }
    } catch (cause) {
      if (!controller.signal.aborted && !snapshot.length) setError('The drafts could not be loaded. Please try again.');
      else if (!controller.signal.aborted) {
        startMapping(snapshot, []);
        setNote('Automatic matching is unavailable. Search the saved Shopify list to select real products, or prepare the CSV with blank IDs.');
      }
    } finally {
      if (request.current === controller) { request.current = null; setPreparing(false); }
    }
  }
  return <>
    <Button variant="outline" disabled={(!loadReviews && !reviews.length) || preparing} onClick={() => void prepare()}>{preparing ? 'Preparing CSV…' : label}</Button>
    {preparing && <Button variant="ghost" onClick={cancel}><X />Cancel CSV</Button>}
    {error && !files.length && !mappingTarget && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {(files.length > 0 || mappingTarget) && <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-5">
      <section role="dialog" aria-modal="true" aria-label={mappingTarget ? 'Match draft products' : 'CSV ready'} className="max-h-[85vh] w-full max-w-lg overflow-auto border border-border bg-card p-6">
        <div className="mb-5 flex items-center justify-between gap-4"><h2 className="font-display text-2xl">{mappingTarget ? 'Match products' : 'CSV ready'}</h2><Button variant="ghost" size="icon" aria-label="Close CSV download" title="Close" onClick={closeDialog}><X /></Button></div>
        {note && <p className="mb-4 text-sm text-muted-foreground">{note}</p>}
        {mappingTarget && <div className="space-y-4">
          <div>
            <p className="text-xs text-muted-foreground">Product {unmatchedNames.indexOf(mappingTarget) + 1} of {unmatchedNames.length}</p>
            <p className="mt-1 font-medium">{mappingTarget}</p>
          </div>
          <form className="flex gap-2" onSubmit={event => void searchProducts(event)}>
            <label className="sr-only" htmlFor="saved-product-search">Search saved Shopify products</label>
            <Input id="saved-product-search" value={searchTerm} onChange={event => { setSearchTerm(event.target.value); setSearchResults([]); setHasSearched(false); }} placeholder="Search saved Shopify products" maxLength={100} />
            <Button type="submit" disabled={searching}>{searching ? 'Searching…' : 'Search'}</Button>
          </form>
          {searchResults.length > 0 && <ul className="max-h-64 space-y-2 overflow-auto" aria-label="Saved Shopify products">
            {searchResults.map(product => <li key={product.id}>
              <Button type="button" variant="outline" className="h-auto w-full justify-start whitespace-normal p-3 text-left" onClick={() => chooseProduct(product)}>
                <span className="block min-w-0">
                  <span className="block">{product.title || 'Untitled product'}</span>
                  <span className="block break-all text-xs text-muted-foreground">/{product.handle} · ID {product.externalId ?? 'unavailable'}</span>
                </span>
              </Button>
            </li>)}
          </ul>}
          {!searching && searchResults.length === 0 && <p className="text-sm text-muted-foreground">{hasSearched ? 'No saved products matched. Try a shorter search or check the saved store product list.' : 'Search to see products from the saved Shopify list. Check the title, handle, and ID before selecting.'}</p>}
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button variant="outline" onClick={() => buildFiles(pendingReviews, savedCatalog, mappings)}>Prepare with unmatched IDs blank</Button>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>}
        {files.length > 0 && <div className="space-y-3">{files.map((file, index) => <div key={`${index}-${file.name}`} className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <span className="min-w-0 flex-1 break-all text-sm">{file.name}</span>
          <Button onClick={() => { void deliverCsv(file.csv, file.name).catch(() => setError('The file could not be saved. Please try again.')); }}><Download />Download</Button>
        </div>)}</div>}
        {files.length > 0 && !mappingTarget && Object.keys(mappings).length > 0 && <div className="mt-5 border-t border-border pt-4">
          <p className="mb-2 text-sm font-medium">Saved product matches</p>
          <ul className="space-y-2">
            {[...new Set(pendingReviews.map(review => review.product))]
              .filter(name => mappings[productTitleKey(name)])
              .map(name => <li key={name} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0 truncate">{name} → {mappings[productTitleKey(name)]?.title}</span>
                <Button variant="ghost" size="sm" onClick={() => {
                  setMappingTarget(name);
                  setSearchTerm(name);
                  setSearchResults([]);
                  setHasSearched(false);
                  setError('');
                }}>Change</Button>
              </li>)}
          </ul>
        </div>}
        {error && files.length > 0 && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
      </section>
    </div>}
  </>;
}