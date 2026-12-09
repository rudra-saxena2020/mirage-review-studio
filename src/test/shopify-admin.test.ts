// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { readMirageShopifyProducts } from "@/lib/shopify-admin.server";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function configureConnection() {
  vi.stubEnv("LOVABLE_API_KEY", "fixture-app-key");
  vi.stubEnv("UDC_MIRAGE_SHOPIFY_ADMIN_API_KEY", "fixture-connection-key");
}

describe("authorized Mirage product reads", () => {
  it("loads a collection by handle through either collection type", async () => {
    configureConnection();
    const calls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      calls.push(url);
      if (url.includes("custom_collections.json")) return Response.json({ custom_collections: [] });
      if (url.includes("smart_collections.json")) return Response.json({ smart_collections: [{ id: 660156285001 }] });
      if (url.includes("/collections/660156285001/products.json")) {
        return Response.json({ products: [{ id: 7400163377225, title: "Cyme Edition Textured Black Cherry", handle: "cyme-edition-textured-black-cherry", vendor: "Polene" }] });
      }
      throw new Error(`Unexpected read: ${url}`);
    }));

    const products = await readMirageShopifyProducts(new URL("https://themirage.store/collections/polene-women-handbags?_pos=1&_psq=Polene"));
    expect(products).toEqual([{ id: 7400163377225, title: "Cyme Edition Textured Black Cherry", handle: "cyme-edition-textured-black-cherry", vendor: "Polene" }]);
    expect(calls).toHaveLength(3);
    expect(calls.every((url) => url.startsWith("https://connector-gateway.lovable.dev/udc_mirage_shopify_admin/admin/api/2026-07/"))).toBe(true);
  });

  it("loads a product link by its exact handle", async () => {
    configureConnection();
    const fetchMock = vi.fn(async (_input: string | URL | Request) => Response.json({ products: [{ id: 1, title: "Numéro Un", handle: "numero-un" }] }));
    vi.stubGlobal("fetch", fetchMock);

    const products = await readMirageShopifyProducts(new URL("https://themirage.store/products/numero-un?variant=2"));
    expect(products?.[0]?.handle).toBe("numero-un");
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("handle=numero-un");
  });

  it("does not send shop credentials for another store or without configuration", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    configureConnection();
    expect(await readMirageShopifyProducts(new URL("https://example.com/collections/bags"))).toBeNull();

    vi.stubEnv("UDC_MIRAGE_SHOPIFY_ADMIN_API_KEY", "");
    expect(await readMirageShopifyProducts(new URL("https://themirage.store/collections/bags"))).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
