import { MAX_SAVED_KEYS, type SavedKeyService } from './saved-keys';

const enc = new TextEncoder();
const secret = () => {
  const value = process.env['SAVED_KEYS_ENCRYPTION_KEY'];
  if (!value) throw new Error('Key storage is not set up.');
  return value;
};
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const aesKey = async () => crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(secret())), 'AES-GCM', false, ['encrypt', 'decrypt']);

export async function encryptKey(key: string) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(), enc.encode(key)));
  const out = new Uint8Array(iv.length + sealed.length);
  out.set(iv); out.set(sealed, iv.length);
  return b64(out);
}
export async function decryptKey(ciphertext: string) {
  const bytes = unb64(ciphertext);
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(0, 12) }, await aesKey(), bytes.slice(12)));
}
/** Lets the same key be recognised without storing it readable. */
export async function keyFingerprint(key: string) {
  const mac = await crypto.subtle.importKey('raw', enc.encode(secret()), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', mac, enc.encode(key)))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const admin = async () => (await import('@/integrations/supabase/client.server')).supabaseAdmin;
let cache: { at: number; keys: Record<string, string[]> } | null = null;

/** Keys added from the Keys page, oldest first so key positions stay stable. Empty until loadSavedKeys has run. */
export const savedKeysFor = (provider: string) => cache?.keys[provider] ?? [];

/** Refreshes the worker-local copy at most every 30 seconds; a failed read keeps the last copy so writing continues. */
export async function loadSavedKeys(force = false) {
  if (!force && cache && Date.now() - cache.at < 30_000) return;
  try {
    const { data, error } = await (await admin()).from('private_saved_keys').select('provider,ciphertext').order('created_at').order('id').limit(MAX_SAVED_KEYS);
    if (error) throw new Error('read failed');
    const keys: Record<string, string[]> = {};
    for (const row of data ?? []) {
      try { (keys[row.provider] ??= []).push(await decryptKey(row.ciphertext)); } catch { /* an unreadable row is skipped */ }
    }
    cache = { at: Date.now(), keys };
  } catch { if (!cache) cache = { at: Date.now(), keys: {} }; }
}

export async function listSavedKeys() {
  const { data, error } = await (await admin()).from('private_saved_keys').select('id,created_at').order('created_at').order('id').limit(MAX_SAVED_KEYS);
  if (error) throw new Error('Your added keys could not be opened.');
  return (data ?? []).map((row, index) => ({ id: row.id, number: index + 1, addedAt: row.created_at }));
}

export async function addSavedKeys(keys: { provider: SavedKeyService; key: string }[]) {
  const db = await admin();
  const { count, error: countError } = await db.from('private_saved_keys').select('id', { count: 'exact', head: true });
  if (countError) throw new Error('Your added keys could not be opened.');
  const room = Math.max(0, MAX_SAVED_KEYS - (count ?? 0));
  const rows = await Promise.all(keys.slice(0, room).map(async ({ provider, key }) => ({ provider, fingerprint: await keyFingerprint(key), ciphertext: await encryptKey(key) })));
  if (!rows.length) return { added: 0, skipped: keys.length };
  const { data, error } = await db.from('private_saved_keys').upsert(rows, { onConflict: 'fingerprint', ignoreDuplicates: true }).select('id');
  if (error) throw new Error('The keys could not be saved. Please try again.');
  await loadSavedKeys(true);
  const added = data?.length ?? 0;
  return { added, skipped: keys.length - added };
}

export async function removeSavedKey(id: string, userId: string) {
  const db = await admin();
  const { error } = await db.from('private_saved_keys').delete().eq('id', id);
  if (error) throw new Error('The key could not be removed. Please try again.');
  // Key positions shift after a removal, so the background run forgets which positions it had rested or switched off.
  await db.from('private_queue_control').update({ slots: [] }).eq('user_id', userId);
  await loadSavedKeys(true);
}
