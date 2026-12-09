import { describe, expect, it } from "vitest";
import { planCounts, planRatings, isDuplicate } from "@/lib/reviews";
describe("rating mix", () => {
  it("plans exactly one high-rated draft when one review is requested", () => {
    const ratings = planRatings(1);
    expect(ratings).toHaveLength(1);
    expect(ratings[0]).toBeGreaterThanOrEqual(4);
  });
  it("100 reviews = 80 high, 16 mid, 4 low", () => expect(planCounts(100)).toEqual({ high: 80, mid: 16, low: 4 }));
  it("ratings stay in buckets", () => {
    const r = planRatings(1000);
    expect(r.filter((x) => x >= 4).length).toBe(800);
    expect(r.filter((x) => x < 3).length).toBe(40);
  });
  it("rejects near-duplicate text", () => {
    const a = { heading: "Love it", review: "The leather feels soft and the stitching is very clean on my bag" };
    expect(isDuplicate({ heading: "Nice", review: "the leather feels soft and the stitching is very clean overall" }, [a])).toBe(true);
  });
  it('rejects repeated short reviews without headings', () => {
    expect(isDuplicate({ heading: '', review: 'Great bag!' }, [{ heading: '', review: 'great bag' }])).toBe(true);
  });
});
