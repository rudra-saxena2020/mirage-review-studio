import { defineTool } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { requireOwnerClient } from "../supabase";

export default defineTool({
  name: "list_products",
  title: "List store products",
  description:
    "List the saved Mirage store products (title and handle) so review drafts can be written for real products.",
  inputSchema: {
    search: z.string().max(200).default("").describe("Optional case-insensitive title fragment."),
  },
  annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
  handler: async ({ search }, ctx) => {
    const supabase = await requireOwnerClient(ctx);
    let query = supabase.from("shop_products").select("title, handle").order("title").limit(500);
    const fragment = search.trim().replace(/[\\%_]/g, " ").trim();
    if (fragment) query = query.ilike("title", `%${fragment}%`);
    const { data, error } = await query;
    if (error) return { content: [{ type: "text", text: error.message }], isError: true };
    const products = (data ?? []).map((row) => ({ title: row.title, handle: row.handle }));
    return {
      content: [{ type: "text", text: JSON.stringify(products) }],
      structuredContent: { products },
    };
  },
});
