import { createFileRoute, Link } from '@tanstack/react-router';
import { useSuspenseQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import * as XLSX from 'xlsx';
import { Download, Pencil, Trash2, ArrowLeft, ArrowRight, Save, X, RefreshCw } from 'lucide-react';
import { draftsQuery, sessionsQuery } from '@/lib/draft-queries';
import { deleteDraft, getSessionDrafts, updateDraft } from '@/lib/drafts.functions';
import { findShopProducts, listShopifyProducts } from '@/lib/shopify-catalog.functions';
import { draftExportRows, matchCatalogProduct, mergeCatalogProducts, type CatalogProductRef } from '@/lib/drafts';
import { CsvDownload } from '@/components/csv-download';
import type { Review } from '@/lib/reviews';
import { DraftEntry } from '@/components/draft-entry';
import { Button } from '@/components/ui/button';
import { OwnerGate } from '@/components/owner-session';
import { supabase } from '@/integrations/supabase/client';
const defaults = { search: '', product: '', rating: 0, page: 0 };
export const Route = createFileRoute('/_authenticated/drafts')({
  head: () => ({ meta: [
    { title: 'Private Draft Library — Mirage Review Atelier' }, { name: 'description', content: 'Owner-only saved AI-generated Mirage drafts, writing settings and private Excel exports.' },
    { property: 'og:title', content: 'Private Draft Library — Mirage Review Atelier' }, { property: 'og:description', content: 'Securely manage private Mirage drafts. No customer-testimonial publication.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
  ] }),
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(draftsQuery(defaults)), context.queryClient.ensureQueryData(sessionsQuery)]),
  errorComponent: ({ error, reset }) => <main className="p-8"><p className="text-sm text-muted-foreground">{error instanceof Error ? error.message : 'Your private drafts could not be opened.'}</p><Button variant="outline" onClick={reset}>Try again</Button><Button asChild variant="ghost"><Link to="/">Back to Atelier</Link></Button></main>,
  component: () => <OwnerGate><Library /></OwnerGate>,
});
function Library() {
  const [filters, setFilters] = useState(defaults);
  const [search, setSearch] = useState('');
  const [product, setProduct] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [editing, setEditing] = useState<Review | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [details, setDetails] = useState<string | null>(null);
  const { data, isFetching: fetchingDrafts } = useSuspenseQuery(draftsQuery(filters));
  const { data: sessions, isFetching: fetchingSessions } = useSuspenseQuery(sessionsQuery);
  const loadSession = useServerFn(getSessionDrafts);
  const client = useQueryClient();
  const update = useServerFn(updateDraft);
  const remove = useServerFn(deleteDraft);
  const loadCatalog = useServerFn(listShopifyProducts);
  const findProducts = useServerFn(findShopProducts);
  async function fetchShopifyCatalog(names: string[]): Promise<CatalogProductRef[]> {
    let known: CatalogProductRef[] = [];
    try {
      const saved = await findProducts({ data: { names } });
      known = saved.products;
    } catch { /* try Shopify directly if the saved product list is unavailable */ }
    if (names.every((name) => matchCatalogProduct(name, known))) return known;
    try {
      const live = await loadCatalog();
      return mergeCatalogProducts(known, live.products);
    } catch { return known; }
  }
  async function save() {
    if (!editing) return;
    setBusy(true); setNote('');
    try { await update({ data: editing }); setEditing(null); await client.invalidateQueries({ queryKey: ['private-drafts'] }); setNote('Draft saved.'); }
    catch { setNote('Your changes could not be saved. Please try again.'); }
    finally { setBusy(false); }
  }
  async function confirmDelete(id: string) {
    setBusy(true); setNote('');
    try { await remove({ data: id }); setDeleting(null); setSelected(s => s.filter(x => x !== id)); await client.invalidateQueries({ queryKey: ['private-drafts'] }); setNote('Draft deleted.'); }
    catch { setNote('This draft could not be deleted. Please try again.'); }
    finally { setBusy(false); }
  }
  function exportSelected() {
    const chosen = data.drafts.filter(r => selected.includes(r.id));
    const wb = XLSX.utils.book_new(); const ws = XLSX.utils.json_to_sheet(draftExportRows(chosen));
    ws['!cols'] = [5,8,35,90,20,30,20,15,25,45].map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, 'Private AI Drafts'); XLSX.writeFile(wb, `mirage-private-drafts-${chosen.length}.xlsx`);
  }
  return <div className="min-h-screen bg-background text-foreground">
    <header className="topbar flex-wrap gap-3"><Link to="/" className="wordmark">MIRAGE</Link><div className="flex gap-3"><Button asChild variant="ghost"><Link to="/"><ArrowLeft />Atelier</Link></Button><Button variant="ghost" onClick={() => supabase.auth.signOut()}>Sign out</Button></div></header>
    <main className="mx-auto max-w-5xl px-6 py-12 md:px-12">
      <p className="eyebrow">Private · Made by Rudra</p><h1 className="mt-4 font-display text-4xl">Draft library</h1>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-b border-border pb-5"><p className="text-sm text-muted-foreground">{data.count} AI-generated drafts</p><div className="flex flex-wrap gap-2"><CsvDownload reviews={data.drafts.filter(r => selected.includes(r.id))} loadCatalog={fetchShopifyCatalog} label={`Export CSV (${selected.length})`} /><CsvDownload reviews={data.drafts.filter(r => selected.includes(r.id))} loadCatalog={fetchShopifyCatalog} label="CSV per product" perProduct /><Button variant="outline" disabled={!selected.length} onClick={exportSelected}><Download />Export Excel ({selected.length})</Button></div></div>
      <section aria-label="Sessions" className="border-b border-border py-8">
        <div className="flex items-center justify-between gap-3"><h2 className="font-display text-2xl">Sessions</h2><Button variant="ghost" size="icon" title="Refresh saved drafts" aria-label="Refresh saved drafts" disabled={fetchingDrafts || fetchingSessions} onClick={() => { void client.invalidateQueries({ queryKey: ['private-drafts'] }).catch(() => setNote('Saved drafts could not refresh. Please try again.')); }}><RefreshCw className={fetchingDrafts || fetchingSessions ? 'motion-safe:animate-spin' : ''} /></Button></div>
        <p className="mt-1 text-sm text-muted-foreground">Each day of writing, newest first. A long run shows one entry per day. Download a day in one tap.</p>
        {!sessions.length && <p className="mt-6 text-sm text-muted-foreground">No sessions yet.</p>}
        <ul className="mt-5 space-y-3">{sessions.map(s => <li key={s.key} className="grid gap-3 border border-border p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="min-w-0">
            <p className="text-sm font-medium">{new Date(s.lastSavedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })} · {s.drafts} drafts · {s.productCount} {s.productCount === 1 ? 'product' : 'products'}</p>
            <p className="mt-1 text-xs text-muted-foreground">Last saved {new Date(s.lastSavedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })} IST{s.queueRun ? ` · Started ${new Date(s.startedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}` : ''}</p>
            <p className="mt-1 truncate text-xs text-muted-foreground">{s.queueRun ? 'Queue run · saved this day' : 'Saved that day'} · {s.products.join(', ')}{s.productCount > s.products.length ? ` and ${s.productCount - s.products.length} more` : ''}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <CsvDownload reviews={[]} loadReviews={async () => (await loadSession({ data: { key: s.key } })).drafts} loadCatalog={fetchShopifyCatalog} label="Download CSV" />
            <CsvDownload reviews={[]} loadReviews={async () => (await loadSession({ data: { key: s.key } })).drafts} loadCatalog={fetchShopifyCatalog} label="CSV per product" perProduct />
          </div>
        </li>)}</ul>
      </section>
      <h2 className="mt-8 font-display text-2xl">All drafts</h2>
      <form className="grid gap-3 py-6 md:grid-cols-[1fr_1fr_150px_auto]" onSubmit={e => { e.preventDefault(); setSelected([]); setFilters({ ...filters, search, product, page: 0 }); }}>
        <input aria-label="Search saved drafts" placeholder="Search drafts" className="field" value={search} onChange={e => setSearch(e.target.value)} />
        <input aria-label="Filter by product" placeholder="Product" className="field" value={product} onChange={e => setProduct(e.target.value)} />
        <select aria-label="Filter by rating" className="field" value={filters.rating} onChange={e => { setSelected([]); setFilters({ ...filters, rating: Number(e.target.value), page: 0 }); }}><option value={0}>All ratings</option>{[1,1.5,2,2.5,3,3.5,4,4.5,5].map(n => <option key={n} value={n}>{n} stars</option>)}</select>
        <Button variant="outline">Search</Button>
      </form>
      {note && <p role="status" className="mb-4 text-sm text-muted-foreground">{note}</p>}
      {data.drafts.length > 0 && <label className="mb-5 flex items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={data.drafts.every(r => selected.includes(r.id))} onChange={e => setSelected(e.target.checked ? data.drafts.map(r => r.id) : [])} />Select this page</label>}
      {!data.drafts.length && <p className="py-16 text-center text-muted-foreground">{data.count ? 'No drafts on this page.' : 'No saved drafts match.'}</p>}
      <div className="space-y-5">{data.drafts.map(r => <div key={r.id}>
        <div className="mb-2 flex items-center gap-2"><input aria-label={`Select draft ${r.heading || r.product}`} type="checkbox" checked={selected.includes(r.id)} onChange={e => setSelected(s => e.target.checked ? [...s, r.id] : s.filter(id => id !== r.id))} /><span className="text-xs text-muted-foreground">{new Date(r.createdAt).toLocaleDateString()}</span></div>
        <DraftEntry draft={r}><div className="flex gap-1"><Button variant="ghost" size="sm" onClick={() => setDetails(details === r.id ? null : r.id)}>Details</Button><Button variant="ghost" size="icon" title="Edit draft" aria-label={`Edit draft ${r.heading || r.product}`} onClick={() => setEditing(r)}><Pencil /></Button><Button variant="ghost" size="icon" title="Delete draft" aria-label={`Delete draft ${r.heading || r.product}`} onClick={() => setDeleting(r.id)}><Trash2 /></Button></div></DraftEntry>
        {details === r.id && <div className="border-x border-b border-border px-6 py-4 text-xs text-muted-foreground"><p>Saved {new Date(r.createdAt).toLocaleString()} · AI-generated · Private</p><pre className="mt-3 whitespace-pre-wrap break-words font-sans">{JSON.stringify(r.context, null, 2)}</pre></div>}
        {deleting === r.id && <div className="flex flex-wrap items-center gap-3 border border-border p-4 text-sm"><span>Delete this private draft?</span><Button variant="destructive" disabled={busy} onClick={() => confirmDelete(r.id)}>Delete draft</Button><Button variant="ghost" onClick={() => setDeleting(null)}>Cancel</Button></div>}
      </div>)}</div>
      <div className="mt-8 flex items-center justify-between gap-3"><Button variant="outline" disabled={filters.page === 0} onClick={() => { setSelected([]); setFilters({ ...filters, page: filters.page - 1 }); }}><ArrowLeft />Previous</Button><p className="text-xs text-muted-foreground">Page {filters.page + 1}</p><Button variant="outline" disabled={(filters.page + 1) * 50 >= data.count} onClick={() => { setSelected([]); setFilters({ ...filters, page: filters.page + 1 }); }}>Next<ArrowRight /></Button></div>
    </main>
    {editing && <div className="fixed inset-0 z-40 flex items-center justify-center bg-background/95 px-5 py-8"><form role="dialog" aria-modal="true" aria-label="Edit private draft" className="w-full max-w-2xl overflow-auto border border-border bg-card p-6 max-h-[90vh]" onSubmit={e => { e.preventDefault(); void save(); }}>
      <div className="flex justify-between"><h2 className="font-display text-2xl">Edit private draft</h2><Button type="button" variant="ghost" size="icon" title="Close" aria-label="Close edit draft" onClick={() => setEditing(null)}><X /></Button></div>
      <label className="label mt-6">Heading<input className="field mt-2" value={editing.heading} onChange={e => setEditing({ ...editing, heading: e.target.value })} /></label>
      <label className="label mt-4">Draft text<textarea required className="field mt-2 min-h-40" value={editing.review} onChange={e => setEditing({ ...editing, review: e.target.value })} /></label>
      <div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="label">Draft name<input className="field mt-2" value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} /></label><label className="label">Rating<select className="field mt-2" value={editing.rating} onChange={e => setEditing({ ...editing, rating: Number(e.target.value) })}>{[1,1.5,2,2.5,3,3.5,4,4.5,5].map(n => <option key={n} value={n}>{n} stars</option>)}</select></label></div>
      <Button disabled={busy} className="mt-5"><Save />Save changes</Button>{note && <p role="status" className="mt-3 text-sm text-muted-foreground">{note}</p>}
    </form></div>}
  </div>;
}
