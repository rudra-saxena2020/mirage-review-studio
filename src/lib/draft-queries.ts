import { queryOptions } from '@tanstack/react-query';
import { listDrafts, listDraftSessions, loadDraftWorkspace } from './drafts.functions';
export const workspaceQuery = queryOptions({ queryKey: ['private-workspace'], queryFn: () => loadDraftWorkspace() });
export const draftsQuery = (filters: { search: string; product: string; rating: number; page: number }) => queryOptions({ queryKey: ['private-drafts', filters], queryFn: () => listDrafts({ data: filters }), refetchInterval: 5000, refetchIntervalInBackground: false });
export const sessionsQuery = queryOptions({ queryKey: ['private-drafts', 'sessions'], queryFn: () => listDraftSessions(), refetchInterval: 5000, refetchIntervalInBackground: false });
