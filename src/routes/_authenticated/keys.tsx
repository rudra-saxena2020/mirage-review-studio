import { createFileRoute, Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { ArrowLeft, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { OwnerGate } from '@/components/owner-session';
import { KeyLimits } from '@/components/key-limits';
import { KeyExplainer } from '@/components/key-explainer';
import { supabase } from '@/integrations/supabase/client';
import { addKeys, listAddedKeys, removeKey } from '@/lib/saved-keys.functions';
import { MAX_SAVED_KEYS } from '@/lib/saved-keys';

export const Route = createFileRoute('/_authenticated/keys')({
  head: () => ({ meta: [
    { title: 'Keys — Mirage Review Atelier' }, { name: 'description', content: 'Owner-only page for adding writing keys to Mirage Review Atelier.' },
    { property: 'og:title', content: 'Keys — Mirage Review Atelier' },
    { property: 'og:description', content: 'Private owner access to Mirage Review Atelier writing-key settings.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
    { name: 'robots', content: 'noindex' },
  ] }),
  component: () => <OwnerGate><Keys /></OwnerGate>,
});

const day = (iso: string) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function Keys() {
  const client = useQueryClient();
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const list = useQuery({ queryKey: ['added-keys'], queryFn: useServerFn(listAddedKeys) });
  const addFn = useServerFn(addKeys), removeFn = useServerFn(removeKey);
  const add = useMutation({
    mutationFn: (value: string) => addFn({ data: { text: value } }),
    onSuccess: (result) => {
      const parts = [`${result.added} key${result.added === 1 ? '' : 's'} added.`];
      if (result.skipped) parts.push(`${result.skipped} already saved or over the limit of ${MAX_SAVED_KEYS}.`);
      if (result.unknown) parts.push(`${result.unknown} not recognised as a key and left out.`);
      setNote(parts.join(' '));
      if (result.added) setText('');
      void client.invalidateQueries({ queryKey: ['added-keys'] });
    },
    onError: () => setNote('The keys could not be saved. Please try again.'),
  });
  const remove = useMutation({
    mutationFn: (id: string) => removeFn({ data: { id } }),
    onSuccess: () => { setNote('Key removed.'); void client.invalidateQueries({ queryKey: ['added-keys'] }); },
    onError: () => setNote('The key could not be removed. Please try again.'),
  });
  const keys = list.data?.keys ?? [];
  return <div className="min-h-screen bg-background text-foreground">
    <header className="topbar flex-wrap gap-3"><Link to="/" className="wordmark">MIRAGE</Link><div className="flex gap-3"><Button asChild variant="ghost"><Link to="/"><ArrowLeft />Atelier</Link></Button><Button variant="ghost" onClick={() => supabase.auth.signOut()}>Sign out</Button></div></header>
    <main className="mx-auto max-w-2xl px-6 py-12 md:px-12">
      <p className="eyebrow">Private · Made by Rudra</p><h1 className="mt-4 font-display text-4xl">Keys</h1>
      <p className="mt-3 text-sm text-muted-foreground">Paste new keys here. Writing uses them together with the keys already saved, so more working keys means faster writing.</p>
      <form className="mt-8 space-y-3" onSubmit={(e) => { e.preventDefault(); setNote(''); add.mutate(text); }}>
        <label className="label" htmlFor="new-keys">Add keys</label>
        <textarea id="new-keys" className="field min-h-36 font-mono text-xs" autoComplete="off" spellCheck={false} placeholder="One key per line, or separated by commas" value={text} onChange={(e) => setText(e.target.value)} />
        <p className="text-[11px] text-muted-foreground">Keys are stored encrypted and are never shown again after you submit them.</p>
        <Button type="submit" className="w-full" disabled={add.isPending || !text.trim()}>{add.isPending ? 'Saving…' : 'Submit keys'}</Button>
      </form>
      {note && <p role="status" className="mt-4 text-sm">{note}</p>}
      <section className="queue mt-8" aria-label="Added keys">
        <p className="label mb-0">Added here · {keys.length}</p>
        {list.isError && <p role="alert" className="mt-3 text-sm text-destructive">Your added keys could not be opened.</p>}
        {list.isSuccess && !keys.length && <p className="mt-3 text-sm text-muted-foreground">No keys added from this page yet.</p>}
        <ul className="mt-3 space-y-2">
          {keys.map((key) => (
            <li key={key.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 border-b border-border pb-2 text-sm">
              <span className="min-w-0">Added key {key.number}<span className="block text-[11px] text-muted-foreground">Added {day(key.addedAt)}</span></span>
              <Button variant="ghost" size="sm" disabled={remove.isPending} aria-label={`Remove added key ${key.number}`} onClick={() => { if (window.confirm(`Remove added key ${key.number}?`)) remove.mutate(key.id); }}><Trash2 />Remove</Button>
            </li>
          ))}
        </ul>
      </section>
      <div className="mt-6"><KeyLimits /></div>
      <div className="mt-6"><KeyExplainer /></div>
    </main>
  </div>;
}
