import { describe, expect, it } from 'vitest';
import { keyDiagnosisInput, redactSecrets } from '@/lib/key-diagnosis';

describe('key problem explainer input', () => {
  it('removes key-shaped text before it can reach the model', () => {
    const out = redactSecrets('401 Invalid API Key gsk_abcDEF1234567890abcDEF12 with Authorization: Bearer abc.def-123');
    expect(out).not.toContain('gsk_abcDEF1234567890abcDEF12');
    expect(out).not.toContain('abc.def-123');
    expect(out).toContain('401 Invalid API Key');
  });
  it('keeps ordinary error wording intact', () => {
    const text = 'Rate limit reached for requests per day: Limit 14400, Used 14400. Try again in 6m0s.';
    expect(redactSecrets(text)).toBe(text);
  });
  it('requires a known status and an error message', () => {
    expect(keyDiagnosisInput.safeParse({ provider: '', status: 'Rejected', message: ' ' }).success).toBe(false);
    expect(keyDiagnosisInput.safeParse({ provider: '', status: 'Broken', message: 'x' }).success).toBe(false);
    expect(keyDiagnosisInput.safeParse({ provider: '', status: 'Rate limited', message: '429' }).success).toBe(true);
  });
});
