import { z } from 'zod';
import { EMOJI, HEADINGS, LENGTHS, NAMES, STYLE_EXAMPLES } from './presets';
export type WritingSettings = { length: keyof typeof LENGTHS; emoji: keyof typeof EMOJI; names: keyof typeof NAMES; headings: keyof typeof HEADINGS; storeName: string };
export type WritingProduct = { name: string; info: string; dossier?: string };
export function buildPrompt(brand: string, p: WritingProduct, ratings: number[], avoid: string[], req: string, st: WritingSettings, tags: string[], banned: string[] = []) {
  return `Write ${ratings.length} fictional, private AI-generated review drafts for the ${brand ? brand + " " : ""}${p.name}, with a hypothetical purchase from the luxury store "${st.storeName}" (India). These are writing samples, not genuine customer testimonials or evidence of a purchase.
Ratings, one review each, in this order: ${ratings.join(", ")}.

PRODUCT RESEARCH — use real details from this so each review sounds like the person owns it (vary which details each review mentions):
${p.dossier || p.info || "Use accurate, typical details of this model."}

BRIEF — follow strictly:
"""${req || "Natural, genuine reviews about the product and the store's service."}"""

MIRAGE TOUCH — use AT MOST 2 of these per review, in roughly half of the reviews (the other half use none; never stack them, rephrase them in the customer's own words): ${tags.join("; ") || "fast delivery"}.

Each review has:
- "name": ${NAMES[st.names]}; all different.
- "heading": ${HEADINGS[st.headings]}.
- "review": first person, ${LENGTHS[st.length]}. Mention getting it from ${st.storeName}. ${EMOJI[st.emoji]}
- Match the rating: 5 delighted; 4-4.5 happy with a small note; 3-3.5 mixed with clear pros and cons (can use the minor gripes); 1-2.5 disappointed with a concrete reason, still fair.
- Sound like different real people; never start two reviews the same way. Avoid these used headings: ${avoid.slice(-50).join(" | ") || "none"}.
REAL MIRAGE REVIEWS for tone only — casual, honest, sometimes lowercase "i", short, never copy them:
${[...STYLE_EXAMPLES].sort(() => Math.random() - 0.5).slice(0, 4).map((x) => "- " + x).join("\n")}
NEVER write any website, link, URL or domain (no "themirage.store", no ".com", no "www") — call the store only "${st.storeName}".
${banned.length ? `NEVER use these words/phrases or anything with the same meaning or close to them: ${banned.join("; ")}.\n` : ""}Return ONLY JSON: [{"rating":number,"name":string,"heading":string,"review":string}]`;
}

export function parseDraftOutput(content: string) {
  const match = content.match(/\[[\s\S]*\]/);
  if (!match) return [];
  const read = (json: string) => z.array(z.object({ rating: z.coerce.number(), name: z.string().optional(), heading: z.string().optional(), review: z.string().min(1) })).parse(JSON.parse(json));
  // Small models sometimes close a string with a curly quote, which breaks the whole batch; repair only that, then give up.
  try { return read(match[0]); } catch { try { return read(match[0].replace(/[\u201C\u201D](\s*[,}\]])/g, '"$1')); } catch { return []; } }
}
export const hasBanned = (text: string, banned: string[]) => { const lower = text.toLowerCase(); return /https?:|www\.|\.store|\.com|\.in\b/.test(lower) || banned.some(word => word && lower.includes(word.toLowerCase())); };
