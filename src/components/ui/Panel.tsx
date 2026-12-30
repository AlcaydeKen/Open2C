import type { ReactNode } from 'react';
import { cx } from '../../lib/utils';

interface PanelProps {
  title?: string;
  children: ReactNode;
  className?: string;
}

export function Panel({ title, children, className }: PanelProps) {
  return (
    <section
      className={cx(
        'rounded-2xl border border-line/80 bg-gradient-to-b from-surface/80 to-surface/40 p-5 shadow-panel',
        className,
      )}
    >
      {title ? (
        <h2 className="mb-4 flex items-center gap-2.5 text-[15px] font-semibold tracking-tight text-ink">
          <span aria-hidden="true" className="h-4 w-1 rounded-full bg-brand/80" />
          {title}
        </h2>
      ) : null}
      <div className="text-sm leading-relaxed text-ink">{children}</div>
    </section>
  );
}
