// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({ middleware() { return this; }, inputValidator() { return this; }, handler(fn: unknown) { return fn; } }),
}));
vi.mock('@/lib/owner-access', () => ({ requireOwner: {} }));
import { listShopifyProducts } from '@/lib/shopify-catalog.functions';

const list = listShopifyProducts as unknown as () => Promise<{ shopDomain: string; products: Array<{ id: number; externalId: number; title: string; handle: string }> }>;
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
describe('Shopify-only product catalog', () => {
  it('reads products only from Shopify without a review-service request', async () => {
    vi.stubEnv('MAIN_SHOPIFY_STORE_URL', 'https://mirage.myshopify.com');
    for (const name of ['MAIN_SHOPIFY_ACCESS_TOKEN', 'SHOPIFY_ADMIN_TOKEN', 'SHOPIFY_ACCESS_TOKEN']) vi.stubEnv(name, '');
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify({
      products: [{ id: 9001, title: 'Silk Scarf', handle: 'silk-scarf' }],
    })));
    expect(await list()).toEqual({ shopDomain: 'mirage.myshopify.com', products: [{ id: 9001, externalId: 9001, title: 'Silk Scarf', handle: 'silk-scarf' }] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe('https://mirage.myshopify.com/products.json?limit=250&page=1');
  });
  it('makes no requests when no Shopify domain is configured', async () => {
    vi.stubEnv('MAIN_SHOPIFY_STORE_URL', ''); vi.stubEnv('SHOPIFY_STORE_DOMAIN', '');
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    expect((await list()).products).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('falls back to public Shopify identifiers when the admin request times out', async () => {
    vi.stubEnv('MAIN_SHOPIFY_STORE_URL', 'mirage.myshopify.com');
    vi.stubEnv('MAIN_SHOPIFY_ACCESS_TOKEN', 'test-token');
    const fetchMock = vi.spyOn(globalThis, 'fetch')
      .mockRejectedValueOnce(new DOMException('Timed out', 'TimeoutError'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ products: [{ id: 9001, title: 'Silk Scarf', handle: 'silk-scarf' }] })));
    expect((await list()).products[0]?.externalId).toBe(9001);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]?.[1]?.headers).toEqual({ Accept: 'application/json' });
  });
  it('returns without blocking exports when both Shopify paths fail', async () => {
    vi.stubEnv('MAIN_SHOPIFY_STORE_URL', 'mirage.myshopify.com');
    vi.stubEnv('MAIN_SHOPIFY_ACCESS_TOKEN', 'test-token');
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unavailable'));
    expect((await list()).products).toEqual([]);
  });
});