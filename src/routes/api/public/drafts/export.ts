import { createFileRoute } from '@tanstack/react-router';
import { timingSafeEqual } from 'crypto';
import { z } from 'zod';

const querySchema = z.object({
  product: z.string().max(200).optional(),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
});

function keyMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const Route = createFileRoute('/api/public/drafts/export')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const apiKey = process.env['DRAFTS_API_KEY'];
        if (!apiKey) {
          return Response.json({ error: 'API not configured.' }, { status: 503 });
        }
        const auth = request.headers.get('authorization') ?? '';
        const provided = auth.startsWith('Bearer ') ? auth.slice(7) : '';
        if (!provided || !keyMatches(provided, apiKey)) {
          return Response.json({ error: 'Unauthorized.' }, { status: 401 });
        }

        const url = new URL(request.url);
        const parsed = querySchema.safeParse(Object.fromEntries(url.searchParams));
        if (!parsed.success) {
          return Response.json({ error: 'Invalid query parameters.' }, { status: 400 });
        }
        const { product, rating, limit, offset } = parsed.data;

        const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
        let query = supabaseAdmin
          .from('private_drafts')
          .select('id, product, brand, heading, body, draft_name, rating, model, provenance, created_at', { count: 'exact' })
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(offset, offset + limit - 1);
        if (product) query = query.ilike('product', `%${product.replace(/[\\%_]/g, '\\$&')}%`);
        if (rating) query = query.eq('rating', rating);

        const { data, count, error } = await query;
        if (error) {
          return Response.json({ error: 'Could not read drafts.' }, { status: 500 });
        }
        return Response.json({
          drafts: (data ?? []).map((r) => ({
            id: r.id,
            product: r.product,
            brand: r.brand,
            heading: r.heading,
            review: r.body,
            name: r.draft_name,
            rating: Number(r.rating),
            model: r.model,
            provenance: r.provenance,
            createdAt: r.created_at,
          })),
          total: count ?? 0,
          limit,
          offset,
        });
      },
    },
  },
});
