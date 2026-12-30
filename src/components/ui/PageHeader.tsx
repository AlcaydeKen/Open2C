interface PageHeaderProps {
  title: string;
  description: string;
  eyebrow?: string;
  phase?: string;
}

export function PageHeader({ title, description, eyebrow, phase }: PageHeaderProps) {
  return (
    <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-2xl">
        {eyebrow ? (
          <p className="mb-1.5 font-mono text-[11px] font-semibold tracking-[0.16em] text-brand uppercase">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-2xl font-bold tracking-[-0.03em] text-ink sm:text-[28px]">{title}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted">{description}</p>
      </div>
      {phase ? (
        <span className="rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-xs font-medium text-brand">
          {phase}
        </span>
      ) : null}
    </div>
  );
}
