import { createServerFn } from '@tanstack/react-start';
import { requireOwner } from './owner-access';
import { productLookupKeys, type CatalogProductRef } from './drafts';

type ShopifyApiProduct = { id: number; title?: string; handle?: string };

/** Owner-only, read-only catalog access. Never writes to the Shopify store. */
export const listShopifyProducts = createServerFn({ method: 'GET' })
  .middleware([requireOwner])
  .handler(async () => {
    const shopDomain = (process.env['MAIN_SHOPIFY_STORE_URL']?.trim() || process.env['SHOPIFY_STORE_DOMAIN']?.trim() || '')
      .replace(/^https?:\/\//i, '').replace(/\/+$/, '');
    const products: CatalogProductRef[] = [];
    if (!shopDomain) return { shopDomain, products };
    const token = process.env['MAIN_SHOPIFY_ACCESS_TOKEN']?.trim() || process.env['SHOPIFY_ADMIN_TOKEN']?.trim() || process.env['SHOPIFY_ACCESS_TOKEN']?.trim() || '';
    // Leave time for public fallback and CSV serialization inside the UI's 15s deadline.
    const deadline = Date.now() + 10_000;
    async function readPage(url: string, admin = false): Promise<Response | null> {
      const remaining = deadline - Date.now();
      if (remaining <= 0) return null;
      try {
        return await fetch(url, {
          headers: admin ? { Accept: 'application/json', 'X-Shopify-Access-Token': token } : { Accept: 'application/json' },
          signal: AbortSignal.timeout(Math.min(admin ? 3_000 : 5_000, remaining)),
          redirect: admin ? 'manual' : 'follow',
        });
      } catch { return null; }
    }
    if (token) {
      let nextUrl: string | null = `https://${shopDomain}/admin/api/2024-10/products.json?limit=250&fields=id,title,handle`;
      for (let page = 0; page < 40 && nextUrl; page++) {
        const response = await readPage(nextUrl, true);
        if (!response?.ok) break;
        const json = await response.json().catch(() => null) as { products?: ShopifyApiProduct[] } | null;
        if (!json) break;
        for (const product of json.products ?? []) {
          products.push({ id: product.id, externalId: product.id, title: product.title ?? '', handle: product.handle ?? '' });
        }
        const link: string = response.headers.get('link') ?? '';
        const match: RegExpMatchArray | null = link.match(/<([^>]+)>;\s*rel="next"/i);
        const candidate = match?.[1];
        // Never forward the private token to another host through pagination.
        nextUrl = candidate && new URL(candidate).origin === `https://${shopDomain}` ? candidate : null;
      }
      if (products.length) return { shopDomain, products };
    }
    for (let page = 1; page <= 40; page++) {
      const response = await readPage(`https://${shopDomain}/products.json?limit=250&page=${page}`);
      if (!response?.ok) break;
      const json = await response.json().catch(() => null) as { products?: ShopifyApiProduct[] } | null;
      if (!json) break;
      const batch = json.products ?? [];
      for (const product of batch) {
        products.push({ id: product.id, externalId: product.id, title: product.title ?? '', handle: product.handle ?? '' });
      }
      if (batch.length < 250) break;
    }
    return { shopDomain, products };
  });

/**
 * Owner-only lookup of the given draft product names in the saved store list.
 * Reads only the app's own table; `saved` is false when that list is empty.
 */
export const findShopProducts = createServerFn({ method: 'POST' })
  .middleware([requireOwner])
  .inputValidator((d: { names: string[] }) => ({
    names: [...new Set((Array.isArray(d?.names) ? d.names : []).map(name => String(name).slice(0, 300)).filter(Boolean))].slice(0, 300),
  }))
  .handler(async ({ data, context }) => {
    const found = new Map<number, CatalogProductRef>();
    const add = (rows: { shopify_id: number; title: string; handle: string }[] | null) => {
      for (const row of rows ?? []) found.set(row.shopify_id, { id: row.shopify_id, externalId: row.shopify_id, title: row.title, handle: row.handle });
    };
    const table = () => context.supabase.from('shop_products').select('shopify_id,title,handle');
    // One cheap row check instead of counting the whole list.
    const { data: first, error } = await context.supabase.from('shop_products').select('shopify_id').limit(1);
    if (error) throw new Error('The saved product list could not be opened.');
    if (!first?.length) return { saved: false, products: [] as CatalogProductRef[] };
    const lookups = data.names.map(productLookupKeys);
    const titleKeys = [...new Set(lookups.flatMap(lookup => lookup.titleKeys))];
    const handles = [...new Set(lookups.map(lookup => lookup.handle).filter(Boolean))];
    // Store titles that carry an extra leading brand ("Jacquemus Le Bambino" for a draft named "Le Bambino").
    const suffixes = [...new Set(lookups.map(lookup => lookup.titleKeys[0]).filter((key): key is string => Boolean(key)))];
    const chunks = <T,>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));
    // All lookups run together in a few grouped reads so many products still finish well inside the CSV deadline.
    const results = await Promise.all([
      ...chunks(titleKeys, 100).map(keys => table().in('title_key', keys).limit(1000)),
      ...chunks(handles, 100).map(keys => table().in('handle', keys).limit(1000)),
      // Keys contain only a-z, 0-9 and spaces, so they are safe inside the quoted filter.
      ...chunks(suffixes, 20).map(keys => table().or(keys.map(key => `title_key.like."% ${key}"`).join(',')).limit(200)),
    ]);
    if (results.some(result => result.error)) throw new Error('The saved product list could not be read.');
    for (const result of results) add(result.data);
    return { saved: true, products: [...found.values()] };
  });

/** Owner-only search for an explicit product choice during private draft CSV export. */
export const searchSavedShopProducts = createServerFn({ method: 'POST' })
  .middleware([requireOwner])
  .inputValidator((d: { query: string }) => ({
    query: String(d?.query ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 100),
  }))
  .handler(async ({ data, context }) => {
    if (data.query.length < 2) return { products: [] as CatalogProductRef[] };
    const escaped = data.query.replace(/[\\%_*]/g, '\\$&');
    const pattern = `%${escaped}%`;
    const search = (column: 'title' | 'handle') => context.supabase
      .from('shop_products')
      .select('shopify_id,title,handle')
      .ilike(column, pattern)
      .order('title', { ascending: true })
      .limit(20);
    const [byTitle, byHandle] = await Promise.all([search('title'), search('handle')]);
    if (byTitle.error || byHandle.error) throw new Error('Saved store products could not be searched.');
    const found = new Map<number, CatalogProductRef>();
    for (const row of [...(byTitle.data ?? []), ...(byHandle.data ?? [])]) {
      found.set(row.shopify_id, {
        id: row.shopify_id,
        externalId: row.shopify_id,
        title: row.title,
        handle: row.handle,
      });
    }
    return { products: [...found.values()].slice(0, 30) };
  });
