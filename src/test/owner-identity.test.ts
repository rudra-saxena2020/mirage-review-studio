import { describe, expect, it } from 'vitest';
import { isLoginPin, isVerifiedOwnerIdentity } from '@/lib/owner-identity';

describe('owner PIN access rules', () => {
  it('permits activation only for the designated verified owner email', () => {
    expect(isVerifiedOwnerIdentity({ email: 'officialmirage@gmail.com', email_confirmed_at: '2026-11-25T08:49:00Z' })).toBe(true);
    expect(isVerifiedOwnerIdentity({ email: ' OFFICIALMIRAGE@gmail.com ', email_confirmed_at: '2026-11-25T08:49:00Z' })).toBe(true);
  });
  it('denies activation for an unverified owner account', () => {
    expect(isVerifiedOwnerIdentity({ email: 'officialmirage@gmail.com' })).toBe(false);
    expect(isVerifiedOwnerIdentity({ email: 'officialmirage@gmail.com', email_confirmed_at: '' })).toBe(false);
  });
  it('does not grant owner access to another verified account or a missing session', () => {
    expect(isVerifiedOwnerIdentity({ email: 'other@example.com', email_confirmed_at: '2026-11-25T08:49:00Z' })).toBe(false);
    expect(isVerifiedOwnerIdentity(null)).toBe(false);
  });
  it('accepts only a six-digit PIN without exposing the configured credential', () => {
    expect(isLoginPin('135790')).toBe(true);
    for (const value of ['12345', '1234567', '12a456', ' 135790', '']) expect(isLoginPin(value)).toBe(false);
  });
});