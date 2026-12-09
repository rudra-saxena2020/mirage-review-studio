import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireOwner } from './owner-access';
import { queueControlSchema, type QueueLogLine } from './background-queue';

export const getBackgroundQueue = createServerFn({ method: 'GET' }).middleware([requireOwner]).handler(async ({ context }) => {
  const [control, runtime] = await Promise.all([
    context.supabase.from('private_queue_control').select('enabled,reason,phase,lease_expires,updated_at,job_id,next_at').eq('user_id', context.userId).maybeSingle(),
    context.supabase.from('private_queue_runtime').select('ready').eq('id', true).single(),
  ]);
  if (control.error || runtime.error) throw new Error('Background queue status could not be opened.');
  return { control: control.data ? queueControlSchema.parse(control.data) : null, ready: runtime.data?.ready === true };
});

export const controlBackgroundQueue = createServerFn({ method: 'POST' }).middleware([requireOwner])
  .inputValidator(z.object({ action: z.enum(['start', 'pause', 'resume']), jobs: z.array(z.string().uuid()).max(100).default([]) }))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc('control_private_queue', { p_action: data.action, p_jobs: data.jobs });
    if (error) throw new Error(data.action === 'pause' ? 'The queue could not be paused. Try again.' : 'The queue could not start. Check background availability and wait for any current wave to finish.');
    return { ok: true };
  });

/** Owner-only: the newest background steps, for the activity log and the "written right now" counts. */
export const getBackgroundLog = createServerFn({ method: 'GET' }).middleware([requireOwner]).handler(async ({ context }) => {
  const { data, error } = await context.supabase.from('private_queue_log').select('id,created_at,step,product,saved,requests,rate_limited,keys_off,keys_total,wait_seconds,duration_ms,note').eq('user_id', context.userId).order('id', { ascending: false }).limit(300);
  if (error) throw new Error('The background log could not be opened.');
  return (data ?? []).map((row): QueueLogLine => ({ id: row.id, at: row.created_at, step: row.step as QueueLogLine['step'], product: row.product, saved: row.saved, requests: row.requests, rateLimited: row.rate_limited, keysOff: row.keys_off, keysTotal: row.keys_total, waitSeconds: row.wait_seconds, durationMs: row.duration_ms, note: row.note }));
});

/** Owner-only: runs the next background step now instead of waiting for the next scheduled check. Key rests and the exclusive claim still apply. */
export const runBackgroundStepNow = createServerFn({ method: 'POST' }).middleware([requireOwner]).handler(async ({ context }) => {
  const control = await context.supabase.from('private_queue_control').select('enabled,lease_expires').eq('user_id', context.userId).maybeSingle();
  if (control.error) throw new Error('Background queue status could not be opened.');
  if (!control.data?.enabled) return { ran: false as const, message: 'The background run is paused. Press Resume first.' };
  if (control.data.lease_expires && Date.parse(control.data.lease_expires) > Date.now()) return { ran: false as const, message: 'A background step is already writing. Try again in a few seconds.' };
  const started = new Date().toISOString();
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { processBackgroundQueue } = await import('./background-queue.server');
  const due = await supabaseAdmin.from('private_queue_control').update({ next_at: started }).eq('user_id', context.userId).eq('enabled', true);
  if (due.error) throw new Error('The background run could not be started now.');
  const result = await processBackgroundQueue(supabaseAdmin);
  if (!result.processed) return { ran: false as const, message: 'Nothing was ready to write just now.' };
  const line = await context.supabase.from('private_queue_log').select('saved,requests,wait_seconds').eq('user_id', context.userId).gte('created_at', started).order('id', { ascending: false }).limit(1).maybeSingle();
  const row = line.data;
  if (!row) return { ran: true as const, message: 'Step finished. See the background log for details.' };
  if (!row.requests) return { ran: true as const, message: row.wait_seconds ? `Every key is resting. The next one is ready in about ${row.wait_seconds}s.` : 'No reviews were requested in this step. See the background log.' };
  return { ran: true as const, message: `Saved ${row.saved} of ${row.requests} reviews asked for in this step.` };
});
