import { describe, expect, it } from 'vitest';
import { parseKeyInput } from '@/lib/saved-keys';
import { decryptKey, encryptKey, keyFingerprint } from '@/lib/saved-keys.server';

const a = `gsk_${'a'.repeat(40)}`, b = `gsk_${'b'.repeat(40)}`;
describe('keys added from the Keys page', () => {
  it('accepts comma and line separated keys once each and leaves out anything unrecognised', () => {
    const result = parseKeyInput(`${a}, ${b}\n${a}\nhello`);
    expect(result.keys).toEqual([{ provider: 'groq', key: a }, { provider: 'groq', key: b }]);
    expect(result.unknown).toBe(1);
  });
  it('stores a key unreadable and recognises the same key again', async () => {
    process.env['SAVED_KEYS_ENCRYPTION_KEY'] = 'test-secret';
    const sealed = await encryptKey(a);
    expect(sealed).not.toContain(a.slice(4));
    expect(await decryptKey(sealed)).toBe(a);
    expect(await keyFingerprint(a)).toBe(await keyFingerprint(a));
    expect(await keyFingerprint(a)).not.toBe(await keyFingerprint(b));
  });
});
