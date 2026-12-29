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
        'rounded-xl border border-slate-800 bg-slate-900/60 p-5 shadow-sm',
        className,
      )}
    >
      {title ? <h2 className="mb-3 text-base font-semibold text-slate-100">{title}</h2> : null}
      <div className="text-sm leading-relaxed text-slate-300">{children}</div>
    </section>
  );
}
