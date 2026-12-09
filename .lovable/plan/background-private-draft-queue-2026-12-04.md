# Background private draft queue

## What changes
- Start the saved queue once, then keep processing when the page is closed, the phone is locked, or you open another session.
- Show saved progress and **Rudra is processing**, with **Pause** and **Resume** controls. Returning to the app reads the real saved status instead of treating every running job as stopped.
- Completed drafts remain in their existing sessions, ready for the existing whole-session and per-product CSV downloads.
- Keep generated content private; no Shopify theme edits, customer-review publishing, or changes to the CSV consent and purchase fields.

## Queue safety included
Background processing needs exclusive ownership of each active job. Add an expiring claim with a revision check so a second tab or scheduled run cannot process the same remaining work or overwrite newer progress. Recover interrupted claims without automatically replaying an AI request whose outcome is unknown.

New jobs also save the selected product descriptions alongside the brief. Existing snapshots remain unchanged and readable; when an old job needs missing source details, show that clearly rather than silently substituting a different product context. Reuse existing saved research under its current identity rules; no research-cache redesign.

## Technical implementation
1. Extract reusable server-only research and writing helpers from the existing protected AI functions; preserve current providers, models, key rotation, output budgets and up-to-four-key writing waves.
2. Add owner-protected background controls and durable run state: enabled/paused status, lease token and expiry, progress revision, cooldowns, failure reason and per-wave attempt records. Update checkpointing and deletion to reject stale claims and prevent foreground/background overlap.
3. Add an authenticated managed scheduled callback under `/api/public/`. Process a bounded step per invocation: sequential research or one settled writing wave, then atomically save accepted drafts and remaining ratings. Persist key pacing across invocations; never store credentials in run state.
4. Use database single-flight locking across the owner's queue. Rate limits defer work to a later scheduled run; credits, policy denials, refusals and uncertain request outcomes pause with a visible reason. Every entry point checks pause state before making a provider call.
5. Poll saved progress only while the owner has the app open. Polling displays progress; it does not start or sustain generation. Keep session downloads independent of the worker.
6. Verify the deployment's callback lifetime before enabling the schedule. Do not rely on detached promises or browser timers. Create the managed schedule only after the callback is deployed and verified; no automatic publication.

## Validation
- Tests for simultaneous claims, stale checkpoints, identical checkpoint retries, interrupted-claim recovery, pause/resume, private-access denial and bounded work.
- Tests for saved product context, unchanged historical snapshots, deduplication, key cooldowns and permanent-failure circuit breakers.
- Signed-in end-to-end check: start a small real job, close the page, confirm background progress, reopen and download its saved session CSV.
- Check desktop/mobile status and controls, plus the latest build diagnostics.

## Rollout
The live site will need publication before its background callback can run. Activate background scheduling only after publication and a successful deployed check; until then, do not label preview-only processing as verified background execution.