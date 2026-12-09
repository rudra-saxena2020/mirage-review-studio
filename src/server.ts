import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

type ExecutionContextLike = { waitUntil: (promise: Promise<unknown>) => void };
const BACKGROUND_JOB_PATH = "/api/public/jobs/private-drafts";
const BACKGROUND_REPLY_AFTER_MS = 3000;

function canExtendLifetime(ctx: unknown): ctx is ExecutionContextLike {
  return typeof ctx === "object" && ctx !== null && typeof (ctx as { waitUntil?: unknown }).waitUntil === "function";
}

/**
 * The scheduler stops waiting after five seconds. Register the bounded queue step with the
 * platform lifetime, then reply early so a disconnect cannot cancel the step before it saves.
 * Fast replies (such as a rejected credential) are returned unchanged.
 */
async function runBackgroundJob(handler: ServerEntry, request: Request, env: unknown, ctx: ExecutionContextLike) {
  const detached = new Request(request.url, { method: request.method, headers: request.headers, body: await request.text() });
  const work = Promise.resolve(handler.fetch(detached, env, ctx)).catch((error: unknown) => {
    console.error(error);
    return new Response("Background step failed", { status: 500 });
  });
  ctx.waitUntil(work);
  return Promise.race([
    work,
    new Promise<Response>((resolve) => setTimeout(() => resolve(Response.json({ accepted: true }, { status: 202, headers: { "Cache-Control": "no-store" } })), BACKGROUND_REPLY_AFTER_MS)),
  ]);
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const handler = await getServerEntry();
      if (request.method === "POST" && new URL(request.url).pathname === BACKGROUND_JOB_PATH && canExtendLifetime(ctx)) {
        return await runBackgroundJob(handler, request, env, ctx);
      }
      const response = await handler.fetch(request, env, ctx);
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
