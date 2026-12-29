import { afterEach, describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { App } from './App';

afterEach(() => {
  window.location.hash = '';
});

describe('App shell', () => {
  it('renders the header, stock limit notice, and default page', () => {
    window.location.hash = '#/connection';
    render(<App />);

    expect(screen.getByRole('link', { name: 'Open2C home' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Connection', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('note')).toHaveTextContent('Read-only diagnostics.');
    expect(screen.getByRole('navigation', { name: 'Primary' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Support' }).length).toBeGreaterThan(0);
  });

  it('renders the support page with browser checks and limit tabs', () => {
    window.location.hash = '#/support';
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Support', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Browser checks' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Stock v1.09 limit' })).toBeInTheDocument();
  });
});
