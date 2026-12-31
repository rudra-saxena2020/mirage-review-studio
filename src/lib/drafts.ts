import { z } from "zod";
import { directPlanSchema, reviewCountSchema } from "./direct-brief";
import type { Review } from "./reviews";
import { downloadBlob } from "./file-download";

export const jobSnapshotSchema = z.object({
  id: z.string().uuid(),
  brand: z.string().max(200),
  products: z.array(z.string().min(1).max(500)).min(1),
  perProduct: reviewCountSchema,
  req: z.string().max(10000),
  tags: z.array(z.string().max(300)),
  st: directPlanSchema.shape.settings,
  research: z.string().max(4000),
  banned: z.array(z.string().max(300)).default([]),
  productContext: z.array(z.object({ name: z.string().min(1).max(500), info: z.string().max(1500) })).optional(),
});
// Read old immutable snapshots without weakening validation for newly created jobs.
export const savedJobSnapshotSchema = jobSnapshotSchema.extend({ perProduct: z.number().int().min(1).max(1000) });
export const jobProgressSchema = z.object({
  state: z.enum(["queued", "running", "stopped", "done"]),
  written: z.number().int().min(0),
  remaining: z.array(z.object({ product: z.string(), rating: z.number().min(1).max(5) })).optional(),
  background: z.boolean().optional(),
});
export type DraftJob = z.infer<typeof jobSnapshotSchema> & z.infer<typeof jobProgressSchema> & { runSelected?: boolean };
export const reviewSchema = z.object({
  id: z.string().uuid(),
  rating: z
    .number()
    .min(1)
    .max(5)
    .refine((v) => Number.isInteger(v * 2)),
  heading: z.string().max(2000),
  review: z.string().trim().min(1).max(12000),
  name: z.string().max(300),
  product: z.string().min(1).max(500),
  brand: z.string().max(200),
  model: z.string().max(200),
});
export function assertOwner(authorized: boolean) {
  if (!authorized) throw new Error("Owner access required.");
}
export function resumedJob(job: DraftJob): DraftJob {
  return job.state === "running" && !job.background ? { ...job, state: "stopped" } : job;
}
export function draftExportRows(reviews: Review[]) {
  return reviews.map((r, i) => ({
    "#": i + 1,
    Rating: r.rating,
    Heading: r.heading,
    Review: r.review,
    "Draft name": r.name,
    Product: r.product,
    Brand: r.brand,
    Store: "Mirage",
    Provenance: "AI-generated draft",
    Visibility: "Private — not a customer testimonial",
  }));
}

export type ExportableReview = Review & { createdAt?: string };

export type CatalogProductRef = {
  id: number;
  externalId: number | null;
  title: string;
  handle: string;
};

const CSV_HEADERS = [
  "product_handle",
  "product_id",
  "rating",
  "title",
  "review",
  "reviewer_name",
  "channel",
  "purchase_date",
  "reference",
  "customer_consent",
] as const;

export function toProductHandle(product: string): string {
  return product
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const normalizeTitle = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Normalised title used to look a product up in the saved store list. */
export const productTitleKey = normalizeTitle;

/**
 * Exact lookup keys for one draft product name: the full name plus the name with up to three
 * leading (brand) words removed. Candidates still pass the unique exact/suffix match below.
 */
export function productLookupKeys(productName: string) {
  const words = normalizeTitle(productName).split(" ").filter(Boolean);
  const titleKeys: string[] = [];
  for (let drop = 0; drop <= 3 && words.length - drop >= 2; drop++) titleKeys.push(words.slice(drop).join(" "));
  if (!titleKeys.length && words.length) titleKeys.push(words.join(" "));
  return { titleKeys, handle: toProductHandle(productName) };
}

export function matchCatalogProduct(productName: string, catalog: CatalogProductRef[]): CatalogProductRef | undefined {
  if (!catalog.length) return undefined;
  const targetHandle = toProductHandle(productName);
  const targetTitle = normalizeTitle(productName);

  const exactHandle = catalog.filter((p) => p.handle && p.handle.toLowerCase() === targetHandle);
  if (exactHandle.length === 1) return exactHandle[0];

  const exactTitle = catalog.filter((p) => normalizeTitle(p.title) === targetTitle);
  if (exactTitle.length === 1) return exactTitle[0];

  // Handle brand-prefixed or partial names (e.g. "Vendor Product Title" vs "Product Title") only when unique.
  const suffixMatches = catalog.filter((p) => {
    const h = p.handle.toLowerCase();
    const t = normalizeTitle(p.title);
    return (
      (h && (targetHandle.endsWith(`-${h}`) || h.endsWith(`-${targetHandle}`))) ||
      (t && (targetTitle.endsWith(` ${t}`) || t.endsWith(` ${targetTitle}`)))
    );
  });
  return suffixMatches.length === 1 ? suffixMatches[0] : undefined;
}

/** Merge saved, live, and locally supplied product refs without duplicate handles confusing exact matching. */
export function mergeCatalogProducts(...catalogs: CatalogProductRef[][]): CatalogProductRef[] {
  const merged = new Map<string, CatalogProductRef>();
  for (const product of catalogs.flat()) {
    const handle = product.handle.trim().toLowerCase();
    const key = handle
      ? `handle:${handle}`
      : product.externalId != null
        ? `id:${product.externalId}`
        : `local:${product.id}`;
    const existing = merged.get(key);
    if (!existing || (existing.externalId == null && product.externalId != null)) merged.set(key, product);
  }
  return [...merged.values()];
}

export function groupDraftsByProduct(reviews: ExportableReview[]) {
  const groups = new Map<string, ExportableReview[]>();
  for (const r of reviews) {
    const list = groups.get(r.product);
    if (list) list.push(r);
    else groups.set(r.product, [r]);
  }
  return Array.from(groups.entries()).map(([product, items]) => ({
    product,
    handle: toProductHandle(product) || "product",
    reviews: items,
  }));
}

export function productCsvFilename(product: string): string {
  const name = product
    .normalize("NFKC")
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/g, "")
    .slice(0, 180)
    .trim();
  const safeName = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) ? `Product ${name}` : name;
  return `${safeName || "Product"}.csv`;
}

function csvCell(value: string | number | null | undefined): string {
  const str = value == null ? "" : String(value);
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function draftCsvRows(
  reviews: ExportableReview[],
  _now = new Date(),
  catalog: CatalogProductRef[] = [],
  productMappings: Record<string, CatalogProductRef> = {},
) {
  return reviews.map((r) => {
    const matched = productMappings[r.product] ?? productMappings[productTitleKey(r.product)] ?? matchCatalogProduct(r.product, catalog);
    return {
      title: r.heading,
      review: r.review,
      rating: r.rating,
      reviewer_name: r.name,
      product_id: matched?.externalId == null ? "" : String(matched.externalId),
      // Never guess an address from the name: stores often use different ones (e.g. "le-grand-bambino-1").
      product_handle: matched?.handle ?? "",
      // Generated drafts have no real purchase, contact channel or customer consent.
      channel: "",
      purchase_date: "",
      reference: "",
      customer_consent: "",
    };
  });
}

export function draftExportCsv(
  reviews: ExportableReview[],
  now = new Date(),
  catalog: CatalogProductRef[] = [],
  productMappings: Record<string, CatalogProductRef> = {},
): string {
  const rows = draftCsvRows(reviews, now, catalog, productMappings);
  return [CSV_HEADERS.join(","), ...rows.map((row) => CSV_HEADERS.map((col) => csvCell(row[col])).join(","))].join(
    "\r\n",
  );
}

export function downloadCsv(filename: string, csv: string) {
  downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), filename);
}

/** A session is one India-time day of one queue run ("<job id>@YYYY-MM-DD"), a whole run (bare job id), or one day of drafts saved outside a run ("day:YYYY-MM-DD"). */
export function draftSessionFilter(key: string): { jobId: string; from?: string; to?: string } | { from: string; to: string } | null {
  const parts = /^(?:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:@(\d{4}-\d{2}-\d{2}))?|day:(\d{4}-\d{2}-\d{2}))$/i.exec(key);
  if (!parts) return null;
  const [, jobId, runDay, looseDay] = parts;
  const day = runDay ?? looseDay;
  if (!day) return jobId ? { jobId } : null;
  const start = new Date(`${day}T00:00:00+05:30`);
  if (Number.isNaN(start.getTime())) return null;
  const range = { from: start.toISOString(), to: new Date(start.getTime() + 86_400_000).toISOString() };
  return jobId ? { jobId, ...range } : range;
}

/** Columns for draft lists. The saved settings of a draft hold every queued product's notes (hundreds of kB), so lists read only the small settings and never the whole column. */
export const DRAFT_LIST_COLUMNS = 'id,product,brand,heading,body,draft_name,rating,model,created_at' as const;
export const DRAFT_SETTINGS_KEYS = ['req', 'tags', 'st', 'banned', 'perProduct', 'research', 'source'] as const;
/** Read for one page of ids only: the database unpacks the whole settings of every row it touches. */
export const DRAFT_SETTINGS_SELECT = 'id,req:writing_context->req,tags:writing_context->tags,st:writing_context->st,banned:writing_context->banned,perProduct:writing_context->perProduct,research:writing_context->research,source:writing_context->source' as const;
/** The small settings of a listed draft, without empty entries. */
export function draftListSettings(row: Record<string, unknown>) {
  return Object.fromEntries(DRAFT_SETTINGS_KEYS.flatMap(key => row[key] == null ? [] : [[key, row[key]]]));
}

/** How many drafts one save may carry: each saved draft keeps a copy of its writing settings, so a large queue saves in small groups to stay within server memory. */
export function draftSaveGroupSize(settings: object, budgetBytes = 4_000_000) {
  return Math.min(1000, Math.max(1, Math.floor(budgetBytes / Math.max(1, JSON.stringify(settings).length))));
}
