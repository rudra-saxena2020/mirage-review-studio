import { createServerFn } from '@tanstack/react-start';
import { requireOwner } from './owner-access';
import { keyDiagnosisInput, type KeyDiagnosisInput } from './key-diagnosis';

/** Owner-only: explains a key failure from details the owner typed; saved keys are never read here. */
export const explainKeyProblem = createServerFn({ method: 'POST' }).middleware([requireOwner])
  .inputValidator((d: KeyDiagnosisInput) => keyDiagnosisInput.parse(d))
  .handler(async ({ data }) => {
    const { explainKeyIssue } = await import('./key-diagnosis.server');
    return explainKeyIssue(data);
  });
