import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Link, useRouter } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { supabase } from '@/integrations/supabase/client';
import { getOwnerAccess } from '@/lib/owner-access';
import { Button } from '@/components/ui/button';

type Status = 'loading' | 'signedout' | 'pending' | 'owner' | 'error';
const OwnerSession = createContext<{ status: Status; refresh: () => Promise<void> }>({ status: 'loading', refresh: async () => {} });
export function OwnerSessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const router = useRouter();
  const queryClient = useQueryClient();
  const access = useServerFn(getOwnerAccess);
  async function refresh() {
    try {
      const { data, error } = await supabase.auth.getUser();
      if (error || !data.user) { setStatus('signedout'); return; }
      const result = await access();
      setStatus(result.owner ? 'owner' : 'pending');
    } catch { setStatus('error'); }
  }
  useEffect(() => {
    void refresh();
    const { data } = supabase.auth.onAuthStateChange(event => {
      if (!['SIGNED_IN', 'SIGNED_OUT', 'USER_UPDATED'].includes(event)) return;
      if (event === 'SIGNED_OUT') { setStatus('signedout'); queryClient.clear(); }
      else { void refresh(); void queryClient.invalidateQueries(); }
      void router.invalidate();
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return <OwnerSession.Provider value={{ status, refresh }}>{children}</OwnerSession.Provider>;
}
export const useOwnerSession = () => useContext(OwnerSession);
export function OwnerGate({ children }: { children: ReactNode }) {
  const { status, refresh } = useOwnerSession();
  if (status === 'owner') return <>{children}</>;
  return <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-6 px-6 py-16 text-foreground">
    <p className="wordmark">MIRAGE</p>
    <h1 className="font-display text-4xl">Private Review Atelier</h1>
    <p className="text-sm text-muted-foreground">{status === 'loading' ? 'Checking your access…' : status === 'pending' ? 'Your account is signed in. Owner approval is required before you can open private drafts.' : status === 'error' ? 'Your access could not be checked. Please try again.' : 'Sign in with the approved owner account.'}</p>
    {status === 'signedout' && <Button asChild variant="outline"><Link to="/auth">Sign in</Link></Button>}
    {(status === 'pending' || status === 'error') && <div className="flex gap-3"><Button variant="outline" onClick={refresh}>Check access</Button><Button variant="ghost" onClick={() => supabase.auth.signOut()}>Sign out</Button></div>}
    <p className="text-xs text-muted-foreground">Made by Rudra</p>
  </main>;
}
