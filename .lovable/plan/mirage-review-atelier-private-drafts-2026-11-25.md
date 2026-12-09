# Mirage Review Atelier — Private Drafts

## Confirmed scope

Keep generated reviews **private in this app**. Add saved drafts and private management without sending generated content to Shopify or presenting it as actual customer feedback.

This replaces the earlier historical-review migration and storefront-publication scope. There is no original customer-review dataset to migrate. The live Shopify theme, checkout, products, existing reviews and integrations remain unchanged.

## Design reference

The exact supplied screenshot has been inspected: off-white surfaces, thin square borders, black stars, uppercase titles and names, muted grey body text and generous spacing.

For the draft list, retain the specification's **one full-width entry per row** on desktop and mobile rather than copying the screenshot's three-column carousel. Show a clear **AI-generated draft** label. Generated names are draft text, not verified customer identities. Preserve existing source, research and writing controls.

## What to build

### 1. Private access and storage

- Enable Lovable Cloud after plan approval for saved drafts and sign-in.
- Restrict draft management to the verified owner; do not grant access merely because someone creates an account.
- Store generated provenance, product name, optional exact Shopify product identifier, heading, draft name, body, rating, creation time and the associated writing settings.
- Keep research priorities, brief, tags, exclusions and writing settings snapshotted for each queued job so later edits cannot change saved work.
- No public draft reads, published status, customer-verification claims or customer-rating aggregates.

**Check:** the owner can sign in and read saved drafts; signed-out visitors and unrelated accounts cannot read or change them.

### 2. Save generation results and progress

- Persist accepted generated drafts and queue progress, preventing duplicate saves on retries.
- Preserve sequential research/writing, bounded cancellable rate-limit waits and unfinished-job status.
- Offer explicit saving of the drafts already visible in the current session; do not claim earlier unsaved sessions have been recovered.
- Keep existing review counts, rating mix, exclusions and duplicate checks intact.

**Check:** generate a small real batch, reload and read it back through the signed-in app; an interrupted job retains its written drafts and remaining work.

### 3. Private draft library

- Add a saved-drafts view with product and rating filters, search, draft details and clear empty/error states.
- Allow editing and deleting individual drafts without inventing purchase or verification evidence.
- Keep Excel download for selected private drafts, explicitly identifying generated provenance in the export.
- Do not add publishing controls, public examples, Shopify review writes or a public customer-review page.

**Check:** save, find, edit and export real drafts; changes remain after reload and exports retain the private AI-generated designation.

### 4. Validate and review

- Test authorization, owner isolation, save idempotency and the no-publication boundary, alongside the existing generation/retry tests.
- Verify the signed-in end-to-end flow and draft layouts at desktop and mobile widths, including long text and missing headings.
- Provide the working private app for review. Publish app changes only after approval; no Shopify theme deployment is included.

## Shopify work stays separate

- Shopify credentials and the original shop domain may later support an explicitly approved read-only product lookup. They do not authorize generated-review publication.
- The deferred theme export is unnecessary for private storage, but remains required for any future theme audit or duplicate-theme integration.
- Storefront review blocks, signed review APIs, genuine-customer ratings and historical import remain out of this phase. They require genuine customer feedback and separate approval.
- Keep the screenshot and completed read-only baseline as references for that possible future phase; make no new storefront-performance claims.

## Technical approach

- Retain TanStack Start for the private application and Cloud-backed authenticated server functions for private reads/writes.
- Use Worker-compatible server code, authenticated user-scoped database access and explicit owner authorization; no public draft endpoints or ordinary privileged reads.
- Separate draft provenance and queue persistence from any future genuine-review schema and storefront rendering.
- Use stable draft/job identifiers and durable progress instead of browser-only storage or page-load seeding.
- Preserve the current generated-draft flow while adding persistence; do not rewrite the generator or introduce provider concurrency.

## Approval and remaining inputs

This plan is ready for review. Private draft work needs plan approval and Lovable Cloud activation, not Shopify access or a theme export. Confirm the owner identity securely during access setup. The original shop-domain question remains open only for later Shopify work.