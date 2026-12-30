import type { LucideIcon } from 'lucide-react';
import { cx } from '../../lib/utils';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: LucideIcon;
  disabled?: boolean;
}

interface SegmentedPillsProps<T extends string> {
  name: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  className?: string;
}

/** Segmented pill selector. Native radio inputs keep keyboard and test semantics. */
export function SegmentedPills<T extends string>({
  name,
  value,
  options,
  onChange,
  ariaLabel,
  size = 'md',
  className,
}: SegmentedPillsProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cx(
        'inline-flex flex-wrap items-center gap-0.5 rounded-xl border border-line bg-canvas/70 p-0.5',
        className,
      )}
    >
      {options.map((option) => {
        const Icon = option.icon;
        const selected = option.value === value;
        return (
          <label
            key={option.value}
            className={cx(
              'relative inline-flex cursor-pointer items-center gap-1.5 rounded-[10px] font-semibold whitespace-nowrap transition-colors duration-150 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand',
              size === 'sm' ? 'min-h-7 px-2 py-0.5 text-[11px]' : 'min-h-8 px-2.5 py-1 text-xs',
              selected
                ? 'bg-brand-strong text-accent-contrast shadow-button'
                : 'text-muted hover:bg-elevated/70 hover:text-ink',
              option.disabled ? 'cursor-not-allowed opacity-45 hover:bg-transparent' : null,
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={selected}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
              className="absolute inset-0 cursor-pointer opacity-0 disabled:cursor-not-allowed"
            />
            {Icon ? (
              <Icon
                aria-hidden="true"
                className={size === 'sm' ? 'h-3.5 w-3.5 shrink-0' : 'h-4 w-4 shrink-0'}
              />
            ) : null}
            {option.label}
          </label>
        );
      })}
    </div>
  );
}
