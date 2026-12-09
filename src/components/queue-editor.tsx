import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import type { DraftJob } from '@/lib/drafts';
import { isPendingQueueJob, moveQueueJob } from '@/lib/queue-selection';

export function QueueEditor({ jobs, disabled, onChange, onRemove }: {
  jobs: DraftJob[];
  disabled: boolean;
  onChange: (jobs: DraftJob[]) => void;
  onRemove: (jobs: DraftJob[]) => void;
}) {
  const pending = jobs.filter(isPendingQueueJob);
  const selectedCount = pending.filter(job => job.runSelected !== false).length;
  return <div className="queue" aria-label="Private saved queue">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="label mb-0">Private saved queue</p>
      <Button variant="link" size="sm" disabled={disabled} onClick={() => onRemove(jobs.filter(job => job.state !== 'running'))}>Clear</Button>
    </div>
    {pending.length > 0 && <label className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
      <Checkbox aria-label="Select all pending queues" disabled={disabled} checked={selectedCount === pending.length ? true : selectedCount ? 'indeterminate' : false}
        onCheckedChange={checked => onChange(jobs.map(job => isPendingQueueJob(job) ? { ...job, runSelected: checked === true } : job))} />
      <span>{selectedCount} of {pending.length} selected</span>
    </label>}
    <ol className="mt-3 space-y-2">
      {jobs.map((job, index) => <li key={job.id} className={`queue-item flex-wrap is-${job.state}`}>
        <Checkbox aria-label={`Select queue ${index + 1}: ${job.products.join(', ')}`} disabled={disabled || !isPendingQueueJob(job)}
          checked={job.state !== 'done' && job.runSelected !== false}
          onCheckedChange={checked => onChange(jobs.map(item => item.id === job.id ? { ...item, runSelected: checked === true } : item))} />
        <span className="w-6 shrink-0 font-display text-lg italic">{String(index + 1).padStart(2, '0')}</span>
        <div className="min-w-0 flex-1 basis-24">
          <p className="break-words text-sm">{job.products.slice(0, 2).join(', ')}{job.products.length > 2 ? ` +${job.products.length - 2}` : ''}</p>
          <p className="text-[11px] text-muted-foreground">{job.brand || 'Page'} · {job.perProduct}/product · {job.state === 'queued' ? 'waiting' : job.state === 'running' ? `writing ${job.written}` : `${job.written} written`}</p>
        </div>
        <div className="flex w-full justify-end gap-1">
          <Button variant="ghost" size="icon" className="size-8" title="Move up" aria-label={`Move queue ${index + 1} up`} disabled={disabled || index === 0} onClick={() => onChange(moveQueueJob(jobs, job.id, -1))}><ArrowUp className="size-4" /></Button>
          <Button variant="ghost" size="icon" className="size-8" title="Move down" aria-label={`Move queue ${index + 1} down`} disabled={disabled || index === jobs.length - 1} onClick={() => onChange(moveQueueJob(jobs, job.id, 1))}><ArrowDown className="size-4" /></Button>
          <Button variant="ghost" size="icon" className="size-8" title="Remove queue item" aria-label={`Remove queue ${index + 1}`} disabled={disabled || job.state === 'running'} onClick={() => onRemove([job])}><Trash2 className="size-4" /></Button>
        </div>
      </li>)}
    </ol>
  </div>;
}