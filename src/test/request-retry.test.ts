import { describe, expect, it } from "vitest";
import { retryDelay, withRateLimitRetry } from "@/lib/request-retry";

describe("rate-limit recovery", () => {
  it("honors Retry-After seconds and Groq duration messages", () => {
    expect(retryDelay(new Headers({ "retry-after": "12" }), "")).toBe(12000);
    expect(retryDelay(new Headers(), "Please try again in 1m2.5s.")).toBe(62500);
  });
  it("waits before retrying a rate-limit rejection", async () => {
    let calls = 0;
    let elapsed = 0;
    const result = await withRateLimitRetry(async () => {
      calls++;
      if (calls === 1) return { ok: false, error: "limit", retryAfterMs: 12000 };
      expect(elapsed).toBe(12000);
      return { ok: true };
    }, () => false, () => {}, async (ms) => { elapsed += ms; });
    expect(result.ok).toBe(true);
    expect(calls).toBe(2);
  });
  it("stops during the wait without issuing another request", async () => {
    let stopped = false;
    let calls = 0;
    await withRateLimitRetry(async () => { calls++; return { ok: false, error: "limit", retryAfterMs: 60000 }; }, () => stopped, () => {}, async () => { stopped = true; });
    expect(calls).toBe(1);
  });
  it("does not replay permanent or ambiguous failures", async () => {
    let calls = 0;
    await withRateLimitRetry(async () => { calls++; return { ok: false, error: "timeout" }; }, () => false, () => {});
    expect(calls).toBe(1);
  });
  it("bounds automatic rate-limit retries", async () => {
    let calls = 0;
    await withRateLimitRetry(async () => { calls++; return { ok: false, error: "limit", retryAfterMs: 1000 }; }, () => false, () => {}, async () => {});
    expect(calls).toBe(4);
  });
  it("caps the total automatic wait at 15 minutes without retrying a key early", async () => {
    let elapsed = 0;
    let calls = 0;
    const result = await withRateLimitRetry(async () => {
      calls++;
      return { ok: false, error: "limit", retryAfterMs: 20 * 60_000 };
    }, () => false, () => {}, async ms => { elapsed += ms; });
    expect(elapsed).toBe(15 * 60_000);
    expect(calls).toBe(1);
    expect(result.ok).toBe(false);
    expect("retryAfterMs" in result).toBe(false);
  });
  it("waits out each cooldown longer than 90 seconds in total before giving up", async () => {
    let elapsed = 0;
    let calls = 0;
    await withRateLimitRetry(async () => {
      calls++;
      return { ok: false, error: "limit", retryAfterMs: 60000 };
    }, () => false, () => {}, async ms => { elapsed += ms; });
    expect(elapsed).toBe(180000);
    expect(calls).toBe(4);
  });
});