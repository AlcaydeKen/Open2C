import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '../../lib/utils';

interface SettingRowProps {
  label: ReactNode;
  description?: ReactNode;
  icon?: LucideIcon;
  children?: ReactNode;
  className?: string;
}

/** Dense horizontal setting row with a hairline divider. */
export function SettingRow({ label, description, icon: Icon, children, className }: SettingRowProps) {
  return (
    <div
      className={cx(
        'flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line px-4 py-2.5 last:border-b-0',
        className,
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
          {Icon ? <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-brand" /> : null}
          {label}
        </div>
        {description ? <p className="mt-0.5 text-xs leading-relaxed text-muted">{description}</p> : null}
      </div>
      {children ? (
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">{children}</div>
      ) : null}
    </div>
  );
}
