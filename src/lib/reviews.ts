export type Review = { id: string; rating: number; heading: string; review: string; name: string; product: string; brand: string; model: string };

export const BRANDS: Record<string, string[]> = {
  Jacquemus: [
    "Le Grande Bambino - Black/Gold",
    "Le Grand Bambino Dark Light Blue",
    "Le Grand Bambino - Red",
    "Le Grand Bambino Turchese",
    "Le Grand Bambino Pale Blue",
    "Le Grand Bambino Ivory Martellata",
    "Le Grand Bambino Black/Silver",
    "Le Grand Bambino Pale Yellow",
    "Le Bambino Brown",
    "Le Bambino - Black/Gold",
    "Le Bambino - White",
    "Le Bambino Dark Navy",
    "Le Bambino Orange",
    "Le Bambino - Red",
    "Jacquemus Le Grande Bambino - Light Brown",
    "Le Grand Bambino Frame Black",
    "Le Grand Bambino light Ivory",
    "The small Bisou Chaine Light Blue Snake Skin",
    "CHIQUITO LONG LIGHT BROWN",
    "CHIQUITO LONG BLACK GOLD",
    "Le Grand Bambino Rafia Brown",
    "Le Grand Bambino Beige",
    "Le Grand Bambino Light Blue",
    "LE GRAND BAMBINO ORANGE FLUO CROCO",
    "Le Grand Bambino Dark Brown",
    "Le Grand Bambino Frame Dark Brown",
    "Le Grand Bambino Frame Struzzo Light Ivory",
  ],
  "Polène": ["Numéro Un Bag", "Numéro Un Nano", "Numéro Neuf", "Cyme Bag", "Tonca Bag", "Umi Bag", "Béri Bag", "Mokki Bag", "Numéro Dix", "Polène Card Holder"],
  "Loewe": ["Puzzle Bag", "Flamenco Clutch", "Hammock Bag", "Basket Bag", "Anagram Tee"],
  "Bottega Veneta": ["Jodie Bag", "Cassette Bag", "Andiamo Bag", "Lido Sandals", "Intrecciato Wallet"],
};

const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]!;

/** 80% 4–5★, 16% 3–3.5★, 4% 1–2.5★ (rounded, always sums to n). */
export function planCounts(n: number) {
  const low = Math.round(n * 0.04);
  const mid = Math.round(n * 0.16);
  return { high: n - low - mid, mid, low };
}

export function planRatings(n: number): number[] {
  const { high, mid, low } = planCounts(n);
  const out = [
    ...Array.from({ length: high }, () => pick([4, 4.5, 5, 5])),
    ...Array.from({ length: mid }, () => pick([3, 3.5])),
    ...Array.from({ length: low }, () => pick([1, 2, 2, 2.5])),
  ];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
function shingles(s: string, k = 3) { const w = words(s); const set = new Set<string>(); for (let i = 0; i + k <= w.length; i++) set.add(w.slice(i, i + k).join(" ")); return set; }
export function similarity(a: string, b: string) {
  const A = shingles(a), B = shingles(b); if (!A.size || !B.size) return 0;
  let inter = 0; A.forEach((x) => B.has(x) && inter++);
  return inter / Math.min(A.size, B.size);
}
export function isDuplicate(cand: { heading: string; review: string }, existing: { heading: string; review: string }[]) {
  const h = cand.heading.trim().toLowerCase();
  const text = words(cand.review).join(' ');
  return existing.some((e) => (h !== "" && e.heading.trim().toLowerCase() === h) || (text !== '' && words(e.review).join(' ') === text) || similarity(e.review, cand.review) > 0.25);
}
