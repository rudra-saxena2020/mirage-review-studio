import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Pause, Play, Cloud, Zap } from 'lucide-react';
import { getBackgroundQueue, getBackgroundLog, controlBackgroundQueue, runBackgroundStepNow } from '@/lib/background-queue.functions';
import { queueJobProgress, queueStatus, queueLogSpeed, queueLogText } from '@/lib/background-queue';
import type { DraftJob } from '@/lib/drafts';
import { Button } from './ui/button';
import { Progress } from './ui/progress';

export function useBackgroundQueue(poll = true) {
  return useQuery({ queryKey: ['private-background-queue'], queryFn: () => getBackgroundQueue(), refetchInterval: poll ? 5000 : false, refetchIntervalInBackground: false });
}

export function BackgroundQueueStatus({ jobs = [] }: { jobs?: DraftJob[] }) {
  const { data, isError } = useBackgroundQueue();
  const action = useServerFn(controlBackgroundQueue);
  const client = useQueryClient();
  const changedAt = data?.control?.updated_at;
  useEffect(() => {
    if (!changedAt) return;
    void client.invalidateQueries({ queryKey: ['private-workspace'] });
    void client.invalidateQueries({ queryKey: ['private-drafts'] });
  }, [changedAt, client]);
  const log = useQuery({ queryKey: ['private-background-queue', 'log', changedAt ?? ''], queryFn: () => getBackgroundLog(), placeholderData: previous => previous });
  const lines = log.data ?? [];
  const speed = queueLogSpeed(lines, Date.now());
  const time = (at: string) => new Date(at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Kolkata' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmResume, setConfirmResume] = useState(false);
  const stepNow = useServerFn(runBackgroundStepNow);
  const [writingNow, setWritingNow] = useState(false);
  const [nowNote, setNowNote] = useState('');
  async function writeNow() {
    setWritingNow(true); setError(''); setNowNote('');
    try { setNowNote((await stepNow()).message); }
    catch { setError('The background run could not write right now. It will continue on its own schedule.'); }
    finally {
      setWritingNow(false);
      await Promise.all([client.invalidateQueries({ queryKey: ['private-background-queue'] }), client.invalidateQueries({ queryKey: ['private-workspace'] }), client.invalidateQueries({ queryKey: ['private-drafts'] })]);
    }
  }
  async function change(kind: 'pause' | 'resume') {
    setBusy(true); setError('');
    try {
      await action({ data: { action: kind, jobs: [] } });
      setConfirmResume(false);
      await Promise.all([client.invalidateQueries({ queryKey: ['private-background-queue'] }), client.invalidateQueries({ queryKey: ['private-workspace'] })]);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'The queue could not be changed.'); }
    finally { setBusy(false); }
  }
  const control = data?.control;
  const unknown = /unknown|interrupted/i.test(control?.reason ?? '');
  const activeWave = control?.phase !== 'idle' && Boolean(control?.lease_expires && Date.parse(control.lease_expires) > Date.now());
  const current = (control?.job_id ? jobs.find(job => job.id === control.job_id) : undefined)
    ?? jobs.find(job => job.background && (job.state === 'running' || (control?.enabled && job.state === 'queued')));
  const progress = current ? queueJobProgress(current) : null;
  const waiting = jobs.filter(job => job.background && job.state !== 'done').length;
  const working = Boolean(control?.enabled || activeWave);
  return <section aria-label="Background queue" className="border-y border-border py-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2 text-sm"><Cloud className="size-4 shrink-0" /><p role="status">{isError ? 'Background status unavailable' : data ? queueStatus(data.control, data.ready) : 'Opening background status…'}</p></div>
      {control && data?.ready && <div className="flex gap-2">
        {control.enabled && <Button size="sm" disabled={busy || writingNow || activeWave} onClick={writeNow} title="Write the next reviews now instead of waiting for the next minute"><Zap />{writingNow ? 'Writing…' : 'Write now'}</Button>}
        {control.enabled ? <Button size="sm" variant="outline" disabled={busy || writingNow} onClick={() => change('pause')}><Pause />Pause</Button>
          : control.reason !== 'Rudra finished' && <Button size="sm" variant="outline" disabled={busy || activeWave} onClick={() => unknown ? setConfirmResume(true) : change('resume')}><Play />Resume</Button>}
      </div>}
    </div>
    {progress && <div className="mt-4 space-y-2" aria-label="Background draft progress">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">{working ? 'Current background queue' : 'Saved background progress'}</span>
        <span aria-live="polite"><b>{progress.written.toLocaleString()}</b> of {progress.total.toLocaleString()} drafts · {progress.percent}%</span>
      </div>
      <Progress value={progress.percent} className="h-1.5 bg-secondary" aria-label={`Background progress: ${progress.written} of ${progress.total} drafts`} />
      {progress.currentProduct && <p className="break-words text-xs text-muted-foreground">Current product: <span className="text-foreground">{progress.currentProduct}</span></p>}
      <p className="text-xs text-muted-foreground">{working ? 'You can close this page. Progress is saved after each background step.' : 'Your saved progress will be used when you resume.'}{waiting > 1 ? ` · ${waiting - 1} more queue${waiting > 2 ? 's' : ''} waiting` : ''}</p>
    </div>}
    {lines.length > 0 && <div className="mt-3 space-y-2 text-xs" aria-label="Background activity">
      <p className="text-muted-foreground" aria-live="polite">Written right now: <b className="text-foreground">{speed.lastTen}</b> in the last 10 minutes · <b className="text-foreground">{speed.lastHour}</b> in the last hour{speed.lastSavedAt ? ` · last saved ${time(speed.lastSavedAt)} IST` : ''}</p>
      <details>
        <summary className="cursor-pointer text-muted-foreground underline-offset-4 hover:underline">Background log ({lines.length} latest steps)</summary>
        <ol className="mt-2 max-h-72 space-y-1 overflow-y-auto border border-border p-3">
          {lines.map(line => <li key={line.id} className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
            <time className="shrink-0 tabular-nums text-muted-foreground" dateTime={line.at}>{time(line.at)}</time>
            <span className="min-w-0 break-words">{queueLogText(line)}</span>
          </li>)}
        </ol>
      </details>
    </div>}
    {control?.reason && control.reason !== 'Rudra finished' && !control.enabled && <p className="mt-2 break-words text-xs text-muted-foreground">{control.reason}</p>}
    {confirmResume && <div role="alertdialog" aria-label="Resume interrupted queue" className="mt-3 space-y-3 text-sm">
      <p>The previous request may already have run or been charged. Resuming authorizes new requests for the remaining drafts.</p>
      <div className="flex flex-wrap gap-2"><Button size="sm" disabled={busy} onClick={() => change('resume')}>Resume remaining work</Button><Button size="sm" variant="ghost" onClick={() => setConfirmResume(false)}>Cancel</Button></div>
    </div>}
    {nowNote && <p role="status" className="mt-2 text-xs">{nowNote}</p>}
    {error && <p role="alert" className="mt-2 text-xs text-destructive">{error}</p>}
  </section>;
}
