import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ signInWithPassword: vi.fn(), getUser: vi.fn(), signOut: vi.fn() }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: mocks } }));
import { signInOwnerPin } from '@/lib/owner-login';

describe('PIN-only owner sign-in', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.signInWithPassword.mockResolvedValue({ error: null });
    mocks.getUser.mockResolvedValue({ data: { user: { email: 'officialmirage@gmail.com', email_confirmed_at: '2026-11-25T09:09:00Z' } }, error: null });
    mocks.signOut.mockResolvedValue({ error: null });
  });

  it('signs in only as officialmirage@gmail.com without an email supplied by the visitor', async () => {
    await expect(signInOwnerPin('135790')).resolves.toBeUndefined();
    expect(mocks.signInWithPassword).toHaveBeenCalledWith({ email: 'officialmirage@gmail.com', password: '135790' });
    expect(mocks.getUser).toHaveBeenCalledOnce();
    expect(mocks.signOut).not.toHaveBeenCalled();
  });

  it('rejects anything other than six numeric digits before requesting a session', async () => {
    for (const pin of ['', '12345', '1234567', '12a456', ' 135790']) await expect(signInOwnerPin(pin)).rejects.toThrow();
    expect(mocks.signInWithPassword).not.toHaveBeenCalled();
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it('does not accept a failed PIN authentication', async () => {
    mocks.signInWithPassword.mockResolvedValue({ error: { message: 'Invalid credentials' } });
    await expect(signInOwnerPin('135790')).rejects.toThrow();
    expect(mocks.getUser).not.toHaveBeenCalled();
  });

  it('removes a session for an unverified owner', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { email: 'officialmirage@gmail.com' } }, error: null });
    await expect(signInOwnerPin('135790')).rejects.toThrow();
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });

  it('removes a session for any other verified account', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: { email: 'other@example.com', email_confirmed_at: '2026-11-25T09:09:00Z' } }, error: null });
    await expect(signInOwnerPin('135790')).rejects.toThrow();
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });

  it('removes a session when fresh identity verification fails', async () => {
    mocks.getUser.mockResolvedValue({ data: { user: null }, error: { message: 'Expired session' } });
    await expect(signInOwnerPin('135790')).rejects.toThrow();
    expect(mocks.signOut).toHaveBeenCalledOnce();
  });
});