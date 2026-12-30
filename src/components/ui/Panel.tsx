import type { ReactNode } from 'react';
import { cx } from '../../lib/utils';

interface PanelProps {
  title?: string;
  children: ReactNode;
  className?: string;
  flush?: boolean;
}

export function Panel({ title, children, className, flush = false }: PanelProps) {
  return (
    <section
      className={cx(
        'overflow-hidden rounded-2xl border border-line bg-surface shadow-panel',
        className,
      )}
    >
      {title ? (
        <h2 className="flex items-center gap-2.5 border-b border-line px-4 py-3 text-sm font-semibold tracking-tight text-ink">
          <span aria-hidden="true" className="h-3.5 w-1 rounded-full bg-brand" />
          {title}
        </h2>
      ) : null}
      <div className={cx(flush ? '' : 'p-4', 'text-sm leading-relaxed text-ink')}>{children}</div>
    </section>
  );
}
