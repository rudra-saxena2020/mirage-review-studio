import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Progress } from '@/components/ui/progress';

describe('background progress accessibility', () => {
  it('exposes the visible 30 percent value to assistive readers', () => {
    render(<Progress value={30} aria-label="Background progress: 12 of 40 drafts" />);
    expect(screen.getByRole('progressbar', { name: 'Background progress: 12 of 40 drafts' })).toHaveAttribute('aria-valuenow', '30');
  });
});
