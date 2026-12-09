import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireOwner } from './owner-access';
import { parseKeyInput } from './saved-keys';

/** Numbered list only: the keys themselves never leave the server. */
export const listAddedKeys = createServerFn({ method: 'GET' }).middleware([requireOwner]).handler(async () => {
  const { listSavedKeys } = await import('./saved-keys.server');
  return { keys: await listSavedKeys() };
});

export const addKeys = createServerFn({ method: 'POST' }).middleware([requireOwner])
  .inputValidator((d: { text: string }) => z.object({ text: z.string().min(1).max(20_000) }).parse(d))
  .handler(async ({ data }) => {
    const { keys, unknown } = parseKeyInput(data.text);
    if (!keys.length) return { added: 0, skipped: 0, unknown };
    const { addSavedKeys } = await import('./saved-keys.server');
    return { ...(await addSavedKeys(keys)), unknown };
  });

export const removeKey = createServerFn({ method: 'POST' }).middleware([requireOwner])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { removeSavedKey } = await import('./saved-keys.server');
    await removeSavedKey(data.id, context.userId);
    return { ok: true };
  });
