import { describe, expect, it } from 'vitest';
import { isPendingQueueJob, moveQueueJob, queueConfigurationSchema, selectedQueueJobs } from '@/lib/queue-selection';

const first = { id: '821226f0-38bc-4a55-b3b3-cda0788a8001', state: 'queued', runSelected: true, req: 'Original brief' };
const second = { ...first, id: '821226f0-38bc-4a55-b3b3-cda0788a8002', runSelected: false };
const third = { ...first, id: '821226f0-38bc-4a55-b3b3-cda0788a8003', state: 'stopped' };

describe('saved queue ordering and run selection', () => {
  it('moves the second queue first and the third queue second without changing their settings', () => {
    const original = [first, second, third];
    const moved = moveQueueJob(moveQueueJob(original, second.id, -1), third.id, -1);
    expect(moved.map(job => job.id)).toEqual([second.id, third.id, first.id]);
    expect(moved[0]).toBe(second);
    expect(moved[1]?.req).toBe('Original brief');
    expect(original.map(job => job.id)).toEqual([first.id, second.id, third.id]);
  });
  it('moves a first queue down and prevents moves beyond either end', () => {
    const jobs = [first, second, third];
    expect(moveQueueJob(jobs, first.id, 1).map(job => job.id)).toEqual([second.id, first.id, third.id]);
    expect(moveQueueJob(jobs, first.id, -1)).toBe(jobs);
    expect(moveQueueJob(jobs, third.id, 1)).toBe(jobs);
    expect(moveQueueJob(jobs, 'missing', 1)).toBe(jobs);
  });
  it('runs only selected unfinished queues in the arranged order', () => {
    expect(selectedQueueJobs([third, second, first, { ...third, state: 'done' }], 'foreground').map(job => job.id)).toEqual([third.id, first.id]);
    expect(selectedQueueJobs([{ ...first, runSelected: false }, second], 'foreground')).toEqual([]);
    expect(isPendingQueueJob({ ...first, state: 'done' })).toBe(false);
  });
  it('applies the same selection to background work without taking its jobs into a foreground run', () => {
    const jobs = [{ ...third, background: true }, { ...second, background: true }, first];
    expect(selectedQueueJobs(jobs, 'background').map(job => job.id)).toEqual([third.id, first.id]);
    expect(selectedQueueJobs(jobs, 'foreground').map(job => job.id)).toEqual([first.id]);
  });
  it('preserves previously selected defaults for historical jobs without metadata', () => {
    expect(selectedQueueJobs([{ id: first.id, state: 'queued' }], 'foreground').map(job => job.id)).toEqual([first.id]);
  });
  it('requires explicit selection and one occurrence of every supplied queue ID', () => {
    expect(queueConfigurationSchema.safeParse([{ id: first.id, selected: true }, { id: first.id, selected: false }]).success).toBe(false);
    expect(queueConfigurationSchema.safeParse([{ id: first.id }]).success).toBe(false);
    expect(queueConfigurationSchema.parse([{ id: third.id, selected: true }, { id: first.id, selected: false }])).toEqual([{ id: third.id, selected: true }, { id: first.id, selected: false }]);
  });
});