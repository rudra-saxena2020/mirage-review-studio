import { z } from 'zod';

type QueueEntry = { id: string; state: string; background?: boolean | undefined; runSelected?: boolean | undefined };
export const queueConfigurationSchema = z.array(z.object({ id: z.string().uuid(), selected: z.boolean() })).max(1000)
  .refine(jobs => new Set(jobs.map(job => job.id)).size === jobs.length, 'Each queue item must appear once.');

export const isPendingQueueJob = (job: QueueEntry) => job.state === 'queued' || job.state === 'stopped';

/** Input order is the saved queue order; never sort by selection or rewrite job settings. */
export function selectedQueueJobs<T extends QueueEntry>(jobs: T[], mode: 'foreground' | 'background'): T[] {
  return jobs.filter(job => isPendingQueueJob(job) && job.runSelected !== false && (mode === 'background' || !job.background));
}

export function moveQueueJob<T extends { id: string }>(jobs: T[], id: string, direction: -1 | 1): T[] {
  const from = jobs.findIndex(job => job.id === id);
  const to = from + direction;
  const job = jobs[from];
  if (!job || to < 0 || to >= jobs.length) return jobs;
  const result = [...jobs];
  result.splice(from, 1);
  result.splice(to, 0, job);
  return result;
}