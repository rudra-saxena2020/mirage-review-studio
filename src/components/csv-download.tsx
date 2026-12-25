import { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { draftExportCsv, groupDraftsByProduct, matchCatalogProduct, productCsvFilename, type CatalogProductRef, type ExportableReview } from '@/lib/drafts';
import { deliverCsv } from '@/lib/file-download';
import { loadCsvCatalog } from '@/lib/csv-preparation';

type Props = {
  reviews: ExportableReview[];
  loadCatalog: (products: string[]) => Promise<CatalogProductRef[]>;
  label: string;
  perProduct?: boolean;
  /** Fetch the rows on demand (a whole session) instead of using `reviews`. */
  loadReviews?: () => Promise<ExportableReview[]>;
};

export function CsvDownload({ reviews, loadCatalog, label, perProduct = false, loadReviews }: Props) {
  const [preparing, setPreparing] = useState(false);
  const [files, setFiles] = useState<{ name: string; csv: string }[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  function buildFiles(snapshot: ExportableReview[], catalog: CatalogProductRef[]) {
    const now = new Date();
    const unmatched = [...new Set(snapshot.map(review => review.product))].filter(product => !matchCatalogProduct(product, catalog));
    const groups = groupDraftsByProduct(snapshot);
    setFiles(perProduct ? groups.map((group) => ({
      name: productCsvFilename(group.product),
      csv: draftExportCsv(group.reviews, now, catalog),
    })) : [{ name: groups.length === 1 ? productCsvFilename(groups[0]?.product ?? '') : 'Mirage products.csv', csv: draftExportCsv(snapshot, now, catalog) }]);
    setNote(unmatched.length ? `No store product matched: ${unmatched.slice(0, 6).join(', ')}${unmatched.length > 6 ? ` and ${unmatched.length - 6} more` : ''}. Their rows have a blank product address and ID. All writing samples are retained for private reference; no product address is guessed.` : '');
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
    setPreparing(true); setError(''); setNote('');
    let snapshot: ExportableReview[] = [];
    try {
      snapshot = loadReviews ? await loadReviews() : [...reviews];
      if (controller.signal.aborted) return;
      if (!snapshot.length) { setError('No drafts to download.'); return; }
      const names = [...new Set(snapshot.map(review => review.product))];
      const catalog = await loadCsvCatalog(() => loadCatalog(names), controller.signal);
      if (!controller.signal.aborted) buildFiles(snapshot, catalog);
    } catch (cause) {
      if (!controller.signal.aborted && !snapshot.length) setError('The drafts could not be loaded. Please try again.');
      else if (!controller.signal.aborted) {
        buildFiles(snapshot, []);
        setNote('Product matching is unavailable right now. All writing samples are retained for private reference with blank product addresses and IDs; no product address is guessed.');
      }
    } finally {
      if (request.current === controller) { request.current = null; setPreparing(false); }
    }
  }
  return <>
    <Button variant="outline" disabled={(!loadReviews && !reviews.length) || preparing} onClick={() => void prepare()}>{preparing ? 'Preparing CSV…' : label}</Button>
    {preparing && <Button variant="ghost" onClick={cancel}><X />Cancel CSV</Button>}
    {error && !files.length && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {files.length > 0 && <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 p-5">
      <section role="dialog" aria-modal="true" aria-label="CSV ready" className="max-h-[85vh] w-full max-w-lg overflow-auto border border-border bg-card p-6">
        <div className="mb-5 flex items-center justify-between gap-4"><h2 className="font-display text-2xl">CSV ready</h2><Button variant="ghost" size="icon" aria-label="Close CSV download" title="Close" onClick={() => setFiles([])}><X /></Button></div>
        <p className="mb-4 text-sm text-muted-foreground">AI-generated writing samples for private internal reference only. Names and purchase stories are fictional, not customer feedback. Do not publish as customer reviews. Every row includes its AI-generated origin and private-use label.</p>
        {note && <p className="mb-4 text-sm text-muted-foreground">{note}</p>}
        <div className="space-y-3">{files.map((file, index) => <div key={`${index}-${file.name}`} className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <span className="min-w-0 flex-1 break-all text-sm">{file.name}</span>
          <Button onClick={() => { void deliverCsv(file.csv, file.name).catch(() => setError('The file could not be saved. Please try again.')); }}><Download />Download</Button>
        </div>)}</div>
        {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
      </section>
    </div>}
  </>;
}