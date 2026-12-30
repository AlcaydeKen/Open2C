import { cx } from '../../lib/utils';

interface Open2CLogoProps {
  size?: number;
  tagline?: string;
  className?: string;
}

/** Platform brand mark: analog curve wave plus HID node, paired with the Open2C wordmark. */
export function Open2CLogo({ size = 36, tagline, className }: Open2CLogoProps) {
  return (
    <span className={cx('inline-flex items-center gap-2.5 text-ink', className)}>
      <svg
        aria-hidden="true"
        width={size}
        height={size}
        viewBox="0 0 32 32"
        fill="none"
        className="shrink-0 drop-shadow-[0_6px_14px_var(--cta-glow)]"
      >
        <rect x="1.5" y="1.5" width="29" height="29" rx="9" fill="var(--accent-primary)" />
        <path
          d="M6 21.5C10 21.5 10 10.5 14 10.5C16.5 10.5 17.5 14.5 19.5 14.5"
          stroke="var(--accent-contrast)"
          strokeWidth="2.3"
          strokeLinecap="round"
        />
        <path
          d="M19.5 14.5 22.2 10.8"
          stroke="var(--accent-contrast)"
          strokeWidth="2.3"
          strokeLinecap="round"
        />
        <circle cx="24" cy="10" r="2.6" fill="var(--accent-contrast)" />
        <circle cx="24" cy="10" r="1" fill="var(--accent-primary)" />
      </svg>
      <span className="flex flex-col leading-none">
        <span className="text-[19px] font-bold tracking-[-0.04em]">
          Open<span className="text-brand">2C</span>
        </span>
        {tagline ? (
          <span className="mt-1.5 text-[10px] font-semibold tracking-[0.22em] text-muted uppercase">
            {tagline}
          </span>
        ) : null}
      </span>
    </span>
  );
}
