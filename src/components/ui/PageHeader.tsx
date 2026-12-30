interface PageHeaderProps {
  title: string;
  description: string;
  eyebrow?: string;
  phase?: string;
}

export function PageHeader({ title, description, eyebrow, phase }: PageHeaderProps) {
  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-2xl">
        {eyebrow ? (
          <p className="mb-2 text-[11px] font-semibold tracking-[0.2em] text-brand/90 uppercase">
            {eyebrow}
          </p>
        ) : null}
        <h1 className="text-3xl font-bold tracking-tight text-ink sm:text-4xl">{title}</h1>
        <p className="mt-3 text-base leading-relaxed text-muted">{description}</p>
      </div>
      {phase ? (
        <span className="rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-xs font-medium text-brand">
          {phase}
        </span>
      ) : null}
    </div>
  );
}
