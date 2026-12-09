/** Keys added from the Keys page. Client-safe: sorting pasted text only, never storage. */
export const MAX_SAVED_KEYS = 80;
export type SavedKeyService = 'groq' | 'openrouter';

/** Splits pasted text on commas, spaces and new lines and recognises each key by its shape. */
export function parseKeyInput(text: string) {
  const parts = [...new Set(text.split(/[\s,;]+/).map((part) => part.trim().replace(/^["']|["']$/g, '')).filter(Boolean))];
  const keys: { provider: SavedKeyService; key: string }[] = [];
  let unknown = 0;
  for (const key of parts) {
    if (/^gsk_[A-Za-z0-9]{20,200}$/.test(key)) keys.push({ provider: 'groq', key });
    else if (/^sk-or-[A-Za-z0-9-]{20,200}$/.test(key)) keys.push({ provider: 'openrouter', key });
    else unknown += 1;
  }
  return { keys, unknown };
}
