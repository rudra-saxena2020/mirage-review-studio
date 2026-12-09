import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useState, type FormEvent } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, LockKeyhole } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { useOwnerSession } from '@/components/owner-session';
import { isLoginPin } from '@/lib/owner-identity';
import { signInOwnerPin } from '@/lib/owner-login';
import { activateOwnerPin } from '@/lib/owner-pin.functions';
import { oauthReturnPath } from '@/lib/oauth-return-path';

export const Route = createFileRoute('/auth')({ head: () => ({ meta: [
  { title: 'Owner PIN Login — Mirage Review Atelier' },
  { name: 'description', content: 'Secure PIN sign-in for the verified owner of private Mirage AI-generated drafts.' },
  { property: 'og:title', content: 'Owner PIN Login — Mirage Review Atelier' },
  { property: 'og:description', content: 'Private Mirage draft writing with verified owner PIN access.' },
  { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
] }), validateSearch: (search: Record<string, unknown>): { next?: string } =>
  typeof search['next'] === 'string' ? { next: search['next'] } : {}, component: Auth });
function Auth() {
  const { status, refresh } = useOwnerSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [pin, setPin] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const enablePin = useServerFn(activateOwnerPin);
  const search = Route.useSearch();
  const target = oauthReturnPath(search.next);
  useEffect(() => {
    if (status !== 'owner') return;
    if (target === '/') void navigate({ to: '/' });
    else window.location.assign(target);
  }, [status, navigate, target]);
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setNote('');
    try {
      await signInOwnerPin(pin);
      await refresh();
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'PIN sign-in could not be completed. Please try again.');
    } finally { setPin(''); setBusy(false); }
  }
  async function activatePin() {
    setBusy(true); setNote('');
    try { await enablePin(); await refresh(); }
    catch { setNote('PIN activation requires the verified owner account.'); }
    finally { setBusy(false); }
  }
  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: '/auth', replace: true });
  }
  return <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
    <p className="wordmark">MIRAGE</p>
    <h1 className="mt-8 font-display text-4xl">Owner login</h1>
    <p className="mt-3 text-sm text-muted-foreground">Private drafts · Made by Rudra</p>
    {status === 'pending' ? <div className="mt-8 space-y-4">
      <p className="text-sm text-muted-foreground">Signed in. The verified owner can activate private access with the configured PIN.</p>
      <Button disabled={busy} onClick={activatePin}>{busy ? 'Please wait…' : 'Activate owner PIN'}</Button>
      <Button variant="outline" disabled={busy} onClick={refresh}>Check access</Button>
      <Button variant="ghost" disabled={busy} onClick={signOut}>Sign out</Button>
    </div> : <form onSubmit={submit} className="mt-8 space-y-5">
      <label className="label" htmlFor="owner-pin">PIN</label>
      <div className="relative">
        <LockKeyhole aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <input id="owner-pin" name="pin" required minLength={6} maxLength={6} pattern="[0-9]{6}" inputMode="numeric" type="password" autoComplete="current-password" disabled={busy} className="field pl-11" value={pin} onChange={e => { setPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setNote(''); }} aria-describedby={note ? 'login-note' : undefined} />
      </div>
      <Button className="w-full" disabled={busy || status === 'loading' || !isLoginPin(pin)}>{busy ? 'Signing in…' : 'Sign in'}<ArrowRight aria-hidden="true" /></Button>
    </form>}
    {note && <p id="login-note" role="status" className="mt-5 text-sm text-muted-foreground">{note}</p>}
    <Link to="/" className="mt-8 text-xs text-muted-foreground underline">Back to Atelier</Link>
  </main>;
}
