import { auth, defineMcp } from "@lovable.dev/mcp-js";
import listProductsTool from "./tools/list-products";
import listDraftsTool from "./tools/list-drafts";
import saveDraftsTool from "./tools/save-drafts";

// Vite inlines the stable ref; the published SUPABASE_URL may be a proxy.
const projectRef = import.meta.env["VITE_SUPABASE_PROJECT_ID"] ?? "project-ref-unset";

export default defineMcp({
  name: "remix-of-atelier-review-studio",
  title: "Remix of Atelier Review Studio",
  version: "0.1.0",
  instructions:
    "Mirage Review Atelier: private AI-generated product review drafts. Use `list_products` to see the store's products, `list_drafts` to see drafts already saved, and `save_drafts` to write new private drafts. Callers must sign in as the verified store owner, and every draft is stored as a private AI-generated draft rather than a customer testimonial.",
  auth: auth.oauth.issuer({
    issuer: `https://${projectRef}.supabase.co/auth/v1`,
    acceptedAudiences: "authenticated",
    requireOAuthClientClaim: true,
  }),
  tools: [listProductsTool, listDraftsTool, saveDraftsTool],
});
