import { describe, expect, it } from 'vitest';
import { assertOwner, draftCsvRows, draftExportCsv, draftExportRows, groupDraftsByProduct, jobSnapshotSchema, savedJobSnapshotSchema, resumedJob, reviewSchema, productCsvFilename, productLookupKeys, mergeCatalogProducts } from '@/lib/drafts';

const snapshot = {
  id: '821226f0-38bc-4a55-b3b3-cda0788a8000', brand: 'Jacquemus', products: ['Le Chiquito Mini Bag'],
  perProduct: 75, req: 'Private writing samples', tags: ['gifting'], research: 'Materials and capacity', banned: ['cheap'],
  st: { length: 'short' as const, emoji: 'none' as const, names: 'anonymous' as const, headings: 'never' as const, storeName: 'Mirage' },
};
const review = { id: '821226f0-38bc-4a55-b3b3-cda0788a8001', product: snapshot.products[0] ?? '', brand: 'Jacquemus', rating: 4.5, heading: '', review: 'A private writing sample.', name: 'Customer', model: 'test' };
describe('private draft rules', () => {
  it('names product CSVs after the product without numbering or draft-count suffixes', () => {
    expect(productCsvFilename('Le Chiquito Mini Bag')).toBe('Le Chiquito Mini Bag.csv');
    expect(productCsvFilename('Jacquemus Le Grand Bambino Beige')).toBe('Jacquemus Le Grand Bambino Beige.csv');
  });
  it('keeps product filenames safe on desktop and mobile while preserving readable names', () => {
    expect(productCsvFilename('  Le Bambino: Black/Gold  ')).toBe('Le Bambino- Black-Gold.csv');
    expect(productCsvFilename('Polène Neuf')).toBe('Polène Neuf.csv');
    expect(productCsvFilename('CON')).toBe('Product CON.csv');
    expect(productCsvFilename('')).toBe('Product.csv');
  });
  it('denies accounts without an explicitly assigned owner role', () => {
    expect(() => assertOwner(false)).toThrow('Owner access required');
    expect(() => assertOwner(true)).not.toThrow();
  });
  it('marks every exported generated review private rather than a customer testimonial', () => {
    const row = draftExportRows([review])[0];
    expect(row?.Provenance).toBe('AI-generated draft');
    expect(row?.Visibility).toBe('Private — not a customer testimonial');
  });
  it('resumes an interrupted job without changing its pending work or completed count', () => {
    const job = { ...snapshot, state: 'running' as const, written: 1, remaining: [{ product: 'Le Chiquito Mini Bag', rating: 5 }] };
    expect(resumedJob(job)).toEqual({ ...job, state: 'stopped' });
  });
  it('copies queue priorities and writing settings so subsequent input edits do not change the snapshot', () => {
    const saved = jobSnapshotSchema.parse(snapshot);
    const input = { ...snapshot, tags: [...snapshot.tags], st: { ...snapshot.st } };
    const queued = jobSnapshotSchema.parse(input);
    input.tags.push('new theme'); input.research = 'Updated priorities'; input.st.storeName = 'Changed';
    expect(queued.research).toBe('Materials and capacity');
    expect(queued.tags).toEqual(saved.tags);
    expect(queued.st.storeName).toBe('Mirage');
  });
  it('allows any whole count from 1 to 1000 drafts per product in newly queued jobs', () => {
    for (const perProduct of [0, -1, 1001, 1.5]) {
      expect(jobSnapshotSchema.safeParse({ ...snapshot, perProduct }).success).toBe(false);
    }
    expect(jobSnapshotSchema.safeParse({ ...snapshot, perProduct: 1 }).success).toBe(true);
    expect(jobSnapshotSchema.safeParse({ ...snapshot, perProduct: 40 }).success).toBe(true);
    expect(jobSnapshotSchema.safeParse({ ...snapshot, perProduct: 1001 }).success).toBe(false);
    expect(jobSnapshotSchema.safeParse({ ...snapshot, perProduct: 1000 }).success).toBe(true);
  });
  it('keeps older low-count queue snapshots readable and runnable under current limits', () => {
    const legacy = { ...snapshot, perProduct: 2 };
    expect(savedJobSnapshotSchema.parse(legacy).perProduct).toBe(2);
    expect(jobSnapshotSchema.safeParse(legacy).success).toBe(true);
  });
  it('preserves half-star ratings and rejects other fractional ratings', () => {
    expect(reviewSchema.parse(review).rating).toBe(4.5);
    expect(reviewSchema.safeParse({ ...review, rating: 4.3 }).success).toBe(false);
  });
  it('exports the offline sample column order and preserves commas and quotes', () => {
    const csv = draftExportCsv([
      {
        ...review,
        heading: 'Great Product!',
        review: 'This draft has a comma, and "quotes".',
        rating: 5,
        name: 'John Smith',
        createdAt: '2026-11-19T07:18:49.000Z',
      },
    ]);
    expect(csv).toBe(
      [
        'product_handle,product_id,rating,title,review,reviewer_name,channel,purchase_date,reference,customer_consent',
        ',,5,Great Product!,"This draft has a comma, and ""quotes"".",John Smith,,,,',
      ].join('\r\n'),
    );
  });
  it('never invents purchase evidence or customer consent for generated drafts', () => {
    const row = draftCsvRows([review])[0];
    expect(row).toBeDefined();
    expect(row?.channel).toBe('');
    expect(row?.purchase_date).toBe('');
    expect(row?.reference).toBe('');
    expect(row?.customer_consent).toBe('');
  });
  it('matches Shopify product_id and product_handle accurately and separates drafts by product', () => {
    const catalog = [
      { id: 11, externalId: 9001, title: 'Le Chiquito Mini Bag', handle: 'le-chiquito-mini-bag' },
      { id: 12, externalId: 9002, title: 'Silk Scarf', handle: 'silk-scarf' },
    ];
    const items = [
      { ...review, product: 'Jacquemus Le Chiquito Mini Bag', heading: 'Love it', createdAt: '2026-11-19T07:18:49.000Z' },
      { ...review, id: '821226f0-38bc-4a55-b3b3-cda0788a8002', product: 'Silk Scarf', heading: 'Soft', createdAt: '2026-11-19T07:18:49.000Z' },
    ];
    const groups = groupDraftsByProduct(items);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.handle).toBe('jacquemus-le-chiquito-mini-bag');
    expect(groups[1]?.handle).toBe('silk-scarf');

    const firstGroup = groups[0];
    if (!firstGroup) throw new Error('Expected the first product group');
    const csv = draftExportCsv(firstGroup.reviews, new Date('2026-11-19T07:18:49.000Z'), catalog);
    expect(csv).toContain('le-chiquito-mini-bag,9001,4.5,Love it,');
    expect(csv).not.toContain('silk-scarf');
  });
  it('uses the store address even when it differs from the product name, and never guesses one', () => {
    const catalog = [
      { id: 15533485260873, externalId: 15533485260873, title: 'Le Grande Bambino - Black/Gold', handle: 'le-grand-bambino-1' },
      { id: 15731869352009, externalId: 15731869352009, title: 'Le Bambino - Black/Gold', handle: 'le-bambino-black-gold' },
    ];
    const rows = draftCsvRows([
      { ...review, product: 'Le Grande Bambino - Black/Gold' },
      { ...review, product: 'Jacquemus Le Grande Bambino - Black/Gold' },
      { ...review, product: 'Le Grande Bambino - Unknown Colour' },
    ], new Date(), catalog);
    expect(rows.map(row => row.product_handle)).toEqual(['le-grand-bambino-1', 'le-grand-bambino-1', '']);
    expect(rows.map(row => row.product_id)).toEqual(['15533485260873', '15533485260873', '']);
    expect(productLookupKeys('Jacquemus Le Grande Bambino - Black/Gold')).toEqual({
      titleKeys: ['jacquemus le grande bambino black gold', 'le grande bambino black gold', 'grande bambino black gold', 'bambino black gold'],
      handle: 'jacquemus-le-grande-bambino-black-gold',
    });
  });
  it('merges a live catalog product over a handle-only local reference without duplicating it', () => {
    const local = { id: 3, externalId: null, title: 'Le Bambino', handle: 'le-bambino' };
    const live = { id: 155, externalId: 155, title: 'Le Bambino', handle: 'le-bambino' };
    const merged = mergeCatalogProducts([local], [live]);
    expect(merged).toEqual([live]);
    const row = draftCsvRows([{ ...review, product: 'Le Bambino' }], new Date(), merged)[0];
    expect(row).toMatchObject({ product_handle: 'le-bambino', product_id: '155' });
  });
  it('never exports a local database ID as a Shopify product ID', () => {
    const catalog = [{ id: 3, externalId: null, title: 'Le Bambino', handle: 'le-bambino' }];
    const row = draftCsvRows([{ ...review, product: 'Le Bambino' }], new Date(), catalog)[0];
    expect(row).toMatchObject({ product_handle: 'le-bambino', product_id: '' });
  });
  it('uses an explicit saved-product choice when an AI draft name has no automatic match', () => {
    const product = { id: 22, externalId: 9002, title: 'Saved Shopify title', handle: 'saved-product-handle' };
    const rows = draftCsvRows([{ ...review, product: 'AI wording that does not match' }], new Date(), [], {
      'AI wording that does not match': product,
    });
    expect(rows[0]).toMatchObject({ product_id: '9002', product_handle: 'saved-product-handle' });
  });
});

import { draftSessionFilter } from '@/lib/drafts';
describe('draft sessions', () => {
  it('reads a queue run by its id', () => {
    expect(draftSessionFilter('09a4c20d-2ef2-4ee8-b9c8-20b9102d83a9')).toEqual({ jobId: '09a4c20d-2ef2-4ee8-b9c8-20b9102d83a9' });
  });
  it('reads one India-time day of a long queue run', () => {
    expect(draftSessionFilter('09a4c20d-2ef2-4ee8-b9c8-20b9102d83a9@2026-12-07')).toEqual({ jobId: '09a4c20d-2ef2-4ee8-b9c8-20b9102d83a9', from: '2026-12-06T18:30:00.000Z', to: '2026-12-07T18:30:00.000Z' });
    expect(draftSessionFilter('09a4c20d-2ef2-4ee8-b9c8-20b9102d83a9@2026-13-99')).toBeNull();
  });
  it('reads a day session as one India-time day', () => {
    expect(draftSessionFilter('day:2026-12-02')).toEqual({ from: '2026-12-01T18:30:00.000Z', to: '2026-12-02T18:30:00.000Z' });
  });
  it('rejects anything else', () => {
    expect(draftSessionFilter('day:2026-13-99')).toBeNull();
    expect(draftSessionFilter('everything')).toBeNull();
  });
});

describe('draft list size', () => {
  it('reads only the small settings of a draft, never every queued product', async () => {
    const { DRAFT_LIST_COLUMNS, DRAFT_SETTINGS_SELECT, draftListSettings } = await import('@/lib/drafts');
    expect(DRAFT_LIST_COLUMNS).not.toMatch(/\*|writing_context/);
    expect(DRAFT_SETTINGS_SELECT).not.toMatch(/\*|writing_context(,|$)|productContext|products/);
    expect(DRAFT_SETTINGS_SELECT).toContain('req:writing_context->req');
    expect(draftListSettings({ id: 'x', req: 'Warm tone', tags: ['gift'], research: null, productContext: ['big'] })).toEqual({ req: 'Warm tone', tags: ['gift'] });
  });
});

describe('saving current drafts', () => {
  it('saves a large queue in small groups and a small one in a single request', async () => {
    const { draftSaveGroupSize } = await import('@/lib/drafts');
    expect(draftSaveGroupSize({ req: 'short' })).toBe(1000);
    expect(draftSaveGroupSize({ productContext: 'x'.repeat(480_000) })).toBe(8);
    expect(draftSaveGroupSize({ productContext: 'x'.repeat(9_000_000) })).toBe(1);
  });
});
