import { Moon, Sun } from 'lucide-react';
import type { Theme } from '../../lib/theme';
import { cx } from '../../lib/utils';

interface ThemeToggleProps {
  theme: Theme;
  onToggle: () => void;
  compact?: boolean;
  className?: string;
}

export function ThemeToggle({ theme, onToggle, compact = false, className }: ThemeToggleProps) {
  const Icon = theme === 'dark' ? Moon : Sun;
  if (compact) {
    return (
      <button
        type="button"
        onClick={onToggle}
        aria-label="Toggle color theme"
        className={cx(
          'inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line bg-surface/70 text-muted transition-colors duration-150 hover:border-line-strong hover:text-ink',
          className,
        )}
      >
        <Icon aria-hidden="true" className="h-[18px] w-[18px]" />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label="Toggle color theme"
      className={cx(
        'flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-line bg-surface/60 px-3 py-2 text-xs font-medium text-muted transition-colors duration-150 hover:border-line-strong hover:text-ink',
        className,
      )}
    >
      <span className="flex items-center gap-2">
        <Icon aria-hidden="true" className="h-4 w-4" />
        {theme === 'dark' ? 'Dark mode' : 'Light mode'}
      </span>
      <span className="font-mono text-[10px] tracking-wide uppercase">
        {theme === 'dark' ? 'Use light' : 'Use dark'}
      </span>
    </button>
  );
}
