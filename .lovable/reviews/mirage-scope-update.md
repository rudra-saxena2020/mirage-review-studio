# Mirage review engine: source and access update

## Confirmed changes after plan approval

- The source will be reviews generated in the current Review Atelier, not an original historical customer-review CSV/Excel file.
- The owner prefers Shopify Admin API credentials instead of the native Shopify connection. The native connection and subsequent secure token-entry form were both declined; no new Shopify credential was collected or verified.
- The theme export will be supplied later. No live theme, product, checkout or existing integration has been modified.
- Earlier uploaded review screenshots have been inspected, and a preliminary read-only desktop/mobile browser baseline has been recorded in the environment audit.
- The exact design reference, `Screenshot_2026-11-25_132922.png`, has now been supplied and inspected. Its styling is documented in the environment audit; the specification's one-review-per-row layout remains unchanged. The design-reference upload is no longer outstanding.
- The owner confirmed **Private drafts**: generated reviews remain in this app and are not published as customer testimonials or public AI examples. This supersedes the historical-import and generated-publication portions of the earlier plan.

## Consequences for implementation

- The historical migration, original-customer-data reconciliation and genuine-customer rating aggregates in the approved plan are not applicable to generated drafts.
- Generated content must not be represented as feedback from actual purchasers. The approved destination is private drafts only; do not implement public example mode, Shopify review publishing or customer-rating aggregates from generated entries.
- Do not delete or replace the existing generator while this scope change is being resolved. Storage must retain generated provenance independently from any future authentic customer-review source.
- Theme App Extension deployment, signed proxy requests and product mapping still require verified Shopify access and duplicate-theme compatibility. An Admin API access token is not the same as an app API key or App Proxy signing secret.

## Current blockers

1. **Owner identity:** the revised private-drafts plan was approved and implemented. Production owner access is locked pending the owner's email answer and confirmed app sign-in; no first-user or self-assigned owner access exists.
2. **Shopify access:** the original shop address has been supplied as `be410a-5.myshopify.com`. Securely supplied, verified Admin API authorization remains outstanding. Both connection forms were declined; do not reopen them without a new request.
3. **Theme integration:** the owner deferred the theme export; app-block support, templates, extension deployment access and duplicate-theme QA remain unverified.
4. **Publication:** Cloud storage and private management are implemented and verified with a temporary test owner, not the actual owner's account. App changes have not been published; verified owner access and approval must precede publication.

The revised plan covers private draft storage and management rather than an inaccurate historical migration. Future customer-review storefront integration requires a genuine source and separate approval. No importer, customer-review publication or Shopify API integration was implemented. See the private-draft validation notes for the tested flow and remaining limitations.