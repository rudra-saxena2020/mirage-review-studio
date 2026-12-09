# Private queue execution

- Agent-facing tools live in `src/lib/mcp/`: one `defineTool` per file, registered by `defineMcp` in `src/lib/mcp/index.ts`. Every tool authorizes with `requireOwnerClient` and reads or writes through the caller-scoped client, so the caller's own identity and row-level security decide access; generated `src/routes/mcp.ts` and the `.well-known` metadata route stay untouched.

- Share provider definitions and draft prompts between foreground and background processing; reusable provider/research implementations live in server-only helpers so credential access never enters browser code.
- Every queue runner acquires an owner-wide exclusive claim, uses saved progress returned by that claim, and checkpoints with its token and revision; this prevents concurrent tabs or callbacks overwriting newer work.
- Background callbacks process only one research item or one settled writing wave, persist key cooldowns, and atomically commit accepted drafts and remaining ratings; bounded invocations do not depend on open pages.
- Interrupted dispatched attempts pause with an unknown-outcome warning and require a fresh explicit owner Resume before new provider requests; unknown outcomes must never be retried automatically.
- The scheduler disconnects after five seconds, which cancels unprotected work; the server entry registers each bounded queue step with the platform lifetime and replies early, so steps must stay short enough to save within that extended lifetime.
- An expired page-open claim may hand its saved progress to background; an unexpired one must block the handoff.
- New snapshots preserve selected product descriptions; historical snapshots remain unchanged, and missing old source context is disclosed instead of substituted from another source.- A definite key rejection (401/402/403/404) retires only that key for the run; pause only when no key remains, then clear the retired flags so an explicit Resume re-probes them. One unfunded service must not stop funded keys.

- Each background step appends one best-effort row to the owner-only activity log holding counts, timings and plain reasons only (never keys, service names or draft text); a failed log write must not fail or repeat the step.

- Keys added in the app live encrypted in a server-only table (no policies or client grants) and are appended after backend-secret keys in creation order; callers await the 30-second worker-local refresh before reading key positions, and a removal clears saved background slot state because positions shift.

- Lovable AI Gateway calls go through `@lovable.dev/ai-gateway` in `*.server.ts` behind owner-only server functions, streamed and read to the end; the key explainer only sees owner-typed text passed through the shared redactor, never saved keys, so credentials cannot reach a model.
