# Running on Replit

This imported project keeps its existing React, TanStack Start, Vite, and Supabase stack.

- Click **Run** to start the **Start application** workflow.
- The workflow runs `npm run dev -- --host 0.0.0.0 --port 5000` under Node.js.
- Vite listens on port 5000 and accepts Replit's preview proxy.
- Dependencies use the existing `bun.lock`; install them with `bun install`.
- Run the existing tests with `npm run test` under Node.js.

## Existing services

The imported `.env` provides the existing Supabase public connection settings. Keep using the existing project; do not create a replacement database or change its schema for setup. Never print or commit secret values.

The app intentionally requires the designated owner to sign in before showing private content. The Replit setup does not bypass authentication or change the owner's PIN.

Server-side owner access uses `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`. Owner PIN activation additionally needs `OWNER_LOGIN_PIN` and `SUPABASE_SERVICE_ROLE_KEY`. AI providers and store integrations require their own server-side credentials; they are not needed merely to start the app. Configure missing credentials in Replit Secrets, never in browser code.

Follow `AGENTS.md` for Lovable-managed resources and existing security boundaries.
