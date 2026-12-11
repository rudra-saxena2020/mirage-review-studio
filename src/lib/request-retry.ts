export type RetryFailure = { ok: false; error: string; retryAfterMs?: number };

/** Only explicit pre-execution rate limits are safe to replay automatically. */
export async function withRateLimitRetry<T extends { ok: boolean }>(
  request: () => Promise<T>,
  stopped: () => boolean,
  waiting: (seconds: number) => void,
  sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)),
): Promise<T | RetryFailure> {
  // Matches the writer's longest key wait so research keeps going through cooldowns.
  let waitBudget = 15 * 60_000;
  const exhausted = (): RetryFailure => ({ ok: false, error: "All available keys are rate-limited. Try again later; your completed drafts and queued work are kept." });
  for (let attempt = 0; attempt <= 3; attempt++) {
    if (stopped()) return { ok: false, error: "Stopped." };
    const result = await request();
    if (result.ok || !("retryAfterMs" in result) || typeof result.retryAfterMs !== "number") return result;
    if (attempt === 3 || waitBudget <= 0) return exhausted();
    const retryAfter = Number.isFinite(result.retryAfterMs) ? result.retryAfterMs : 60_000;
    let remaining = Math.max(1000, retryAfter, 5000 * 2 ** attempt);
    while (remaining > 0 && !stopped()) {
      if (waitBudget <= 0) return exhausted();
      waiting(Math.ceil(Math.min(remaining, waitBudget) / 1000));
      const interval = Math.min(1000, remaining, waitBudget);
      await sleep(interval);
      remaining -= interval;
      waitBudget -= interval;
    }
  }
  return { ok: false, error: "Rudra is temporarily unavailable. Please try again later." };
}

export function retryDelay(headers: Headers, message: string, now = Date.now()): number {
  const value = headers.get("retry-after");
  if (value) {
    const seconds = Number(value);
    if (Number.isFinite(seconds)) return Math.max(1000, Math.ceil(seconds * 1000));
    const date = Date.parse(value);
    if (Number.isFinite(date)) return Math.max(1000, date - now);
  }
  const duration = message.match(/try again in\s+(?:(\d+(?:\.\d+)?)h)?\s*(?:(\d+(?:\.\d+)?)m(?!s))?\s*(?:(\d+(?:\.\d+)?)s)?/i);
  const seconds = duration ? Number(duration[1] || 0) * 3600 + Number(duration[2] || 0) * 60 + Number(duration[3] || 0) : 0;
  return Math.max(1000, seconds ? seconds * 1000 : 60_000);
}