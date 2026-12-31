import { createServerFn } from "@tanstack/react-start";
import { parseDirectPlan, type DirectPlan } from "@/lib/direct-brief";
import { requireOwner } from "@/lib/owner-access";
import { productTitleKey } from "@/lib/drafts";
import { keyLimitFromResponse } from "@/lib/key-limits";
import { VPS_WRITING_BATCH, writingMaxTokens } from "@/lib/writing-wave";

export { PROVIDERS } from './ai-providers';
export type { ProviderId } from './ai-providers';
import { PROVIDERS, type ProviderId } from './ai-providers';
/** How many keys each service has saved (never the keys themselves). */
export const getKeyCounts = createServerFn({ method: "GET" }).middleware([requireOwner]).handler(async () => {
  const { keysFor, loadSavedKeys } = await import("./ai.server");
  await loadSavedKeys();
  return Object.fromEntries((Object.keys(PROVIDERS) as ProviderId[]).map((p) => [p, keysFor(p).length])) as Record<ProviderId, number>;
});

const fullName = (x: { title: string; vendor?: string }) => {
  const t = x.title.trim().replace(/^[-–]\s*/, "");
  if (!x.vendor || t.toLowerCase().includes(x.vendor.toLowerCase())) return t;
  return (x.title.trim().startsWith("'") ? `${x.vendor}${t}` : `${x.vendor} ${t}`).trim();
};

const strip = (h: string) => h.replace(/<[^>]+>/g, " ").replace(/&nbsp;|&amp;/g, " ").replace(/\s+/g, " ").trim();

const UA = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124 Safari/537.36" };

/** Reads a product or collection page and returns product names. */
export const extractProducts = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator((d: { url: string }) => {
    const u = new URL(d.url);
    if (!/^https?:$/.test(u.protocol)) throw new Error("Bad URL");
    return { url: u.toString() };
  })
  .handler(async ({ data, context }) => {
    const { chat, keysFor, providerOrder, rotatingOrder, loadSavedKeys } = await import("./ai.server");
    await loadSavedKeys();
    const u = new URL(data.url);
    type P = { id?: number; handle?: string; title: string; vendor?: string; body_html?: string; description?: string; product_type?: string; tags?: string[] | string };
    const list: P[] = [];
    let authorizedReadFailed = false;

    // The connected Mirage shop uses its official read-only API when the public storefront challenges automated reads.
    try {
      const { readMirageShopifyProducts } = await import("./shopify-admin.server");
      const authorized = await readMirageShopifyProducts(u);
      if (authorized?.length) list.push(...authorized);
    } catch (error) {
      authorizedReadFailed = true;
      console.error("Authorized shop product read failed:", error instanceof Error ? error.message : "Unknown error");
    }

    // Other Shopify stores can still expose public product lists as JSON.
    if (!list.length) try {
      const path = u.pathname.replace(/\/$/, "");
      if (/\/products\/[^/]+$/.test(path)) {
        const r = await fetch(`${u.origin}${path}.js`, { headers: UA, redirect: "follow" });
        if (r.ok) {
          const j = (await r.json()) as P;
          if (j.title) list.push(j);
        }
      } else {
        for (let page = 1; page <= 40; page++) {
          const r = await fetch(`${u.origin}${path || ""}/products.json?limit=250&page=${page}`, { headers: UA, redirect: "follow" });
          if (!r.ok) break;
          const j = (await r.json()) as { products?: P[] };
          const batch = j.products ?? [];
          list.push(...batch);
          if (batch.length < 250) break;
        }
      }
    } catch { /* fall back to reading the page */ }

    if (list.length) {
      // Keep the saved store list current so CSVs use real product addresses; never blocks the result.
      const rows = list.filter((x) => x.id && x.handle && x.title).map((x) => ({ shopify_id: x.id as number, title: x.title.trim(), handle: x.handle as string, title_key: productTitleKey(x.title) }));
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await context.supabase.from("shop_products").upsert(rows.slice(i, i + 500), { onConflict: "shopify_id" });
        if (error) break;
      }
      const seen = new Set<string>();
      const items = list.map((x) => ({
        name: fullName(x),
        info: strip(`${x.product_type ?? ""}. ${x.body_html ?? x.description ?? ""}`).slice(0, 1200),
        shopifyId: x.id ?? null,
        handle: x.handle ?? "",
      })).filter((x) => !seen.has(x.name) && seen.add(x.name));
      if (items.length) return { ok: true as const, products: items };
    }
    let text = "";
    try {
      const r = await fetch(data.url, { headers: UA, redirect: "follow" });
      text = (await r.text()).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 14000);
    } catch { return { ok: false as const, error: "Could not open that page." }; }
    const prompt = `From this store page text, list every distinct product name being sold (full names, no prices). Return ONLY a JSON array of strings.\n\n${text}`;
    for (const p of providerOrder) {
      const refused = new Set<number>();
      // A key spent on the first model can still read the page with the service's next model.
      for (const model of PROVIDERS[p].models) for (const i of rotatingOrder(p, keysFor(p).length)) {
        if (refused.has(i)) continue;
        const r = await chat(p, i, model, prompt);
        if (!r.ok && "status" in r && r.status >= 400 && r.status < 500) refused.add(i);
        if (!r.ok) continue;
        const m = r.content.match(/\[[\s\S]*\]/);
        try { const arr = JSON.parse(m?.[0] ?? "[]") as string[]; if (arr.length) return { ok: true as const, products: [...new Set(arr.map(String))].map((name) => ({ name, info: "" })) }; } catch { /* next */ }
      }
    }
    return { ok: false as const, error: authorizedReadFailed ? "Rudra couldn't read this shop connection. Please reconnect read-only shop access and try again." : "No products found on that page." };
  });

/** Builds a short product dossier: what it is, materials, size, details, what buyers like or mention. */
export const researchProduct = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator((d: { name: string; brand: string; info: string; instructions?: string }) => ({ name: String(d.name).slice(0, 200), brand: String(d.brand ?? "").slice(0, 80), info: String(d.info ?? "").slice(0, 1500), instructions: String(d.instructions ?? "").slice(0, 2000) }))
  .handler(async ({ data, context }) => {
    const { researchInternal } = await import('./ai.server');
    return researchInternal(data, context.supabase, context.userId);
  });

export const planDirectBrief = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator((d: { instruction: string; products: string[]; current: DirectPlan }) => {
    if (!d.instruction.trim() || d.instruction.length > 6000) throw new Error("Write an instruction of up to 6000 characters.");
    return d;
  })
  .handler(async ({ data }) => {
    const { anyChat } = await import("./ai.server");
    const result = await anyChat(`Turn the user's instruction into a review-writing plan for Mirage. Return ONLY a JSON array with ONE object.
Selected products: ${JSON.stringify(data.products)}
Current plan: ${JSON.stringify(data.current)}
User instruction: ${JSON.stringify(data.instruction)}
Schema: [{"perProduct":75,"brief":"complete writing brief","tags":["fast delivery"],"research":"specific product research priorities","settings":{"length":"mixed","emoji":"few","names":"indian","headings":"always","storeName":"Mirage"}}]
Follow explicit requests within the count limits. perProduct is an integer from 1 to 1000, and one draft per product is allowed. Preserve the current count within those limits unless the user specifies a count. If they specify fewer than 1 per product, use 1. If they specify a total, divide across selected products and round up, with a minimum of 1 per product and a maximum of 1000. Choose relevant tags, a complete brief and research priorities when delegated. Only use these setting values: length short/medium/long/mixed; emoji none/few/some; names indian/global/first/anonymous; headings always/mixed/never. Keep the fixed rating mix. Never claim research has already happened. Do not invent factual product or service claims; tags are writing themes, not verified facts.`);
    if (!result.ok) return result;
    const out = result.content;
    try { return { ok: true as const, plan: parseDirectPlan(out) }; }
    catch { return { ok: false as const, error: "Rudra couldn't understand that instruction. Try a more specific request." }; }
  });

/** Checks every saved key/model allowance with a one-token request. Returns labels, never keys. */
export const getKeyLimits = createServerFn({ method: "POST" }).middleware([requireOwner]).handler(async () => {
  const { keysFor, providerOrder, loadSavedKeys } = await import("./ai.server");
  await loadSavedKeys();
  // CPU generation is not a token-allowance probe.
  const slots = providerOrder.filter((p) => p !== 'vps').flatMap((p) => PROVIDERS[p].models.flatMap((model) => keysFor(p).map((key, keyIndex) => ({ p, key, keyIndex, model }))));
  const keys = await Promise.all(slots.map(async ({ p, key, keyIndex, model }) => {
    try {
      const res = await fetch(PROVIDERS[p].url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({ model, max_tokens: 1, messages: [{ role: "user", content: "hi" }] }),
        signal: AbortSignal.timeout(12_000),
      });
      return { ...keyLimitFromResponse(res.status, res.headers, await res.text()), provider: PROVIDERS[p].label, model, keyNumber: keyIndex + 1 };
    } catch { return { ...keyLimitFromResponse(0, new Headers(), ""), provider: PROVIDERS[p].label, model, keyNumber: keyIndex + 1 }; }
  }));
  return { keys };
});

type In = { provider: ProviderId; keyIndex: number; model: string; prompt: string; count?: number };

export const callModel = createServerFn({ method: "POST" })
  .middleware([requireOwner])
  .inputValidator((d: In) => {
    if (!Object.hasOwn(PROVIDERS, d.provider) || !d.prompt || d.prompt.length > 20000) throw new Error("Bad input");
    if (d.provider === 'vps' && (d.model !== PROVIDERS.vps.model || !Number.isInteger(d.count) || Number(d.count) < 1 || Number(d.count) > VPS_WRITING_BATCH || d.keyIndex !== 0)) throw new Error('VPS Gemma writes a few drafts per request with its writer model.');
    return d;
  })
  .handler(async ({ data }) => {
    const { chat } = await import("./ai.server");
    return chat(data.provider, data.keyIndex, data.model, data.prompt, writingMaxTokens(data.count ?? 8));
  });
