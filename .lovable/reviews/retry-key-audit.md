# Retry key switching audit

Rule: when a writing request is explicitly rate-limited, use another available key instead of waiting on the rejected key; preserve finished drafts and remaining work.

## Checked paths

- Compose / Run queue / resume (`src/routes/index.tsx`, `src/lib/writing-wave.ts`): formerly retried the same explicit slot through `paced`. Now puts rejected work first, cools the rejected slot, drains its siblings, checkpoints once and selects another ready slot. Waits only when no ready slot remains, with Stop and a 90-second wait bound. Each pending rating permits three automatic retries. Other errors are not blindly replayed.
- Automatic research before writing / Research now / per-product Retry (`src/routes/index.tsx`, `src/lib/ai.functions.ts`): all use `researchAll` / `researchProduct`. Cached notes return without inference; fresh research's `anyChat` already tries the next key after a 429 before returning a wait response. Read and covered by a mocked handler test.
- Tell Rudra / Prepare my brief (`planDirectBrief`, `anyChat`): already tries successive rotating slots before a wait. Read and covered by a mocked 429 test.
- Source / Fetch (`extractProducts`): Shopify reads do not use AI keys; AI extraction fallback already tries the next rotating slot after a rejection. Read and covered by a mocked 429 test.
- `callModel` / `chat`: returns explicit retry delay only for HTTP 429; key switching remains in the runner so concurrent slots cannot collide. Read.
- Shared retry helper (`src/lib/request-retry.ts`): retained for automatic planning/research only, after those server functions exhaust key fallbacks; permanent or ambiguous failures are not automatically retried by the helper. Read and existing tests run.
- Draft checkpoint / workspace restoration / session saves (`src/lib/drafts.functions.ts`): no model calls or key selection. Pending work and completed siblings are saved at wave boundaries. Read; no change to these functions.
- Database checkpoint and snapshot guard (`drizzle/migrations/0000_private_draft_storage.sql`): no model retries; saves supplied progress atomically and keeps job snapshot unchanged. Read; no schema or permission change. Existing cross-tab claim limitation is outside this fix.
- Saved drafts / CSV / Excel: no inference retry path. Existing saved records and export behavior are unchanged.

## Verification

- Focused tests cover skipped cooling slots, switching a rejected pending item to a different ready key, three-retry bounds, Stop, exhausted slots, bounded cooling waits and settled sibling requests.
- Owner-session browser simulation injected a 17-second rate rejection without provider calls, observed the same product's pending work sent through another key before cooldown expired, then used Stop and verified resumable queue controls returned. The simulation inserted no example drafts.

Cooldowns are run-local; this does not add cross-tab coordination or a global quota controller. Previously completed jobs, saved drafts, settings and permissions are not rewritten.