# Private draft implementation and validation

## Implemented

- Lovable Cloud is enabled with protected roles, private drafts and private queue jobs. No public draft policy, publishing control, customer-verification status or testimonial endpoint exists.
- All writing requests require authenticated owner access. Private library reads, edits, deletes, saves and checkpoints use the same owner authorization and user-scoped RLS.
- Queue settings are immutable after saving. Atomic checkpoints write accepted drafts and remaining work together; identical draft IDs are not inserted twice. Interrupted running jobs reopen as stopped, preserving pending work.
- Real generation automatically saves accepted drafts. The explicit Save current drafts action supports visible session work without claiming recovery of earlier lost sessions.
- The private library includes search, product/rating filters, 50-row pagination, details, edits, delete confirmation and selected Excel export. Both export paths carry AI-generated/private provenance.
- Entries match the reference's square-border, black-star, uppercase-title/name and grey-body styling, with one full-width entry per row and private-draft labeling.
- Owner sign-in offers email/password, Google and Lovable; account creation never assigns an owner role. Password recovery uses a public sign-in return URL.

## Verified

Checks ran against the connected Cloud database using a temporary test account, **not the actual owner**.

- Signed-out app visitors saw sign-in, not the workspace. A signed-in test account without an owner role could not open the workspace or private library loader.
- After temporary owner authorization, a two-draft real generation batch completed. Its saved queue survived reload with two-per-product settings.
- The library read the two saved drafts; editing a title persisted after reload. Search found that title, deletion removed it and the remaining draft read back.
- Selected Excel export downloaded two rows. The workbook was inspected for AI-generated provenance and private/non-testimonial designation.
- A 20-per-product job was stopped and remained resumable after reload.
- Desktop 1421×938 and mobile 390×844 rendered without horizontal overflow. Draft text and the saved queue were inspected in screenshots; no page runtime errors were observed during the central workflow.
- **24 tests passed**, including live anonymous-read denial, prevention of role self-assignment, prevention of another-owner writes, immutable queue snapshots, idempotent atomic saves, half-star retention and rejection of customer-review provenance.
- Cloud linter reported no issues after making the role lookup security-invoker. The latest app build reported OK.
- Temporary generated drafts, queue entries and temporary owner role were removed after verification.

## Remaining limits

- The actual owner has not supplied the sign-in email or signed in. No permanent owner role has been assigned. Owner verification and actual-owner end-to-end access remain pending.
- Google/Lovable and email sign-in methods were enabled; live provider round-trips, confirmation-email delivery and emailed password-recovery completion were not exercised. The recovery page itself rendered on mobile.
- No earlier unsaved draft sessions were recovered. Generation runs while the browser is open; pending work can be manually resumed, not silently processed in the background.
- No Shopify API credentials were verified, no theme files were modified, no customer-review source was imported and no Shopify reviews were published.
- The private app changes have not been published. Owner access and separate production approval are required first.

## Re-running tests

- Unit/regression checks: `bunx vitest run src/test/drafts.test.ts src/test/reviews.test.ts src/test/request-retry.test.ts src/test/direct-brief.test.ts src/test/app-routing.test.tsx`.
- Live database checks: obtain a fresh temporary test-user session, temporarily grant its owner role, then run `PRIVATE_DRAFT_SECURITY_TEST=1 bunx vitest run src/test/draft-security.test.ts`. This file refuses an end-user account. Remove temporary test data and role afterwards. It is skipped in normal test runs.