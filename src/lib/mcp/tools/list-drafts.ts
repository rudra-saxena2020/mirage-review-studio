import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireOwnerClient } from "../supabase";
import { DRAFT_LIST_COLUMNS } from "../../drafts";

export default defineTool({
  name: "list_drafts",
  title: "List saved drafts",
  description:
    "Read the owner's private saved review drafts, newest first, 25 per page. Use it to see what already exists before writing more.",
  inputSchema: {
    search: z.string().max(200).default("").describe("Text to look for in draft body, heading or name."),
    product: z.string().max(200).default("").describe("Draft product name fragment."),
    rating: z.number().min(0).max(5).default(0).describe("Star filter; 0 means no filter."),
    page: z.number().int().min(0).default(0).describe("Zero-based page number."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ search, product, rating, page }, ctx) => {
    const supabase = await requireOwnerClient(ctx);
    let query = supabase
      .from("private_drafts")
      .select(DRAFT_LIST_COLUMNS, { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false });
    const term = search.replace(/[(),%.\\]/g, " ").trim();
    if (term) query = query.or(`body.ilike.%${term}%,heading.ilike.%${term}%,draft_name.ilike.%${term}%`);
    if (product) query = query.ilike("product", `%${product.replace(/[\\%_]/g, "\\$&")}%`);
    if (rating) query = query.eq("rating", rating);
    const { data, count, error } = await query.range(page * 25, page * 25 + 24);
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const drafts = (data ?? []).map((row) => ({
      id: row.id,
      product: row.product,
      brand: row.brand,
      heading: row.heading,
      review: row.body,
      name: row.draft_name,
      rating: Number(row.rating),
      model: row.model,
      createdAt: row.created_at,
    }));
    return {
      content: [{ type: "text", text: JSON.stringify(drafts) }],
      structuredContent: { drafts, count: count ?? 0 },
    };
  },
});
