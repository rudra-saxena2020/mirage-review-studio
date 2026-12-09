# Background queue activation

The owner approved **Publish and turn on** on 7 December 2026. The app was published at `https://review.mirage-atlier.tech`; no Shopify theme or customer-review publishing was changed.

## Verified
- Managed schedule `private-draft-queue` targets `/api/public/jobs/private-drafts` every minute with body `{"kind":"private-drafts"}`.
- The unsigned published callback returns 401. The schedule activates only while enabled work remains and deactivates on pause/drain.
- Interrupted foreground jobs restore as stopped; an expired foreground claim can hand off to background, while an active claim is rejected.
- Scheduled writing uses one review per distinct key so the short callback can save before the scheduler disconnects.
- Owner browser verification confirmed a draft saved with the page closed and the reopened UI displayed saved progress without page errors.
- 35 focused tests passed; the transactional Cloud queue checks passed and rolled back all fixtures.

## Current blocker
After one verified background draft, a provider returned a credit error. The circuit breaker paused the queue with **Writing paused: service credits need attention** and deactivated its schedule. Restore the provider's credits, then use **Resume**. Saved drafts and remaining ratings are preserved; do not automatically replay interrupted or unknown provider outcomes.
