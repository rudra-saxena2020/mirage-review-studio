import { z } from "zod";

export const reviewCountSchema = z.number().int().min(1).max(1000);

export function normalizeReviewCount(value: number): number {
  return Math.min(1000, Math.max(1, Number.isFinite(value) ? Math.floor(value) : 1));
}

export const directPlanSchema = z.object({
  perProduct: reviewCountSchema,
  brief: z.string().trim().min(1).max(6000),
  tags: z.array(z.string().trim().min(1).max(120)).max(30),
  research: z.string().trim().min(1).max(2000),
  settings: z.object({
    length: z.enum(["short", "medium", "long", "mixed"]),
    emoji: z.enum(["none", "few", "some"]),
    names: z.enum(["indian", "global", "first", "anonymous"]),
    headings: z.enum(["always", "mixed", "never"]),
    storeName: z.string().trim().min(1).max(80),
  }),
});

export type DirectPlan = z.infer<typeof directPlanSchema>;

export function parseDirectPlan(content: string): DirectPlan {
  const match = content.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("Rudra couldn't understand that instruction. Please try again.");
  return directPlanSchema.parse(JSON.parse(match[0]));
}