# Mirage review engine: initial environment audit

**Inspected:** 25 November 2026. Read-only inspection of the public storefront and this project's source. No Shopify changes, customer-data imports or deployment were performed.

## Verified findings

| Area | Evidence |
| --- | --- |
| Live theme | Public `Shopify.theme` reports **Concept 5.2.0**, theme ID `192423788617`, role `main`, named “Copy of PLP Mirage X Shopflo - 23 Nov 2026” (with additional spaces in the original name). This is not Dawn. |
| Product structure | `/products/le-grand-bambino-1` renders separate main-product, help-drawer, recommendations, review-card, FAQ and press sections, plus shared header, cart drawer, mobile dock and footer. Actual Liquid and JSON template source is not available yet. |
| Existing reviews | Judge.me CSS and JavaScript are present. A separate custom “From Our Customers” section is also rendered: `review_card_Vjxek8`, using `press-card`, `press-title`, `press-description`, `publisher-name` and `mrg-review-stars` classes, modal markup and duplicated carousel cards. Neither its source records nor product-mapping logic can be verified from HTML. |
| Other integrations | Shopflo scripts and styles, Bitespeed scripts, Shopify cart synchronization and custom cart/header/mobile-dock assets are publicly visible. Presence does not establish configuration or permissions. |
| CSS organization | `theme.css`, `mirage-custom.css`, `apps.css`, sticky-header, mobile-dock and additional custom overrides. Some stylesheet references are repeated in the homepage HTML; no files have been removed or optimized. |
| JavaScript organization | Separate `vendor.js`, `theme.js`, quick-add, Shopflo, cart, sticky-header, mobile-dock and meeting-feedback scripts. Theme source and build workflow remain unverified. |
| Fonts | Public CSS contains multiple font families and overrides, including Sweet Sans, Neue Haas, Optima and “Mirage Proxima Kith 2026”. Multiple body/heading variable declarations exist; the final computed font and licensed font assets must be confirmed against theme source and the reference. |
| Breakpoints | Common rules at 640, 768, 1024, 1280 and 1536px, with additional custom thresholds. Final widget sizing must be tested against the actual theme rather than assuming one universal breakpoint. |
| Product identifiers | The inspected product's public JSON reports ID `15533485260873`, handle `le-grand-bambino-1`, title “Le Grande Bambino - Black/Gold”, one variant and no populated SKU in that variant. This is one example, not a complete product audit. |
| Existing Lovable app | TanStack Start/React application with product-name extraction, AI research, generated review drafts, queue settings and Excel export. There is no connected review database, authenticated review-management interface, historical importer, Shopify proxy or theme app extension in the inspected source. |

## Safest candidate integration points

1. Add a **new Theme App Extension rating block** near the product title/information; it should request only a cached product summary.
2. Add a **new Theme App Extension review section** below product information, scoped by exact Shopify product ID.
3. Add the same reusable review renderer to the Shopify `/pages/reviews` page using a dedicated store-wide block/template on a duplicate theme.
4. Scope all review CSS and JavaScript to new Mirage review elements. Do not reuse generic `press-*` classes or edit shared theme styling.
5. Leave Judge.me and the current custom review section unchanged until the owner approves how they should coexist. Avoid duplicate ratings/sections on the development preview through theme-editor placement, not deletion of existing integrations.
6. Keep imported historical reviews separate from AI-generated drafts; the generator must not be a publishing source for customer testimonials.

**These are candidates, not confirmed template edit points.** The theme export must establish app-block support, actual section schemas, product-template variants and safe placement before implementation.

## Missing inputs and limits

- **Shopify access:** the native connection was declined. The owner will supply Admin API credentials; collect an Admin API access token securely and confirm the original `.myshopify.com` domain, scopes and API access before reads. App credentials alone do not establish Admin API authorization or extension/proxy deployment access.
- **Theme export:** the owner will upload it later. Liquid sections/snippets, JSON templates, settings, fonts, app-block compatibility and deployment remain unverified. A duplicate-theme preview is still required before integration changes.
- **Review source correction:** the owner will use reviews generated in this app, not supply an original historical customer-review file, and has confirmed **Private drafts**. No historical migration, verified-purchase claims or genuine-customer aggregates can be established from those drafts. They must remain private in this app, not be published to Shopify or public example pages. A future genuine-customer storefront phase requires a separate authentic source and approval.
- **Screenshot reference received:** the owner supplied `Screenshot_2026-11-25_132922.png` as the exact design reference on 25 November 2026. It has been visually inspected; this input is no longer outstanding. See the reference notes below.
- **Custom Shopify app access:** an app with approved proxy/extension configuration and its secret is needed for signed proxy requests and Theme App Extension deployment; never paste that secret in chat.

## Exact design reference

- The supplied screenshot is a 1883×527 desktop image of the existing “FROM OUR CUSTOMERS” section: a centered uppercase heading above three equal-width review cards.
- Cards use a warm off-white surface, fine light-grey borders, square corners and no shadows. They contain small black stars, prominent uppercase sans-serif titles, muted grey left-aligned body text with generous line spacing and smaller uppercase supplied names near the bottom.
- The longest title wraps naturally over two lines. Reviews vary in length; the cards share a common height and their names align near the bottom. There are no avatars, verification badges or review images.
- Beneath the cards, square outlined previous/next controls flank the centered count “1–3 / 12”. This screenshot does not show a Read more link or any mobile state.
- Use this reference for visual styling, not as authorization to replace the specification's **one full-width review per row on desktop and mobile** with a three-column carousel. The new layout should allow variable-height text without clipping; retaining the screenshot's equal card height is not required.
- Exact font family, font sizes, colors and responsive behavior cannot be established from the image alone; confirm against the theme export and duplicate-theme rendering. The screenshot is a design reference, not a customer-data import or evidence of authenticity for generated drafts.
- No screenshot asset was embedded in the app, no review content was imported, and no live theme or current app layout was changed.

## Read-only browser baseline

Chromium observations from 25 November 2026 at desktop 1421×938 and mobile 390×844. One navigation per page/device, no CPU/network throttling, approximately ten seconds of observation after DOM-ready. These are preliminary laboratory observations, not field Core Web Vitals, load-test results or performance guarantees.

| Page/device | Observed LCP | Observed CLS | TTFB | Resource entries | Reported resource transfer |
| --- | ---: | ---: | ---: | ---: | ---: |
| Homepage desktop | 2,904 ms | 0.1520 | 448.7 ms | 189 | 6,348,839 bytes |
| Product desktop | 2,476 ms | 0.0920 | 104.5 ms | 404 | 5,436,702 bytes |
| Homepage mobile | 1,420 ms | 0.0135 | 11.6 ms | 370 | 4,696,631 bytes |
| Product mobile | 1,852 ms | 0.0174 | 12.1 ms | 372 | 5,237,700 bytes |

- All four navigations returned HTTP 200, and no horizontal overflow was observed at those viewports.
- The existing custom product review section was present on both product-page navigations.
- First-visit promotional popups appeared in product screenshots on both devices. They were left unchanged; this baseline includes their effects.
- Between 22 and 26 requests failed per navigation; causes were not classified. Browser resource timings may omit transfer sizes without timing permissions, so reported bytes are not complete payload totals.
- No INP, field percentiles, representative-load API latency, new widget size, before/after comparison or review reconciliation has been measured. Repeat comparable baselines when integration resumes; cache/CDN state and popups can change results.

## Sources inspected

- `https://themirage.store/`
- `https://themirage.store/products/le-grand-bambino-1`
- `https://themirage.store/products/le-grand-bambino-1.js`
- Theme CSS URLs linked by the public homepage.
- Current routes, project dependencies, server-function entry points and request middleware.