export const REQUIREMENT_PACKAGES: { name: string; text: string }[] = [
  { name: "Mirage classic", text: "Warm, genuine reviews like real Mirage customers. Mention buying from Mirage, the product quality, and the team's service (delivery, packaging, support). Mostly English, simple words." },
  { name: "Gifting stories", text: "Most reviews are about buying the product as a gift — for mom, wife, sister, best friend, anniversary, Diwali, birthday or wedding — and how the person reacted." },
  { name: "Sourcing & rare", text: "Focus on Mirage sourcing hard-to-find or sold-out items (out of stock in Paris, London, Dubai or online). Customers are relieved and impressed by authenticity and the original box and dust bag." },
  { name: "Delivery & unboxing", text: "Focus on delivery speed, tracking updates, safe packaging, the orange boxes, and the unboxing moment. Low ratings mention a specific delay or a dented box." },
  { name: "Hinglish casual", text: "Casual Indian tone, some reviews with light Hinglish words (yaar, bahut accha, ekdum), short sentences, a few small typos, occasional single emoji." },
  { name: "Product deep-dive", text: "Talk in detail about the product itself: leather/material feel, size, what fits inside, strap comfort, colour in real life vs photos, how it pairs with outfits." },
];

export const DEFAULT_TAGS = ["fast delivery", "orange box packaging", "100% authentic", "sourced from Paris", "quick WhatsApp replies", "original dust bag & invoice", "safe & secure packing", "better price than boutique"];

export const LENGTHS = { short: "15-35 words", medium: "30-70 words", long: "60-120 words", mixed: "a natural mix of 15-110 words" } as const;
export const EMOJI = { none: "Never use emojis.", few: "Very rarely a single emoji (about 1 in 10 reviews).", some: "Occasionally an emoji (about 1 in 4 reviews)." } as const;
export const NAMES = { indian: "realistic Indian names from varied regions", global: "names from many countries (India, UAE, UK, USA, Europe)", first: "first names only", anonymous: "always exactly \"Customer\"" } as const;
export const HEADINGS = { always: "2-6 words, unique, about the experience", mixed: "about half the reviews get a 2-6 word unique heading, the rest use an empty string \"\"", never: "always an empty string \"\"" } as const;

export const STYLE_EXAMPLES = [
  "Wanted something different so i got this pair of fendi sunglasses. They were super expensive in store but mirage store got me a great deal which was the main reason i was able to get them.",
  "My friend recommended Mirage store as she bought a pair of heels from them. I wanted to do some last minute shopping for the holiday season and i tried mirage store out for the first time. Will definitely order again.",
  "Mirage exceeded my expectations. Buying high-end luxury online can feel risky, but my Lady Dior arrived safely and exactly as described. The delivery process was excellent.",
  "I was trying to get my hands on the Blush Polene Neuf mini. The paris and london stores both were out of stock. The Mirage store sourced it for me. Got this beautiful scarf for my mom as well.",
  "Recently got my dream chanel bag through mirage! I was skeptical at first because they do not have a store. But i was very satisfied with the order process. The sales team reassured me about my concerns.",
  "Delivered in time for my birthday. They provided proof of purchase which gave me reassurance about authenticity. Can't wait to wear my new red gucci!!",
  "Got myself a LV belt and Muffler, and my mom a belt too. Delivery took longer than I expected due to holiday season but the team responded in time with updates. Overall experience was good. I would buy again",
  "Its a good day when your orange boxes arrive!! Haha. Thank you to the mirage team for a very good experience.",
];
