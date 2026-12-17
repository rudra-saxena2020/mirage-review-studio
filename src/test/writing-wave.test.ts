import { describe, expect, it } from "vitest";
import { coolWritingSlot, retireUnavailableWriter, MAX_PARALLEL_WRITING, MAX_WRITING_BATCH, writingBatchSize, MAX_STALLED_WRITING_WAVES, nextStalledWaves, nextWritingFailures, paceWritingSlot, writingMaxTokens, writingPaceMs, runWritingWave, takeWritingWave, waitForWritingSlot, type WritingSlot } from "@/lib/writing-wave";

const slots = Array.from({ length: 6 }, (_, id) => ({ id, dead: false }));
const ratings = (count: number) => Array.from({ length: count }, (_, id) => ({ product: `Product ${id % 2}`, rating: 5 }));

describe("parallel writing waves", () => {
  it("skips Bytez's explicit 500 and gives its remaining ratings to Groq exactly once", () => {
    const keys = [{ p: "bytez", dead: false }, { p: "groq", dead: false }];
    const pending = ratings(4);
    const first = takeWritingWave(pending, keys, 0);
    const failed = first.requests.find(request => request.slot.p === "bytez");
    if (!failed) throw new Error("Expected Bytez request");
    expect(retireUnavailableWriter(failed.slot, { status: 500 })).toBe(true);
    const next = takeWritingWave([...failed.batch, ...first.remaining], keys, first.nextTurn);
    expect(next.requests.map(request => request.slot.p)).toEqual(["groq"]);
    expect(next.requests.flatMap(request => request.batch)).toEqual(failed.batch);
    expect(keys[1]?.dead).toBe(false);
    expect(takeWritingWave(pending, [failed.slot], 0).requests).toEqual([]);
  });
  it("never retries unknown outcomes or treats credential and request limits as server outages", () => {
    for (const result of [{ unknown: true }, { status: 502, unknown: true }, { status: 400 }, { status: 401 }, { status: 429 }]) {
      const slot = { dead: false };
      expect(retireUnavailableWriter(slot, result)).toBe(false);
      expect(slot.dead).toBe(false);
    }
    for (const status of [500, 502, 503, 504]) expect(retireUnavailableWriter({ dead: false }, { status })).toBe(true);
  });
  it("switches a rate-limited batch to another key without waiting or losing work", async () => {
    const keys = [{ id: 0, p: "groq", dead: false, availableAt: 0 }, { id: 1, p: "groq", dead: false, availableAt: 0 }];
    const pending = ratings(1);
    const first = takeWritingWave(pending, keys, 0, 1000);
    const responses = await runWritingWave(first.requests, async () => ({ ok: false, retryAfterMs: 17000 }));
    expect(responses[0]?.status).toBe("fulfilled");
    const limited = first.requests[0];
    if (!limited) throw new Error("Expected a request");
    coolWritingSlot(limited.slot, 17000, 1000);
    const next = takeWritingWave([...first.remaining, ...limited.batch], keys, first.nextTurn, 1000);
    expect(next.requests.map(request => request.slot.id)).toEqual([1]);
    expect(next.requests[0]?.batch[0]).toBe(pending[0]);
    expect(takeWritingWave(pending, [limited.slot], 0, 17999).requests).toEqual([]);
    expect(takeWritingWave(pending, [limited.slot], 0, 18000).requests).toHaveLength(1);
  });
  it("keeps going through request limits and stops only after ten waves with nothing written", () => {
    let stalled = 0;
    for (let wave = 0; wave < MAX_STALLED_WRITING_WAVES - 1; wave++) stalled = nextStalledWaves(stalled, false, true);
    expect(stalled).toBeLessThan(MAX_STALLED_WRITING_WAVES);
    expect(nextStalledWaves(stalled, true, true)).toBe(0);
    expect(nextStalledWaves(stalled, false, false)).toBe(stalled);
    expect(nextStalledWaves(stalled, false, true)).toBe(MAX_STALLED_WRITING_WAVES);
  });
  it("continues a large run after earlier empty batches whenever new drafts are written", () => {
    expect(nextWritingFailures(79, 1, true)).toBe(0);
    expect(nextWritingFailures(0, 1, true)).toBe(0);
  });
  it("stops after 80 consecutive empty or rejected batches with no new drafts", () => {
    expect(nextWritingFailures(79, 1, false)).toBe(80);
    expect(nextWritingFailures(40, 20, false)).toBe(60);
  });
  it("reserves less output allowance for smaller batches", () => {
    expect(writingMaxTokens(1)).toBe(580);
    expect(writingMaxTokens(8)).toBe(2540);
    expect(writingMaxTokens(20)).toBe(5900);
    expect(writingMaxTokens(50)).toBe(5900);
    expect(writingMaxTokens(Number.NaN)).toBe(2540);
  });
  it("fills each request up to 20 drafts and shrinks batches for long briefs", () => {
    expect(MAX_WRITING_BATCH).toBe(20);
    expect(writingBatchSize(4800)).toBe(20);
    expect(writingBatchSize(12000)).toBe(11);
    expect(writingBatchSize(60000)).toBe(1);
    // Prompt plus output allowance must fit the 8,000 tokens-a-minute budget, or the request is rejected.
    for (const chars of [0, 4800, 9000, 15000]) expect(Math.ceil(chars / 3) + writingMaxTokens(writingBatchSize(chars))).toBeLessThanOrEqual(8000);
    const wave = takeWritingWave(Array.from({ length: 100 }, () => ({ product: "Bag", rating: 5 })), [{ dead: false, p: "groq" }], 0, 0, writingBatchSize(4800));
    expect(wave.requests[0]?.batch).toHaveLength(20);
  });
  it("rests a key until its per-minute budget can admit another request", () => {
    // 8,000 tokens a minute; the next request needs 3,600 free (prompt plus output allowance).
    expect(writingPaceMs({ limit: 8000, remaining: 6500, completion: 1500, need: 3600 })).toBe(0);
    expect(writingPaceMs({ limit: 8000, remaining: 3500, completion: 1500, need: 3600 })).toBe(12000);
    expect(writingPaceMs({ limit: 8000, remaining: 0, completion: 0, need: 20000 })).toBe(60000);
    expect(writingPaceMs({ limit: Number.NaN, remaining: Number.NaN, completion: 1500, need: 3600 })).toBe(0);
    const key: WritingSlot = { dead: false, p: "groq", availableAt: 0 };
    paceWritingSlot(key, 12000, 1000);
    expect(takeWritingWave(ratings(1), [key], 0, 12999).requests).toEqual([]);
    expect(takeWritingWave(ratings(1), [key], 0, 13000).requests).toHaveLength(1);
    paceWritingSlot(key, 0, 1000);
    paceWritingSlot(key, 500, 1000);
    expect(key.availableAt).toBe(13000);
  });
  it("waits only when all keys are cooling down and honors Stop", async () => {
    let now = 1000;
    let sleeps = 0;
    const keys: WritingSlot[] = [{ dead: false, availableAt: 18000 }, { dead: false, availableAt: 1000 }];
    expect(await waitForWritingSlot(keys, () => false, () => {}, async ms => { sleeps++; now += ms; }, () => now)).toBe(true);
    expect(sleeps).toBe(0);
    keys[1] = { dead: false, availableAt: 3000 };
    expect(await waitForWritingSlot(keys, () => false, () => {}, async ms => { sleeps++; now += ms; }, () => now)).toBe(true);
    expect(now).toBe(3000);
    let stopped = false;
    expect(await waitForWritingSlot([{ dead: false, availableAt: 20000 }], () => stopped, () => {}, async () => { stopped = true; }, () => now)).toBe(false);
  });
  it("keeps waiting past 90 seconds for a key that resets, but bounds waits at 15 minutes", async () => {
    let now = 0;
    expect(await waitForWritingSlot([{ dead: false, availableAt: 200000 }], () => false, () => {}, async ms => { now += ms; }, () => now)).toBe(true);
    expect(now).toBe(200000);
    now = 0;
    expect(await waitForWritingSlot([{ dead: false, availableAt: 20 * 60_000 }], () => false, () => {}, async ms => { now += ms; }, () => now)).toBe(false);
    expect(now).toBe(15 * 60_000);
    expect(await waitForWritingSlot([{ dead: true }], () => false, () => {})).toBe(false);
  });
  it("does not assume independent quotas for other providers", () => {
    const wave = takeWritingWave(ratings(40), [
      { dead: false, p: "groq", id: 0 }, { dead: false, p: "groq", id: 1 },
      { dead: false, p: "other", id: 2 }, { dead: false, p: "other", id: 3 },
    ], 0);
    expect(wave.requests.map(request => request.slot.id)).toEqual([0, 1, 2]);
  });
  it("writes with every ready key at once, one request per key, up to the cap of 24", () => {
    const wave = takeWritingWave(ratings(50), slots, 0);
    expect(MAX_PARALLEL_WRITING).toBe(24);
    expect(wave.requests.map(request => request.slot.id).sort()).toEqual(slots.map(slot => slot.id).sort());
    expect(wave.requests.every(request => request.batch.length <= 8)).toBe(true);
    const many = Array.from({ length: 40 }, (_, id) => ({ id, dead: false, p: "groq" }));
    const wide = takeWritingWave(ratings(400), many, 0);
    expect(wide.requests.map(request => request.slot.id)).toEqual(Array.from({ length: 24 }, (_, id) => id));
    expect(takeWritingWave(ratings(400), many, wide.nextTurn).requests[0]?.slot.id).toBe(24);
  });
  it("preserves every pending item exactly once and keeps each request on one product", () => {
    const pending = ratings(50);
    const wave = takeWritingWave(pending, slots, 0);
    const dispatched = wave.requests.flatMap(request => request.batch);
    const combined = [...dispatched, ...wave.remaining];
    expect(combined).toHaveLength(pending.length);
    for (const item of pending) expect(combined.filter(candidate => candidate === item)).toHaveLength(1);
    expect(pending).toHaveLength(50);
    expect(wave.requests.every(request => new Set(request.batch.map(item => item.product)).size === 1)).toBe(true);
  });
  it("spreads small jobs across keys and never dispatches to an unavailable slot", () => {
    const wave = takeWritingWave(ratings(2), [{ id: 0, dead: true }, ...slots.slice(1)], 0);
    expect(wave.requests.map(request => request.slot.id)).toEqual([1, 2]);
    expect(wave.requests.map(request => request.batch.length)).toEqual([1, 1]);
    expect(takeWritingWave(ratings(2), [{ dead: true }], 0).remaining).toHaveLength(2);
  });
  it("starts requests together but waits for successful siblings after a failure", async () => {
    const wave = takeWritingWave(ratings(4), slots, 0);
    let active = 0;
    let peak = 0;
    const releases: (() => void)[] = [];
    let finished = false;
    const running = runWritingWave(wave.requests, async request => {
      active++;
      peak = Math.max(peak, active);
      await new Promise<void>(resolve => releases.push(resolve));
      active--;
      if (request.slot.id === 0) throw new Error("Synthetic request failure");
      return request.batch;
    }).then(result => { finished = true; return result; });
    expect(peak).toBe(4);
    releases[0]?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(finished).toBe(false);
    for (const release of releases.slice(1)) release();
    const results = await running;
    expect(results.map(result => result.status)).toEqual(["rejected", "fulfilled", "fulfilled", "fulfilled"]);
    expect(active).toBe(0);
  });
});
describe('bounded background batches', () => {
  it('limits each scheduled key to one review without dropping pending work', () => {
    const pending = Array.from({ length: 20 }, () => ({ product: 'Bag', rating: 5 }));
    const wave = takeWritingWave(pending, Array.from({ length: 4 }, (_, id) => ({ id, dead: false, p: 'groq' })), 0, 1000, 1);
    expect(wave.requests.map(request => request.batch.length)).toEqual([1, 1, 1, 1]);
    expect(wave.remaining).toHaveLength(16);
  });
});
