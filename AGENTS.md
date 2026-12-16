<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

- Direct instructions produce a validated, editable plan before generation; queue entries snapshot its research priorities alongside writing settings so later edits do not change queued work.
- Share count validation between direct plans and new queue jobs; read historical snapshots with a separate compatibility schema and never silently rewrite them when limits change.
- Keep research sequential; writing uses settled waves of every ready distinct key slot up to a fixed cap (the owner asked for all keys at once), prioritizing confirmed independent Groq organizations and allowing only one lane per other provider. Merge all responses against one duplicate pool and checkpoint only after every wave request settles; replay only explicit rate-limit rejections with cancellable bounded waits.
- On explicit writing rate limits, cool the rejected slot and requeue its work first for another ready slot after wave settlement; after each successful request rest that slot until its reported per-minute token budget can admit another (prompt plus output allowance). Size the output allowance to the batch and request low reasoning effort from Groq so reasoning cannot exhaust the budget or the answer. Wait cancellably until the earliest key reset, at most 15 minutes per wait, when no slot is ready (the owner wants runs to continue past cooldowns), and halt only after ten consecutive rate-limited waves that wrote nothing, preserving pending work on Stop or failure.
- Rotate automatic AI key selection with per-provider, worker-local position cursors; retain the writing runner's explicit slot rotation, and never store credentials in rotation state. Worker restarts may reset automatic cursors, so this is not a global quota coordinator.
- Automatic planning and research try Groq slots first, exhaust sequential key fallbacks before waiting, use the earliest rejected-key reset, and cap cumulative retry waits at 15 minutes; final exhaustion must not claim a retry is still running.
- Keep current-run output separate from freshly loaded saved duplicate-check history, and validate normalized candidates before consuming pending ratings; old drafts must not reappear in new exports.
- Persist completed product research in an owner-scoped cache keyed by normalized brand/product identity; reuse notes across reloads and priority edits without changing immutable queue snapshots.
- Keep historical customer-review imports and publication separate from AI-generated review drafts so generated content cannot enter the customer-testimonial publishing pipeline.
- Use the shared draft CSV serializer for both download screens; leave purchase evidence and consent empty because generated drafts cannot establish customer facts.
- Prepare CSVs before showing a fresh download action through the shared CSV dialog; deliver each file on its own user click, support mobile file sharing and delay blob URL cleanup so async catalog reads cannot consume browser download activation.
- Bound CSV catalog preparation to 15 seconds with cancellation and automatic, clearly disclosed unmatched-ID fallback; ignore late responses so stalled catalog reads cannot lock either download screen. Shopify catalog reads use a 10-second total budget with a 3-second admin attempt before public fallback; never forward admin tokens across origins.
- Use the shared filename sanitizer for product CSVs on both download screens; preserve readable product names while removing filesystem-invalid characters.
- Fetch export product identifiers through the owner-protected Shopify-only catalog module; keep review-service integrations out of private draft downloads.
- CSV handles/IDs come only from the owner-only saved store list (`shop_products`), since the storefront bot-challenges server reads; unmatched products export a blank handle, never a guessed one.
- Key-limit probes return allowance numbers only, never key, service or model names.
- Build Shopify review presentation as a separately scoped Liquid/vanilla-JavaScript Theme App Extension while retaining TanStack Start for private management so the storefront does not inherit a React bundle or edits to core theme functionality.
- Host future Shopify App Proxy handlers in the existing app's `/api/public/` routes with independent signature verification; avoid a separate Node/VPS backend because the app already has a server runtime.
- Keep private drafts and queue snapshots in dedicated Cloud tables with owner-role RLS and authenticated server functions; atomic checkpoints prevent saved drafts and remaining work from diverging.
- Render the public index through an owner-session gate and protect every writing endpoint independently; protected draft-library loaders live under the authenticated layout so SSR never requests private data anonymously.
- Use a PIN-only form through the client-safe owner-login helper with the fixed designated email and Cloud Auth email/password sessions; revalidate the owner identity after sign-in and allow only an authenticated, freshly verified designated owner to activate its secret-backed PIN and bootstrap its own role, so a shared PIN never bypasses identity verification or RLS.
- CSV store-list lookups use grouped parallel reads and sub-select owner policies; per-row checks blanked every row.
- Queue order and run selection are owner-scoped metadata outside immutable snapshots; save changes atomically while runners are stopped, and use the same order and selection for foreground and background claims so unselected work never starts accidentally.
- Draft library queries refresh independently of background controls, and session headings use the latest save date in Asia/Kolkata while retaining the start date; continuing an older queue must not hide newly saved drafts behind an old date.

- Background execution is retired: keep the managed schedule removed and runtime disabled; retain historical storage and use manual foreground claims for saved queues.
- VPS Gemma: server-only, via queued jobs and status reads (gateway drops ~1-minute requests); one lane, never resubmitted, no probes or schedules.
- Fill writing requests up to the per-minute token budget: daily quotas are the ceiling.
