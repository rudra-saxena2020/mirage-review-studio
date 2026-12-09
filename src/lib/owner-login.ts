import { supabase } from '@/integrations/supabase/client';
import { isLoginPin, isVerifiedOwnerIdentity, OWNER_EMAIL } from './owner-identity';

export async function signInOwnerPin(pin: string) {
  if (!isLoginPin(pin)) throw new Error('Enter your six-digit PIN.');

  const { error } = await supabase.auth.signInWithPassword({ email: OWNER_EMAIL, password: pin });
  if (error) throw new Error('PIN sign-in could not be completed. Check your PIN and owner account verification.');

  const { data, error: identityError } = await supabase.auth.getUser();
  if (identityError || !isVerifiedOwnerIdentity(data.user)) {
    await supabase.auth.signOut();
    throw new Error('The verified owner account is required.');
  }
}