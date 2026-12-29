interface PageHeaderProps {
  title: string;
  description: string;
  phase?: string;
}

export function PageHeader({ title, description, phase }: PageHeaderProps) {
  return (
    <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
          {title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">{description}</p>
      </div>
      {phase ? (
        <span className="rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1 text-xs font-medium text-teal-300">
          {phase}
        </span>
      ) : null}
    </div>
  );
}
