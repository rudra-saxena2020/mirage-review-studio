import { describe, expect, it } from "vitest";
import { normalizeReviewCount, parseDirectPlan } from "@/lib/direct-brief";

const plan = {
  perProduct: 100,
  brief: "Gifting stories for Mirage",
  tags: ["fast delivery"],
  research: "Check materials and capacity",
  settings: { length: "short", emoji: "none", names: "indian", headings: "always", storeName: "Mirage" },
};

describe("direct instruction plan", () => {
  it("preserves the requested count, tags, brief and research", () => {
    expect(parseDirectPlan(JSON.stringify(plan))).toEqual(plan);
  });
  it("allows any whole count from 1 to 1000 drafts for every product in a direct plan", () => {
    for (const perProduct of [0, -1, 1001, 1.5]) {
      expect(() => parseDirectPlan(JSON.stringify({ ...plan, perProduct }))).toThrow();
    }
    for (const perProduct of [1, 40, 1000]) {
      expect(parseDirectPlan(JSON.stringify({ ...plan, perProduct })).perProduct).toBe(perProduct);
    }
  });
  it("normalizes manual counts to whole drafts within 1–1000", () => {
    expect(normalizeReviewCount(0)).toBe(1);
    expect(normalizeReviewCount(1)).toBe(1);
    expect(normalizeReviewCount(75.5)).toBe(75);
    expect(normalizeReviewCount(1001)).toBe(1000);
    expect(normalizeReviewCount(NaN)).toBe(1);
  });
});