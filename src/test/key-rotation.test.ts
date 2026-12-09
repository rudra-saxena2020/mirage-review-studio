import { describe, expect, it } from "vitest";
import { createKeyRotation } from "@/lib/key-rotation";

describe("saved key rotation", () => {
  it("takes turns and wraps across successive requests", () => {
    const order = createKeyRotation();
    expect(order("groq", 3)).toEqual([0, 1, 2]);
    expect(order("groq", 3)).toEqual([1, 2, 0]);
    expect(order("groq", 3)).toEqual([2, 0, 1]);
    expect(order("groq", 3)).toEqual([0, 1, 2]);
  });
  it("keeps provider cursors independent and handles updated lists", () => {
    const order = createKeyRotation();
    order("groq", 3);
    order("groq", 3);
    expect(order("other", 2)).toEqual([0, 1]);
    expect(order("groq", 1)).toEqual([0]);
    expect(order("groq", 0)).toEqual([]);
    expect(order("groq", 2)).toEqual([0, 1]);
  });
  it("ignores invalid counts without advancing the cursor", () => {
    const order = createKeyRotation();
    order("groq", 3);
    expect(order("groq", -1)).toEqual([]);
    expect(order("groq", 1.5)).toEqual([]);
    expect(order("groq", Number.NaN)).toEqual([]);
    expect(order("groq", 3)).toEqual([1, 2, 0]);
  });
});