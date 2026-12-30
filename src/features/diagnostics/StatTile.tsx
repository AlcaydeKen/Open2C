interface StatTileProps {
  label: string;
  value: string;
  stat: string;
}

export function StatTile({ label, value, stat }: StatTileProps) {
  return (
    <div className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2.5 shadow-inset">
      <dt className="text-[11px] font-medium tracking-wider text-muted uppercase">{label}</dt>
      <dd data-stat={stat} className="mt-1.5 font-mono text-base text-ink tabular-nums sm:text-lg">
        {value}
      </dd>
    </div>
  );
}
