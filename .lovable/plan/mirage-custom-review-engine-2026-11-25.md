# Mirage Custom Review Engine

## Goal

Import the existing 10,000+ customer reviews without altering their content, then display them in a lightweight editorial review experience on Shopify product pages and `/pages/reviews`, with private review management.

Keep the live theme, checkout, products and Review Atelier unchanged during development. Never publish generated drafts as historical customer reviews.

## Audit outcome

- The live store publicly identifies its theme as **Concept 5.2.0**, not Dawn.
- Judge.me, a separate custom “From Our Customers” section, Shopflo and Bitespeed are present.
- Product information, recommendations, reviews and other content render as separate theme sections. App-block placement and actual template source still need inspection.
- This Lovable project currently writes review drafts; it has no historical review storage or management system.

The [initial environment audit](./reviews/mirage-environment-audit.md) records the verified findings, limitations and candidate integration points.

## Required inputs before implementation

1. Connect the existing Shopify store; confirm read permissions and whether theme/app deployment access is available separately.
2. Upload the current theme export and the original CSV/Excel review file.
3. Upload the exact design reference screenshot.
4. Confirm access to a duplicate theme and a custom Shopify app capable of configuring an App Proxy and Theme App Extension. Keep private app credentials in Secrets, never chat or source code.

Migration and integration wait for these inputs; source columns, templates, verification and product mappings will not be assumed.

## Implementation sequence

Follow the specification's deployment order, validating each stage before advancing.

### 1–2. Complete the theme and source-file audits

- Inspect Liquid sections, snippets, JSON product templates, existing review integration, app-block support, fonts and deployment workflow in the theme export.
- Inspect workbook sheets/CSV headers and representative real records. Document row counts, IDs, rating precision, dates, images, verification evidence and missing fields.
- Build an exact product/variant lookup from Shopify IDs, handles and SKUs. Report ambiguous or unmatched entries; do not guess from names.
- Capture the existing storefront's desktop/mobile performance baseline before any integration.

**Checkpoint:** approve the source-column mapping and duplicate-theme integration points.

### 3–6. Build storage, importer and migration

- Enable Lovable Cloud for review storage, private source-file storage and admin sign-in. Review writes require an explicitly authorized administrator, not merely any signed-in account.
- Create reviews, review images and maintained product/store aggregates, plus product mapping, import-job and per-record audit records. Store any necessary reviewer email separately from public review fields with restricted access.
- Preserve the original file and each original source record. Keep provided body text, title, name, date, rating, source, verification evidence and image URLs unchanged; normalize identifiers for lookup separately.
- Provide CSV/Excel column inspection, editable mapping, validation and an import preview. Resolve products by **exact ID → exact handle → exact SKU/variant → manual mapping**.
- Use transactions within resumable **500–1,000-record batches**. Stable source IDs and explicit idempotency keys prevent duplicates on retries. Flag potential duplicates for review; do not discard distinct legitimate reviews solely because their wording is similar.
- Record invalid, unmatched, duplicate, failed and successful rows; support manual mapping and safe retry. Unknown publication or verification state is not promoted to published/verified automatically.
- Test a small real batch first, reconcile every count and rating, then perform full migration. Update aggregates during import and publication changes, not on every storefront request.

**Checkpoint:** every source row is accounted for, all valid mapped reviews are reconciled, and exceptions have a downloadable report. Do not claim full migration until that reconciliation passes.

### 7. Implement secure review APIs

- Provide Shopify proxy URLs `/apps/reviews/summary`, `/list`, `/all` and `/images` backed by verified server handlers.
- Return only published, mapped reviews and safe public fields. Never expose email addresses, import records or unpublished review content.
- Validate Shopify App Proxy signatures using the documented proxy algorithm, allowed shop and timestamp checks before processing. Validate IDs, cursors, sort modes, rating filters and bounded search/limit inputs.
- Use stable cursor pagination and parameterized queries, with separate cursors for each filter/sort combination.
- Cache summaries and common pages; refresh/invalidate caches after relevant updates. Add shared-storage rate limiting with documented limits rather than unreliable per-instance memory counters.

**Checkpoint:** signature, privacy, unauthorized-write, pagination and product-isolation tests pass.

### 8–12. Build and integrate the Shopify presentation

- Build a Theme App Extension with a rating badge block, product review block and reusable store-wide block. Confirm editor placement and visibility on the actual duplicate theme.
- Use scoped Liquid, vanilla JavaScript and custom CSS; no React, Vue, jQuery or new storefront framework.
- Match the screenshot: warm off-white, thin square borders, no shadows, black rating stars reflecting the original rating, supplied uppercase titles/names and grey review text. Do not invent missing titles or customer identities.
- One full-width review per row on desktop and mobile, with natural wrapping and no clipping. Preserve the theme's fonts where the approved reference calls for them.
- Load the review list only when needed: **10 initial records maximum**, then **10–20 per request**. The rating badge fetches aggregates only and scrolls to the section.
- Support product-specific summary/distribution, newest/oldest/highest/lowest sorting, star filters and Load More. Add store-wide counts, practical text search and image gallery at `/pages/reviews` using the same renderer.
- Lazy-load optimized thumbnails; load original images only when opened. Handle broken/missing images and API/empty states without disrupting the product page.
- Leave Judge.me and current custom reviews intact until an explicit coexistence/removal decision is approved; do not touch cart, checkout or product functionality.

**Checkpoint:** real imported reviews render correctly on a duplicate Shopify theme, and each product displays only its own reviews.

### 13. Add private review management

- Extend this app with protected review management, separate from generated drafts: totals, product counts, averages, search, product/rating/date filters, details and images.
- Add publish/hide actions, imports, history, error reports, exports, duplicate review and unresolved-product mapping.
- Audit all management actions; preserve historical review content and reliably sourced verification status.

**Checkpoint:** an authorized admin can import, resolve, publish/hide and read back the resulting changes; unauthorized users cannot do so.

### 14–17. Measure, validate and deploy

- Test actual desktop/mobile storefronts with real imported records, including long text, missing fields, special characters, images, empty/error states and repeated Load More requests.
- Measure compressed widget JavaScript against the **approximately 10 KB target**, initial review JSON against **approximately 30 KB**, and summary API **p95 under 300 ms** under representative load. These are measured targets, not promises.
- Compare Core Web Vitals with the baseline, exercise pagination across the full dataset and check layout shifts, query performance and cache updates.
- Complete duplicate-theme QA and reconcile source/destination counts, product mappings, names, titles, dates, images and rating aggregates.
- Provide architecture, schema/API documentation, file-change inventory, import/exception reports, security/test/performance results, backup requirements, deployment steps and rollback procedure.
- Publish to production **only after approval**. Rollback removes/disables the new blocks or restores the previous theme and leaves original files and Shopify product data intact.

## Technical approach

- Retain TanStack Start/React for private management. Use Worker-compatible server functions internally and `/api/public/*` handlers for signed Shopify proxy requests; no Node-only server or Supabase Edge Functions.
- Lovable Cloud provides PostgreSQL-backed persistence, access controls, private import files and sign-in. Enable it before implementing storage or authentication.
- Keep the Shopify extension separate with scoped assets and deploy configuration. Verify extension/proxy permissions and tooling; native storefront connectivity does not establish those capabilities.
- Public reads use narrow published-review projections and row-level policies. Private actions verify the administrator server-side. Source IDs are strings so large Shopify IDs are never rounded.
- Preserve fractional source ratings if the file contains them; confirm the distribution-bucket convention during the source audit instead of rounding historical ratings.
- Use transactional aggregates, import checkpoints and a durable ledger. Choose edge-compatible batch execution after measuring file size and runtime limits; no long-running in-memory jobs.
- Add data/security tests to the existing suite per module. Verify real migration, signed Shopify requests and authenticated end-to-end flows, not just mock screens.

## Current status

Initial public audit and plan are complete. No customer reviews have been imported, no engine code has been generated, no Shopify theme has been changed and no performance or migration-completion claim is being made.