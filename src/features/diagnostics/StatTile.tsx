interface StatTileProps {
  label: string;
  value: string;
  stat: string;
}

export function StatTile({ label, value, stat }: StatTileProps) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
      <dt className="text-xs text-slate-400">{label}</dt>
      <dd data-stat={stat} className="mt-1 font-mono text-sm text-slate-100 sm:text-base">
        {value}
      </dd>
    </div>
  );
}
