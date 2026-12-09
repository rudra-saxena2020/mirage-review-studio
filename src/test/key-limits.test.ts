import { describe, expect, it } from "vitest";
import { durationSeconds, keyLimitFromResponse } from "@/lib/key-limits";

describe("key limits", () => {
  it("reads a working key's daily requests and per-minute tokens", () => {
    const headers = new Headers({ "x-ratelimit-limit-requests": "1000", "x-ratelimit-remaining-requests": "994", "x-ratelimit-limit-tokens": "8000", "x-ratelimit-remaining-tokens": "7923" });
    expect(keyLimitFromResponse(200, headers, "{}")).toEqual({ state: "ready", requestsLimit: 1000, requestsLeft: 994, tokensPerMinute: 8000, tokensLeft: 7923, readyInSeconds: null });
  });
  it("shows a rate-limited key as resting with its wait", () => {
    expect(keyLimitFromResponse(429, new Headers({ "retry-after": "12" }), "").readyInSeconds).toBe(12);
    expect(keyLimitFromResponse(429, new Headers(), "Please try again in 1m11.775s.").readyInSeconds).toBe(72);
    expect(keyLimitFromResponse(429, new Headers(), "").state).toBe("resting");
  });
  it("marks keys without credit or access as unavailable and exposes only allowance fields", () => {
    const limit = keyLimitFromResponse(402, new Headers(), '{"error":"no credit for model secret-model"}');
    expect(limit.state).toBe("unavailable");
    expect(Object.keys(limit).sort()).toEqual(["readyInSeconds", "requestsLeft", "requestsLimit", "state", "tokensLeft", "tokensPerMinute"]);
    expect(JSON.stringify(limit)).not.toContain("secret-model");
    expect(keyLimitFromResponse(0, new Headers(), "").state).toBe("unavailable");
  });
  it("parses provider durations", () => {
    expect(durationSeconds("8m38.4s")).toBe(519);
    expect(durationSeconds("577ms")).toBe(1);
    expect(durationSeconds(null)).toBeNull();
  });
});
