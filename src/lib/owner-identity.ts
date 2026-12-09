export const OWNER_EMAIL = 'officialmirage@gmail.com';

export function isVerifiedOwnerIdentity(user: { email?: string; email_confirmed_at?: string } | null) {
  return user?.email?.trim().toLowerCase() === OWNER_EMAIL && Boolean(user.email_confirmed_at);
}

export function isLoginPin(value: string) {
  return /^\d{6}$/.test(value);
}