import { useOnboardStore } from '../../stores/onboardStore';

export function DiffPreview() {
  const diff = useOnboardStore((state) => state.diff);
  const phase = useOnboardStore((state) => state.phase);
  const prepareWrite = useOnboardStore((state) => state.prepareWrite);
  const openConfirm = useOnboardStore((state) => state.openConfirm);
  const writeReady = useOnboardStore((state) => state.writeReady);
  const backupReverified = useOnboardStore((state) => state.backupReverified);
  const backupMatchesBaseline = useOnboardStore((state) => state.backupMatchesBaseline);

  if (!diff) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted">
          Edit a profile name or trigger range, then prepare the change to see a byte-level diff.
          The preview never sends HID reports.
        </p>
        <button
          type="button"
          onClick={() => void prepareWrite()}
          disabled={!writeReady || phase === 'write' || phase === 'commit' || phase === 'verify'}
          className="inline-flex min-h-10 items-center justify-center rounded-xl border border-line bg-surface/40 px-4 py-2 text-sm font-medium text-ink transition duration-150 hover:border-line-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:text-muted"
        >
          Prepare write
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <dl className="grid gap-2 text-xs sm:grid-cols-2">
        <div className="rounded-xl border border-line/80 bg-canvas/50 p-3">
          <dt className="text-muted">Changed bytes</dt>
          <dd className="mt-1 font-mono text-base font-semibold text-ink tabular-nums">
            {diff.changedBytes}
          </dd>
        </div>
        <div className="rounded-xl border border-line/80 bg-canvas/50 p-3">
          <dt className="text-muted">Affected regions</dt>
          <dd className="mt-1 text-sm font-semibold text-ink">
            {diff.regions.length > 0
              ? diff.regions.map((region) => region.field).join(', ')
              : 'None'}
          </dd>
        </div>
        <div className="rounded-xl border border-line/80 bg-canvas/50 p-3 sm:col-span-2">
          <dt className="text-muted">Current SHA-256</dt>
          <dd className="mt-1 font-mono text-[11px] break-all text-ink">{diff.currentSha256}</dd>
        </div>
        <div className="rounded-xl border border-line/80 bg-canvas/50 p-3 sm:col-span-2">
          <dt className="text-muted">Proposed SHA-256</dt>
          <dd className="mt-1 font-mono text-[11px] break-all text-ink">{diff.proposedSha256}</dd>
        </div>
      </dl>

      {diff.protectedOffsets.length > 0 ? (
        <p role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger">
          This change touches {diff.protectedOffsets.length} protected byte(s). Writes are blocked.
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="w-full min-w-[560px] border-collapse text-left text-xs">
          <caption className="sr-only">Byte-level diff preview</caption>
          <thead className="bg-canvas/60 text-[11px] tracking-wide text-muted uppercase">
            <tr>
              <th scope="col" className="px-3 py-2 font-semibold">
                Offset
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                Field
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                Current
              </th>
              <th scope="col" className="px-3 py-2 font-semibold">
                Proposed
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line font-mono tabular-nums">
            {diff.rows.map((row) => (
              <tr key={`${row.offset}-${row.length}`}>
                <td className="px-3 py-1.5 text-muted">{row.offset}</td>
                <td className="px-3 py-1.5 font-sans text-ink">{row.field}</td>
                <td className="px-3 py-1.5 break-all text-ink">{row.currentHex}</td>
                <td className="px-3 py-1.5 break-all text-brand">{row.proposedHex}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {diff.truncatedRows ? (
        <p className="text-xs text-muted">
          Showing the first {diff.rows.length} changed groups. All changed bytes are still included
          in the write plan.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void prepareWrite()}
          disabled={phase === 'write' || phase === 'commit' || phase === 'verify'}
          className="inline-flex min-h-10 items-center justify-center rounded-xl border border-line bg-surface/40 px-4 py-2 text-sm font-medium text-ink transition duration-150 hover:border-line-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:text-muted"
        >
          Refresh diff
        </button>
        <button
          type="button"
          onClick={openConfirm}
          disabled={
            !writeReady ||
            diff.changedBytes === 0 ||
            diff.protectedOffsets.length > 0 ||
            !backupReverified ||
            !backupMatchesBaseline ||
            phase === 'write' ||
            phase === 'commit' ||
            phase === 'verify'
          }
          className="inline-flex min-h-10 items-center justify-center rounded-xl bg-brand-strong px-4 py-2 text-sm font-semibold text-accent-contrast shadow-button transition duration-150 hover:bg-brand-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted disabled:shadow-none disabled:active:scale-100"
        >
          Continue to confirmation
        </button>
      </div>
    </div>
  );
}
