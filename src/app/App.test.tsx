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

  it('renders the public landing page at the root hash', () => {
    window.location.hash = '#/';
    render(<App />);

    expect(
      screen.getByRole('heading', { level: 1, name: /Browser-native diagnostics/ }),
    ).toBeInTheDocument();
    const launchLinks = screen.getAllByRole('link', { name: 'Launch Driver' });
    expect(launchLinks.length).toBeGreaterThan(0);
    expect(launchLinks[0]).toHaveAttribute('href', '#/connection');
    expect(screen.getAllByRole('link', { name: 'Supported Hardware' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('note')).toHaveTextContent('Read-only diagnostics.');
    expect(screen.getByRole('button', { name: 'Toggle color theme' })).toBeInTheDocument();
  });

  it('renders the support page with browser checks and limit tabs', () => {
    window.location.hash = '#/support';
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Support', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Browser checks' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Stock v1.09 limit' })).toBeInTheDocument();
  });

  it('renders the macros route from the sidebar', () => {
    window.location.hash = '#/macros';
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Macros', level: 1 })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Macros' }).length).toBeGreaterThan(0);
    expect(screen.getByRole('note')).toHaveTextContent('Read-only diagnostics.');
  });
});
