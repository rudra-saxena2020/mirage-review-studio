// @vitest-environment node
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), updateUserById: vi.fn(), upsert: vi.fn(), from: vi.fn() }));
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({ middleware() { return this; }, handler(fn: unknown) { return fn; } }),
}));
vi.mock('@tanstack/react-start/server', () => ({ getRequestUrl: () => new URL('https://app.example.test/auth') }));
vi.mock('@/integrations/supabase/auth-middleware', () => ({ requireSupabaseAuth: {} }));
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { auth: { admin: { updateUserById: mocks.updateUserById } }, from: mocks.from } }));
import { activateOwnerPin } from '@/lib/owner-pin.functions';

const activate = activateOwnerPin as unknown as (input: { context: { userId: string; supabase: { auth: { getUser: typeof mocks.getUser } } } }) => Promise<{ activated: boolean }>;
const context = { userId: 'owner-id', supabase: { auth: { getUser: mocks.getUser } } };

describe('secret-backed owner PIN activation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('OWNER_LOGIN_PIN', 'fixture-only-credential');
    mocks.from.mockReturnValue({ upsert: mocks.upsert });
    mocks.upsert.mockResolvedValue({ error: null });
    mocks.updateUserById.mockResolvedValue({ error: null });
  });
  afterEach(() => vi.unstubAllEnvs());

  it('activates the verified designated owner through Cloud Auth and its own owner role', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { email: 'officialmirage@gmail.com', email_confirmed_at: '2026-11-25T08:49:00Z' } }, error: null });
    expect(await activate({ context })).toEqual({ activated: true });
    expect(mocks.updateUserById).toHaveBeenCalledWith('owner-id', { password: 'fixture-only-credential' });
    expect(mocks.from).toHaveBeenCalledWith('user_roles');
    expect(mocks.upsert).toHaveBeenCalledWith({ user_id: 'owner-id', role: 'admin' }, { onConflict: 'user_id,role' });
  });
  it('never changes credentials or assigns roles to another verified account', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { email: 'other@example.com', email_confirmed_at: '2026-11-25T08:49:00Z' } }, error: null });
    await expect(activate({ context })).rejects.toThrow('Verify the designated owner email');
    expect(mocks.updateUserById).not.toHaveBeenCalled();
    expect(mocks.from).not.toHaveBeenCalled();
  });
  it('never activates an unverified designated owner', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { email: 'officialmirage@gmail.com' } }, error: null });
    await expect(activate({ context })).rejects.toThrow('Verify the designated owner email');
    expect(mocks.updateUserById).not.toHaveBeenCalled();
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
  it('does not grant access when credential activation fails', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { email: 'officialmirage@gmail.com', email_confirmed_at: '2026-11-25T08:49:00Z' } }, error: null });
    mocks.updateUserById.mockResolvedValue({ error: { message: 'Test failure' } });
    await expect(activate({ context })).rejects.toThrow('PIN activation could not be completed');
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});