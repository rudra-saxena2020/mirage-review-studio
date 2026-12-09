import { useMutation } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { explainKeyProblem } from '@/lib/key-diagnosis.functions';
import { KEY_STATUSES } from '@/lib/key-diagnosis';

/** The owner describes a failing key; the server asks a model for the likely cause and next step. */
export function KeyExplainer() {
  const [provider, setProvider] = useState('');
  const [status, setStatus] = useState<(typeof KEY_STATUSES)[number]>('Rejected');
  const [message, setMessage] = useState('');
  const explainFn = useServerFn(explainKeyProblem);
  const explain = useMutation({ mutationFn: () => explainFn({ data: { provider, status, message } }) });
  const result = explain.data;
  return (
    <section className="queue" aria-label="Explain a key problem">
      <p className="label mb-0">Explain a key problem</p>
      <p className="mt-2 text-[11px] text-muted-foreground">Describe what a key is doing and paste its error message. Remove the key itself from the message first.</p>
      <form className="mt-3 space-y-3" onSubmit={(e) => { e.preventDefault(); explain.mutate(); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div><label className="label" htmlFor="key-provider">Service (optional)</label><input id="key-provider" className="field" maxLength={60} autoComplete="off" value={provider} onChange={(e) => setProvider(e.target.value)} /></div>
          <div><label className="label" htmlFor="key-status">Key status</label>
            <select id="key-status" className="field" value={status} onChange={(e) => setStatus(KEY_STATUSES.find((s) => s === e.target.value) ?? 'Other')}>
              {KEY_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select></div>
        </div>
        <div><label className="label" htmlFor="key-error">Error message</label>
          <textarea id="key-error" className="field min-h-24 font-mono text-xs" maxLength={2000} autoComplete="off" spellCheck={false} value={message} onChange={(e) => setMessage(e.target.value)} /></div>
        <Button type="submit" className="w-full" disabled={explain.isPending || !message.trim()}>{explain.isPending ? 'Rudra is thinking…' : 'Explain'}</Button>
      </form>
      <div aria-live="polite">
        {explain.isError && <p role="alert" className="mt-3 text-sm text-destructive">The explanation could not be written. Please try again.</p>}
        {result && !result.ok && <p role="alert" className="mt-3 text-sm text-destructive">{result.error}</p>}
        {result?.ok && <dl className="mt-4 space-y-3 text-sm">
          <div><dt className="label mb-1">Likely cause</dt><dd>{result.cause}</dd></div>
          <div><dt className="label mb-1">Next step</dt><dd>{result.nextStep}</dd></div>
        </dl>}
      </div>
    </section>
  );
}
