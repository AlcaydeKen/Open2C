import { useRef, useState } from 'react';
import { CheckCircle2, Circle, Download, FileCheck2, RotateCcw } from 'lucide-react';
import { useOnboardStore } from '../../stores/onboardStore';

const primaryButtonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand-strong px-4 py-2 text-sm font-semibold text-accent-contrast shadow-button transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted disabled:shadow-none disabled:active:scale-100';
const secondaryButtonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line bg-surface/40 px-4 py-2 text-sm font-medium text-ink transition duration-150 ease-out hover:border-line-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';

function CheckItem({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-start gap-2 text-sm">
      {ok ? (
        <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-ok" />
      ) : (
        <Circle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
      )}
      <span className={ok ? 'text-ink' : 'text-muted'}>{label}</span>
    </li>
  );
}

export function BackupPanel() {
  const writeReady = useOnboardStore((state) => state.writeReady);
  const backup = useOnboardStore((state) => state.backup);
  const backupFilename = useOnboardStore((state) => state.backupFilename);
  const backupDownloaded = useOnboardStore((state) => state.backupDownloaded);
  const backupReverified = useOnboardStore((state) => state.backupReverified);
  const backupMatchesBaseline = useOnboardStore((state) => state.backupMatchesBaseline);
  const createBackup = useOnboardStore((state) => state.createBackup);
  const reverifyBackupText = useOnboardStore((state) => state.reverifyBackupText);
  const prepareRestore = useOnboardStore((state) => state.prepareRestore);
  const openConfirm = useOnboardStore((state) => state.openConfirm);
  const phase = useOnboardStore((state) => state.phase);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleFile(file: File | null | undefined) {
    setFileError(null);
    if (!file) {
      return;
    }
    try {
      if (file.size > 8 * 1024 * 1024 * 2) {
        setFileError('Backup file is too large.');
        return;
      }
      const text = await file.text();
      await reverifyBackupText(text);
    } catch {
      setFileError('Could not read the backup file.');
    }
  }

  async function handleRestore() {
    const prepared = await prepareRestore();
    if (prepared) {
      openConfirm();
    }
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        A full backup is mandatory. Download it first, then re-select that exact file to verify its
        SHA-256 and contents against the current controller record. Backups may contain unique
        device identifiers; they stay local on your device.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={primaryButtonClass}
          disabled={!writeReady}
          onClick={() => void createBackup()}
        >
          <Download aria-hidden="true" className="h-4 w-4" />
          Download full backup
        </button>
        {backup ? (
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={() => fileInputRef.current?.click()}
          >
            <FileCheck2 aria-hidden="true" className="h-4 w-4" />
            Re-select backup file
          </button>
        ) : null}
        {backup && backupReverified && backupMatchesBaseline ? (
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={!writeReady || phase === 'write' || phase === 'commit' || phase === 'verify'}
            onClick={() => void handleRestore()}
          >
            <RotateCcw aria-hidden="true" className="h-4 w-4" />
            Restore backup
          </button>
        ) : null}
      </div>

      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold tracking-wide text-muted uppercase">
          Re-select backup file
        </span>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          aria-label="Re-select backup file"
          className="block w-full cursor-pointer rounded-xl border border-line bg-canvas/60 px-3 py-2 text-sm text-ink file:mr-3 file:rounded-lg file:border-0 file:bg-brand-strong file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-accent-contrast"
          onChange={(event) => {
            void handleFile(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
      </label>

      {backup ? (
        <dl className="space-y-1 rounded-xl border border-line/80 bg-canvas/50 p-3 font-mono text-[11px] text-muted tabular-nums">
          <div className="flex flex-wrap gap-2">
            <dt className="font-semibold text-ink">File</dt>
            <dd className="break-all">{backupFilename ?? 'backup'}</dd>
          </div>
          <div className="flex flex-wrap gap-2">
            <dt className="font-semibold text-ink">SHA-256</dt>
            <dd className="break-all">{backup.sha256}</dd>
          </div>
        </dl>
      ) : null}

      {fileError ? (
        <p role="alert" className="text-sm text-danger">
          {fileError}
        </p>
      ) : null}

      <ul className="space-y-2 rounded-xl border border-line/80 bg-canvas/50 p-3">
        <CheckItem ok={backupDownloaded} label="Full backup downloaded and kept" />
        <CheckItem ok={backupReverified} label="Backup file re-selected and SHA-256 verified" />
        <CheckItem ok={backupMatchesBaseline} label="Backup matches the current controller record" />
      </ul>
    </div>
  );
}
