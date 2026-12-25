import type { ReactNode } from 'react';
import type { Review } from '@/lib/reviews';
export function DraftEntry({ draft, children }: { draft: Review; children?: ReactNode }) {
  return <article className="draft-entry">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="draft-stars" aria-label={`${draft.rating} out of 5 stars`}>{'★'.repeat(Math.floor(draft.rating))}{draft.rating % 1 ? '½' : ''}</span>
      <span className="text-xs text-muted-foreground">AI-generated writing sample · Private</span>
    </div>
    {draft.heading && <h3 className="draft-title mt-6">{draft.heading}</h3>}
    <p className="draft-body mt-5 whitespace-pre-wrap">{draft.review}</p>
    <div className="mt-7 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0"><p className="text-xs uppercase break-words">Draft name: {draft.name}</p><p className="mt-2 text-xs text-muted-foreground break-words">{draft.product}</p></div>
      {children}
    </div>
  </article>;
}
