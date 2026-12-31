import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CsvDownload } from '@/components/csv-download';
import { loadCsvCatalog } from '@/lib/csv-preparation';
import type { CatalogProductRef } from '@/lib/drafts';

vi.mock('@/lib/file-download', () => ({ deliverCsv: vi.fn(async () => {}) }));
import { deliverCsv } from '@/lib/file-download';

const review = { id: '821226f0-38bc-4a55-b3b3-cda0788a8001', product: 'Le Chiquito Mini Bag', brand: 'Jacquemus', rating: 5, heading: 'Private sample', review: 'Private draft text.', name: 'Customer', model: 'test' };
const catalog = [{ id: 11, externalId: 9001, title: review.product, handle: 'le-chiquito-mini-bag' }];

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
  window.localStorage.removeItem('mirage.private-draft-product-mappings.v1');
});

describe('CSV preparation recovery', () => {
  it('returns matched product identifiers when catalog loading succeeds', async () => {
    await expect(loadCsvCatalog(async () => catalog, new AbortController().signal)).resolves.toEqual(catalog);
  });

  it('ends a hanging catalog lookup after 15 seconds', async () => {
    vi.useFakeTimers();
    const result = loadCsvCatalog(() => new Promise(() => {}), new AbortController().signal);
    const assertion = expect(result).rejects.toThrow('Product matching took too long');
    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears the deadline when preparation is cancelled', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const result = loadCsvCatalog(() => new Promise(() => {}), controller.signal);
    const assertion = expect(result).rejects.toThrow('cancelled');
    controller.abort();
    await assertion;
    expect(vi.getTimerCount()).toBe(0);
  });

  it('automatically prepares the same drafts without catalog IDs after 15 seconds and allows a fresh retry', async () => {
    vi.useFakeTimers();
    const load = vi.fn<() => Promise<CatalogProductRef[]>>().mockImplementationOnce(() => new Promise(() => {})).mockResolvedValue(catalog);
    render(<CsvDownload reviews={[review]} loadCatalog={load} label="Download CSV" />);
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeEnabled();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(load).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close CSV download' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Download CSV' })); });
    expect(load).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('still prepares a downloadable file when catalog loading rejects', async () => {
    render(<CsvDownload reviews={[review]} loadCatalog={async () => { throw new Error('Offline'); }} label="Download CSV" />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Download CSV' })); });
    expect(screen.getByRole('button', { name: /^Download$/ })).toBeEnabled();
  });

  it('lets the owner pick a saved Shopify product for an unmatched AI draft', async () => {
    const savedProduct = { id: 22, externalId: 9002, title: 'Saved Shopify title', handle: 'saved-product-handle' };
    const searchCatalog = vi.fn().mockResolvedValue([savedProduct]);
    const loadCatalog = vi.fn(async (names: string[]) => names.includes(savedProduct.handle) ? [savedProduct] : []);
    render(<CsvDownload
      reviews={[{ ...review, product: 'AI wording that does not match' }]}
      loadCatalog={loadCatalog}
      searchCatalog={searchCatalog}
      label="Download CSV"
    />);
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByRole('dialog', { name: 'Match draft products' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByRole('button', { name: /Saved Shopify title/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Saved Shopify title/ }));
    expect(await screen.findByRole('dialog', { name: 'CSV ready' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Download$/ }));
    expect(deliverCsv).toHaveBeenCalledWith(expect.stringContaining('saved-product-handle,9002'), 'AI wording that does not match.csv');
    fireEvent.click(screen.getByRole('button', { name: 'Close CSV download' }));
    fireEvent.click(screen.getByRole('button', { name: 'Download CSV' }));
    expect(await screen.findByRole('dialog', { name: 'CSV ready' })).toBeInTheDocument();
    expect(searchCatalog).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Change' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Download$/ }));
    expect(deliverCsv).toHaveBeenCalledTimes(2);
    expect(deliverCsv).toHaveBeenLastCalledWith(expect.stringContaining('saved-product-handle,9002'), 'AI wording that does not match.csv');
  });

  it('ignores a cancelled request even when its catalog arrives after a new preparation', async () => {
    let resolveOld: ((value: CatalogProductRef[]) => void) | undefined;
    const load = vi.fn<() => Promise<CatalogProductRef[]>>()
      .mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
      .mockResolvedValue(catalog);
    render(<CsvDownload reviews={[review]} loadCatalog={load} label="Download CSV" perProduct />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Download CSV' })); });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel CSV' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Download CSV' })); });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close CSV download' }));
    await act(async () => { resolveOld?.([]); });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});