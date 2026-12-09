# Mirage: Shopify connection ka proposed plan

## Abhi kya ready hai

- Private Review Atelier, saved drafts, queue aur Excel exports ready hain.
- Naye writing jobs mein har product ke liye minimum 40 drafts hain.
- Generated drafts private hi rahenge; unhein customer reviews ya public rating totals mein use nahi karenge.
- Uploaded document mein diye gaye review URLs proposed hain, deployed nahi. 10,000+ asli customer reviews ka source abhi supplied nahi hai.
- Shopify connection, proxy configuration aur theme installation abhi verified nahi hain. Live website mein koi change nahi hua.

## Hosting recommendation

Existing Lovable Cloud aur `review.mirage-atlier.tech` use karein. Alag Hostinger VPS, Vercel deployment ya naya API domain is setup ke liye zaroori nahi hai. Existing app TanStack Start par rahega; Node-only backend ya Shopify React Router template se replace nahi karenge.

## Do alag flows

**Private product research:** owner sign-in → authenticated app request → server par Shopify Admin API → product IDs, handles aur approved product details → private writing workspace.

**Future genuine customer-feedback display:** Shopify product page → `/apps/reviews/reviews?product_id=...&limit=10` → Shopify App Proxy → existing app ka signed read endpoint → sirf approved genuine customer feedback → theme mein display.

Private drafts ki table doosre flow se kabhi read nahi hogi. Product counts aur public rating averages bhi generated drafts se nahi banenge.

## Technical details: proposed, not deployed

Shopify supports one App Proxy root, with child paths under that root, and requires `write_app_proxy`. [2](https://shopify.dev/docs/apps/build/online-store/app-proxies)

| Website request | Proposed app endpoint |
| --- | --- |
| `/apps/reviews/summary` | `/api/public/shopify/proxy/summary` |
| `/apps/reviews/reviews` | `/api/public/shopify/proxy/reviews` |
| `/apps/reviews/all` | `/api/public/shopify/proxy/all` |
| `/apps/reviews/images` | `/api/public/shopify/proxy/images` |

Shopify app configuration would point the proxy to `https://review.mirage-atlier.tech/api/public/shopify/proxy`, after deployment and verification. The actual storefront prefix/subpath must be checked on the installed app; the merchant can customize them.

Each endpoint must verify Shopify's documented App Proxy HMAC signature with the installed app's client secret before reading data. An Admin API token alone cannot sign or verify proxy requests. Signed shop identity must match the approved installed store. Use Shopify's query canonicalization, a timing-safe comparison and bounded timestamp freshness; reject unsigned, altered or stale requests. [1](https://shopify.dev/docs/apps/build/online-store/app-proxies/authenticate-app-proxies)

The proxy authenticates the originating shop, not the visitor's administrative privileges. These storefront endpoints remain read-only; owner actions use independent owner-session authorization. [3](https://shopify.dev/docs/apps/build/security/app-server/authenticate-every-request)

- Place external requests under `/api/public/*`; publication bypasses the site sign-in gate there, so every handler verifies its own signature.
- Validate product IDs, page size, sort and cursors. Match by exact Shopify product ID, not approximate product name.
- Read from a separate genuine-feedback dataset, never the private generated-draft dataset. Return only publication-approved text, supplied public author names, ratings and approved images; never emails or private metadata.
- Fetch the first 10 entries; use stable cursor pagination for Load More. Store-wide and image endpoints are also paginated, not unbounded exports.
- Compute summaries from the same approved genuine-feedback dataset as the list. Cache only public responses, scoped to verified shop, product and filters; never cache private sessions publicly.
- Render with a separately scoped Liquid/vanilla-JavaScript Theme App Extension. Render review text safely as text, not raw HTML. Load images lazily and show a contained failure state without breaking the product page.
- Test on a duplicate theme first: first-page fetch, next-page fetch, correct product matching, rating totals, tampered-signature denial, private-data denial, failure isolation and desktop/mobile layout. Publish only after approval.

## Kya abhi pending hai

1. `officialmirage@gmail.com` ka verified app account; last check mein account nahi mila.
2. Secure Shopify authorization and installed-app credentials/configuration. Previously declined connection forms will not be reopened automatically. Theme deployment and App Proxy configuration need app-development access; Admin API product-read access is a separate permission.
3. Genuine customer feedback ka source aur uske public display ki separate approval.
4. Duplicate theme access, compatibility checks aur live publication approval.

**Is stage mein:** sirf connection architecture review kiya gaya hai. Koi public endpoint, importer, Shopify app installation ya theme change implement nahi hua.