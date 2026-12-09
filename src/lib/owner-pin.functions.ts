import { createServerFn } from '@tanstack/react-start';
import { getRequestUrl } from '@tanstack/react-start/server';
import { createClient } from '@supabase/supabase-js';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { isVerifiedOwnerIdentity, OWNER_EMAIL } from './owner-identity';

// Uses normal Cloud Auth confirmation and rate limits; never returns credentials or sessions.
export const requestOwnerPinAccount = createServerFn({ method: 'POST' }).handler(async () => {
  const pin = process.env['OWNER_LOGIN_PIN'];
  const url = process.env['SUPABASE_URL'];
  const key = process.env['SUPABASE_PUBLISHABLE_KEY'];
  if (!pin || !url || !key) throw new Error('PIN sign-in is not configured.');
  const auth = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => {
      const headers = new Headers(init?.headers);
      if (key.startsWith('sb_') && headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization');
      headers.set('apikey', key);
      return fetch(input, { ...init, headers });
    } },
  });
  const emailRedirectTo = `${getRequestUrl().origin}/auth`;
  const { error } = await auth.auth.signUp({ email: OWNER_EMAIL, password: pin, options: { emailRedirectTo } });
  if (error) throw new Error('Account setup could not be completed. Try Google sign-in or try again later.');
  return { requested: true };
});

export const activateOwnerPin = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.auth.getUser();
    if (error || !isVerifiedOwnerIdentity(data.user)) throw new Error('Verify the designated owner email before activating PIN sign-in.');
    const pin = process.env['OWNER_LOGIN_PIN'];
    if (!pin) throw new Error('PIN sign-in is not configured.');
    // Only this verified, fixed owner identity may bootstrap its own role and credential.
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const { error: passwordError } = await supabaseAdmin.auth.admin.updateUserById(context.userId, { password: pin });
    if (passwordError) throw new Error('PIN activation could not be completed.');
    const { error: roleError } = await supabaseAdmin.from('user_roles').upsert({ user_id: context.userId, role: 'admin' }, { onConflict: 'user_id,role' });
    if (roleError) throw new Error('Owner access could not be activated. Please try again.');
    return { activated: true };
  });