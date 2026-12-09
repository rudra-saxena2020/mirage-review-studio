import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';

export const Route = createFileRoute('/api/public/jobs/private-drafts')({
  server: { handlers: {
    POST: async ({ request }) => {
      const denied = await authenticateCronRequest(request);
      if (denied) return denied;
      const body = z.object({ kind: z.literal('private-drafts') }).strict().safeParse(await request.json().catch(() => null));
      if (!body.success) return new Response('Invalid job request', { status: 400 });
      const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
      const { processBackgroundQueue } = await import('@/lib/background-queue.server');
      // Await all processing: no detached promises or page-dependent timers.
      return Response.json(await processBackgroundQueue(supabaseAdmin), { headers: { 'Cache-Control': 'no-store' } });
    },
  } },
});