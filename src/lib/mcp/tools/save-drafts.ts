import { defineTool, ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { reviewSchema } from "@/lib/drafts";
import { requireOwnerClient } from "../supabase";

const draftInput = z.object({
  product: z.string().min(1).max(500).describe("Product the draft is for."),
  review: z.string().trim().min(1).max(12000).describe("The draft review text."),
  rating: z
    .number()
    .min(1)
    .max(5)
    .refine((v) => Number.isInteger(v * 2), "Rating must be a whole or half star between 1 and 5.")
    .describe("Star rating, whole or half star."),
  heading: z.string().max(2000).default("").describe("Short draft headline."),
  name: z.string().max(300).default("").describe("Draft name shown in the library."),
  brand: z.string().max(200).default("").describe("Brand name."),
});

export default defineTool({
  name: "save_drafts",
  title: "Save review drafts",
  description:
    "Save AI-written review drafts into the owner's private draft library. Every draft is stored as a private AI-generated draft, never as a customer testimonial.",
  inputSchema: {
    drafts: z
      .array(draftInput)
      .min(1)
      .max(100)
      .describe("Drafts to save, up to 100 in one call."),
  },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  handler: async ({ drafts }, ctx) => {
    const supabase = await requireOwnerClient(ctx);
    const userId = ctx.getUserId();
    if (!userId) throw new ToolError("The connection did not carry an account identity.");

    const rows = drafts.map((draft) => {
      const review = reviewSchema.parse({
        id: crypto.randomUUID(),
        rating: draft.rating,
        heading: draft.heading,
        review: draft.review,
        name: draft.name,
        product: draft.product,
        brand: draft.brand,
        model: "external-mcp",
      });
      return {
        id: review.id,
        user_id: userId,
        product: review.product,
        brand: review.brand,
        heading: review.heading,
        body: review.review,
        draft_name: review.name,
        rating: review.rating,
        model: review.model,
        provenance: "private_ai_draft",
        writing_context: { source: "mcp" },
      };
    });

    const { error } = await supabase.from("private_drafts").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };

    return {
      content: [{ type: "text", text: `Saved ${rows.length} draft${rows.length === 1 ? "" : "s"}.` }],
      structuredContent: { saved: rows.length, ids: rows.map((row) => row.id) },
    };
  },
});
