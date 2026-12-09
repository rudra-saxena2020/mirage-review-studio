const GATEWAY_URL = "https://connector-gateway.lovable.dev/udc_mirage_shopify_admin";
const API_PREFIX = "/admin/api/2026-07";
const SHOP_ORIGIN = "https://be410a-5.myshopify.com";
const SHOP_HOSTS = new Set(["themirage.store", "www.themirage.store", "be410a-5.myshopify.com"]);

export type ShopifyAdminProduct = {
  id?: number;
  handle?: string;
  title: string;
  vendor?: string;
  body_html?: string;
  description?: string;
  product_type?: string;
  tags?: string[] | string;
};

type AdminRead<T> = { data: T; nextPath: string | null };

function credentials() {
  const apiKey = process.env["LOVABLE_API_KEY"]?.trim();
  const connectionKey = process.env["UDC_MIRAGE_SHOPIFY_ADMIN_API_KEY"]?.trim();
  return apiKey && connectionKey ? { apiKey, connectionKey } : null;
}

async function adminGet<T>(path: string): Promise<AdminRead<T>> {
  const keys = credentials();
  if (!keys) throw new Error("Shopify read access is not configured.");
  if (!path.startsWith(`${API_PREFIX}/`)) throw new Error("Invalid Shopify read path.");

  const response = await fetch(`${GATEWAY_URL}${path}`, {
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${keys.apiKey}`,
      "X-Connection-Api-Key": keys.connectionKey,
    },
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const body = await response.text();
    console.error(`Shopify read failed [${response.status}]: ${body.slice(0, 1000)}`);
    throw new Error(`Shopify read failed [${response.status}].`);
  }

  const link = response.headers.get("link") ?? "";
  const candidate = link.match(/<([^>]+)>;\s*rel="next"/i)?.[1];
  let nextPath: string | null = null;
  if (candidate) {
    const next = new URL(candidate);
    // Pagination must stay on the connected shop; never forward connection credentials elsewhere.
    if (next.origin === SHOP_ORIGIN && next.pathname.startsWith(`${API_PREFIX}/`)) {
      nextPath = `${next.pathname}${next.search}`;
    }
  }
  return { data: await response.json() as T, nextPath };
}

/** Reads only the connected Mirage shop. Returns null when this URL cannot use that connection. */
export async function readMirageShopifyProducts(pageUrl: URL): Promise<ShopifyAdminProduct[] | null> {
  if (!credentials() || !SHOP_HOSTS.has(pageUrl.hostname.toLowerCase())) return null;
  const path = pageUrl.pathname.replace(/\/$/, "") || "/";
  const fields = "id,title,handle,vendor,body_html,product_type,tags";

  const productMatch = path.match(/^\/products\/([^/]+)$/);
  if (productMatch?.[1]) {
    const handle = decodeURIComponent(productMatch[1]);
    const query = new URLSearchParams({ handle, limit: "1", fields });
    const { data } = await adminGet<{ products?: ShopifyAdminProduct[] }>(`${API_PREFIX}/products.json?${query}`);
    return data.products ?? [];
  }

  const collectionMatch = path.match(/^\/collections\/([^/]+)$/);
  if (!collectionMatch?.[1]) return null;
  const handle = decodeURIComponent(collectionMatch[1]);
  const query = new URLSearchParams({ handle, limit: "1" });
  const [custom, smart] = await Promise.all([
    adminGet<{ custom_collections?: { id: number }[] }>(`${API_PREFIX}/custom_collections.json?${query}`),
    adminGet<{ smart_collections?: { id: number }[] }>(`${API_PREFIX}/smart_collections.json?${query}`),
  ]);
  const collectionId = custom.data.custom_collections?.[0]?.id ?? smart.data.smart_collections?.[0]?.id;
  if (!collectionId) return [];

  const products: ShopifyAdminProduct[] = [];
  let nextPath: string | null = `${API_PREFIX}/collections/${collectionId}/products.json?limit=250&fields=${encodeURIComponent(fields)}`;
  for (let page = 0; page < 40 && nextPath; page++) {
    const result: AdminRead<{ products?: ShopifyAdminProduct[] }> = await adminGet(nextPath);
    const batch = result.data.products ?? [];
    products.push(...batch);
    nextPath = result.nextPath;
    if (batch.length < 250) break;
  }
  return products;
}
