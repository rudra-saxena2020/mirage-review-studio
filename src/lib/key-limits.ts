export type KeyLimit = {
  state: "ready" | "resting" | "unavailable";
  requestsLimit: number | null;
  requestsLeft: number | null;
  tokensPerMinute: number | null;
  tokensLeft: number | null;
  /** Seconds until a resting key accepts requests again. */
  readyInSeconds: number | null;
};

/** Parses provider durations such as "8m38.4s", "577ms" or "1h2m". */
export function durationSeconds(value: string | null): number | null {
  if (!value) return null;
  const plain = Number(value);
  if (Number.isFinite(plain)) return Math.max(0, Math.ceil(plain));
  let ms = 0, matched = false;
  for (const part of value.matchAll(/(\d+(?:\.\d+)?)(ms|h|m|s)/g)) {
    matched = true;
    ms += Number(part[1]) * ({ h: 3_600_000, m: 60_000, s: 1000, ms: 1 }[part[2] as "h" | "m" | "s" | "ms"]);
  }
  return matched ? Math.ceil(ms / 1000) : null;
}

const count = (value: string | null) => {
  if (value === null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

/** Turns one probe response into the allowance shown to the owner; carries no key, service or model name. */
export function keyLimitFromResponse(status: number, headers: Headers, body: string): KeyLimit {
  const limit: KeyLimit = {
    state: status >= 200 && status < 300 ? "ready" : status === 429 ? "resting" : "unavailable",
    requestsLimit: count(headers.get("x-ratelimit-limit-requests")),
    requestsLeft: count(headers.get("x-ratelimit-remaining-requests")),
    tokensPerMinute: count(headers.get("x-ratelimit-limit-tokens")),
    tokensLeft: count(headers.get("x-ratelimit-remaining-tokens")),
    readyInSeconds: null,
  };
  if (limit.state === "resting") {
    const wait = body.match(/try again in\s+([\dhms.]+)/i)?.[1] ?? null;
    limit.readyInSeconds = durationSeconds(headers.get("retry-after")) ?? durationSeconds(wait) ?? 60;
  }
  return limit;
}
