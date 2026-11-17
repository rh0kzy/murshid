import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import React from 'react';

// Mock next-intl
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string) => {
    const map: Record<string, string> = { empty: 'No data', error: 'Something went wrong', retry: 'Retry', mask: 'Masked', reveal: 'Reveal' };
    return map[key] || key;
  },
}));

import { EmptyState, ErrorState, TableSkeleton, PhoneReveal } from '@/components/ui-helpers';

describe('main table UI states', () => {
  it('renders empty state', () => {
    render(<EmptyState message="No leads yet." />);
    expect(screen.getByText('No leads yet.')).toBeInTheDocument();
  });
  it('renders default empty state', () => {
    render(<EmptyState />);
    expect(screen.getByText('No data')).toBeInTheDocument();
  });
  it('renders error state with retry', () => {
    const onRetry = vi.fn();
    render(<ErrorState message="Boom" onRetry={onRetry} />);
    expect(screen.getByText('Boom')).toBeInTheDocument();
    screen.getByText('Retry').click();
    expect(onRetry).toHaveBeenCalled();
  });
  it('renders loading skeleton rows', () => {
    const { container } = render(<TableSkeleton rows={3} cols={4} />);
    // skeleton renders animated placeholders
    expect(container.querySelectorAll('.animate-pulse, [data-slot="skeleton"], .h-8').length).toBeGreaterThan(0);
  });
  it('masks phone by default and reveals on action', async () => {
    const { fireEvent } = await import('@testing-library/react');
    render(<PhoneReveal phone="+971501234567" />);
    expect(screen.queryByText('+971501234567')).not.toBeInTheDocument();
    const btn = screen.getByText('Reveal');
    fireEvent.click(btn);
    expect(await screen.findByText('+971501234567')).toBeInTheDocument();
  });
});
