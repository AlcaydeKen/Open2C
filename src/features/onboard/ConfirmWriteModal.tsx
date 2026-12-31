import { useEffect, useRef } from 'react';
import {
  canConfirmWrite,
  CONFIRM_WORD,
  useOnboardStore,
} from '../../stores/onboardStore';

const secondaryButtonClass =
  'inline-flex min-h-10 items-center justify-center rounded-xl border border-line bg-surface/40 px-4 py-2 text-sm font-medium text-ink transition duration-150 hover:border-line-strong active:scale-[0.98]';
const dangerButtonClass =
  'inline-flex min-h-10 items-center justify-center rounded-xl bg-danger px-4 py-2 text-sm font-semibold text-white shadow-button transition duration-150 hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted disabled:shadow-none disabled:active:scale-100';

export function ConfirmWriteModal() {
  const open = useOnboardStore((state) => state.confirmOpen);
  const confirm = useOnboardStore((state) => state.confirm);
  const pendingAction = useOnboardStore((state) => state.pendingAction);
  const diff = useOnboardStore((state) => state.diff);
  const phase = useOnboardStore((state) => state.phase);
  const setConfirm = useOnboardStore((state) => state.setConfirm);
  const closeConfirm = useOnboardStore((state) => state.closeConfirm);
  const executePending = useOnboardStore((state) => state.executePending);
  const dialogRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = dialogRef.current?.querySelector<HTMLElement>(
      'input, button, [href], select, textarea',
    );
    first?.focus();
    return () => {
      previousFocus.current?.focus();
    };
  }, [open]);

  if (!open) {
    return null;
  }

  const isRestore = pendingAction === 'restore';
  const busy = phase === 'write' || phase === 'read-back' || phase === 'commit' || phase === 'verify';
  const valid = canConfirmWrite(confirm);

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (!busy) {
        closeConfirm();
      }
      return;
    }
    if (event.key !== 'Tab') {
      return;
    }
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
      'input:not([disabled]), button:not([disabled]), [href], select, textarea',
    );
    if (!focusable || focusable.length === 0) {
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onKeyDown={handleKeyDown}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-write-title"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-surface p-5 shadow-hero"
      >
        <h2 id="confirm-write-title" className="text-lg font-bold tracking-tight text-ink">
          {isRestore ? 'Confirm restore from backup' : 'Confirm onboard write'}
        </h2>
        <p className="mt-2 text-sm text-muted">
          {isRestore
            ? 'This restores the saved backup to the controller. The same guarded flow, confirmation, and read-back apply.'
            : 'This sends settings to your controller. Review every change before you continue.'}
        </p>

        {diff ? (
          <dl className="mt-3 grid grid-cols-2 gap-2 rounded-xl border border-line/80 bg-canvas/50 p-3 text-xs">
            <div>
              <dt className="text-muted">Changed bytes</dt>
              <dd className="mt-1 font-mono text-sm font-semibold text-ink tabular-nums">
                {diff.changedBytes}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Affected regions</dt>
              <dd className="mt-1 text-sm font-semibold text-ink">
                {diff.regions.map((region) => region.field).join(', ') || 'None'}
              </dd>
            </div>
            <div className="col-span-2">
              <dt className="text-muted">Proposed SHA-256</dt>
              <dd className="mt-1 font-mono text-[11px] break-all text-ink">
                {diff.proposedSha256}
              </dd>
            </div>
          </dl>
        ) : null}

        <div className="mt-4 space-y-2.5">
          <label className="flex items-start gap-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={confirm.saved}
              onChange={(event) => setConfirm({ saved: event.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-line"
            />
            I saved and verified the backup
          </label>
          <label className="flex items-start gap-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={confirm.changes}
              onChange={(event) => setConfirm({ changes: event.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-line"
            />
            This changes hardware settings
          </label>
          <label className="flex items-start gap-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={confirm.risk}
              onChange={(event) => setConfirm({ risk: event.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-line"
            />
            I understand the warranty and online-game risk
          </label>
        </div>

        <label className="mt-4 block">
          <span className="mb-1.5 block text-xs font-semibold tracking-wide text-muted uppercase">
            Type {CONFIRM_WORD} to confirm
          </span>
          <input
            type="text"
            value={confirm.typed}
            onChange={(event) => setConfirm({ typed: event.target.value })}
            aria-label={`Type ${CONFIRM_WORD} to confirm`}
            placeholder={CONFIRM_WORD}
            autoComplete="off"
            className="h-10 w-full rounded-xl border border-line bg-canvas/70 px-3 font-mono text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none"
          />
        </label>

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" className={secondaryButtonClass} disabled={busy} onClick={closeConfirm}>
            Cancel
          </button>
          <button
            type="button"
            className={dangerButtonClass}
            disabled={!valid || busy}
            onClick={() => void executePending()}
          >
            {isRestore ? 'Restore backup' : 'Write to controller'}
          </button>
        </div>
      </div>
    </div>
  );
}
