import { z } from 'zod';

export const KEY_STATUSES = ['Rejected', 'Out of credit', 'Rate limited', 'Not responding', 'Other'] as const;

export const keyDiagnosisInput = z.object({
  provider: z.string().trim().max(60),
  status: z.enum(KEY_STATUSES),
  message: z.string().trim().min(1).max(2000),
});
export type KeyDiagnosisInput = z.infer<typeof keyDiagnosisInput>;

export const keyDiagnosisResult = z.object({ likely_cause: z.string().min(1), next_step: z.string().min(1) });

/** Second line of defence: the message should arrive sanitized, but nothing key-shaped may reach the model. */
export function redactSecrets(text: string) {
  return text
    .replace(/\b(Bearer|Basic)\s+[^\s"',]+/gi, '$1 [removed]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[removed]')
    .replace(/\b[A-Za-z]{2,10}[-_][\w-]{16,}/g, '[removed]')
    .replace(/\b(?=[A-Za-z0-9]*\d)(?=[A-Za-z0-9]*[A-Za-z])[A-Za-z0-9]{24,}\b/g, '[removed]');
}
