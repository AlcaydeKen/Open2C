import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleAlert,
  Download,
  LoaderCircle,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Usb,
} from 'lucide-react';
import {
  buildBootloaderEntryGuide,
  defaultBootloaderManifest,
  evaluateBootloaderDetection,
  type EntryStepStatus,
} from '../../device/manifests/bootloader';
import {
  evaluateRecoveryRestoreGate,
  MAX_RECOVERY_BACKUP_FILE_BYTES,
} from '../../device/onboard/backupValidation';
import { cx } from '../../lib/utils';
import { useConnectionStore } from '../../stores/connectionStore';
import { useManifestsStore } from '../../stores/manifestsStore';
import { useRecoveryStore } from '../../stores/recoveryStore';

const primaryButtonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-brand/40 bg-brand/15 px-4 py-2 text-sm font-semibold text-ink transition duration-150 ease-out hover:border-brand active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:bg-surface/40 disabled:text-muted disabled:active:scale-100';
const secondaryButtonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line bg-surface/40 px-4 py-2 text-sm font-medium text-ink transition duration-150 ease-out hover:border-line-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';

const stepStatusLabel: Record<EntryStepStatus, string> = {
  done: 'Done',
  current: 'Current step',
  pending: 'Pending',
};

function StepStatusIcon({ status }: { status: EntryStepStatus }) {
  if (status === 'done') {
    return <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-ok" />;
  }
  if (status === 'current') {
    return <Circle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand" />;
  }
  return <Circle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-muted" />;
}

export function BootloaderRecoveryPanel() {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const connectedDevices = useConnectionStore((state) => state.connectedDevices);
  const connectionDevice = useConnectionStore((state) => state.device);
  const connectionStatus = useConnectionStore((state) => state.status);
  const connectionError = useConnectionStore((state) => state.error);
  const probes = useConnectionStore((state) => state.probes);
  const dualsenseFirmware = useConnectionStore((state) => state.dualsenseFirmware);
  const connectBootloader = useConnectionStore((state) => state.connectBootloader);
  const builtin = useManifestsStore((state) => state.builtin);

  const guideStep = useRecoveryStore((state) => state.guideStep);
  const validation = useRecoveryStore((state) => state.validation);
  const restoreConfirmed = useRecoveryStore((state) => state.restoreConfirmed);
  const notice = useRecoveryStore((state) => state.notice);
  const recoveryError = useRecoveryStore((state) => state.error);
  const nextStep = useRecoveryStore((state) => state.nextStep);
  const previousStep = useRecoveryStore((state) => state.previousStep);
  const resetGuide = useRecoveryStore((state) => state.resetGuide);
  const validateBackupText = useRecoveryStore((state) => state.validateBackupText);
  const setRestoreConfirmed = useRecoveryStore((state) => state.setRestoreConfirmed);
  const restoreVerifiedBackup = useRecoveryStore((state) => state.restoreVerifiedBackup);
  const exportRecoveryReceipt = useRecoveryStore((state) => state.exportRecoveryReceipt);
  const downloadBaselineBackup = useRecoveryStore((state) => state.downloadBaselineBackup);

  const detection = useMemo(
    () => evaluateBootloaderDetection(connectedDevices, builtin),
    [connectedDevices, builtin],
  );
  const bootloaderManifest = detection.manifest?.bootloader
    ? detection.manifest
    : defaultBootloaderManifest(builtin);
  const showModelSteps =
    detection.status !== 'normal' || detection.entryVerified || detection.manifest?.bootloader;
  const steps = buildBootloaderEntryGuide(
    bootloaderManifest,
    guideStep,
    detection.status === 'bootloader',
  );
  const bootloaderDetected = detection.status === 'bootloader';

  const restoreGate = bootloaderManifest
    ? evaluateRecoveryRestoreGate({
        manifest: bootloaderManifest,
        backupValidated: Boolean(validation?.ok),
        bootloaderDetected,
        confirmed: restoreConfirmed,
      })
    : { available: false, reasons: ['No manifest declares a bootloader.'] };
  const restoreProtocolVerified = bootloaderManifest?.bootloader?.restoreProtocolVerified === true;
  const connectedDevice = connectionDevice && connectedDevices.length > 0 ? connectionDevice : null;

  const handleDownloadBaseline = () => {
    if (!bootloaderManifest) {
      return;
    }
    setFileError(null);
    void downloadBaselineBackup({
      manifest: bootloaderManifest,
      connection: connectedDevice
        ? {
            vendorId: connectedDevice.vendorId,
            productId: connectedDevice.productId,
            productName: connectedDevice.productName,
            firmwareLabel: probes?.identify.firmwareLabel ?? dualsenseFirmware ?? null,
            transport: bootloaderDetected ? 'bootloader' : 'usb',
          }
        : null,
      probes: probes ?? null,
    });
  };

  const handleConnectBootloader = () => {
    setFileError(null);
    void connectBootloader();
  };

  const handleBackupFile = async (event: ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !bootloaderManifest) {
      return;
    }
    if (file.size > MAX_RECOVERY_BACKUP_FILE_BYTES) {
      setFileError('Backup file is larger than 2 MiB.');
      return;
    }
    try {
      const text = await file.text();
      await validateBackupText(text, bootloaderManifest, { filename: file.name });
    } catch (error) {
      setFileError(
        error instanceof Error ? error.message : 'The backup file could not be read.',
      );
    }
  };

  const statusTone =
    detection.status === 'bootloader'
      ? 'border-ok/30 bg-ok/10 text-ok'
      : detection.status === 'normal'
        ? 'border-brand/25 bg-brand/10 text-brand'
        : 'border-line bg-canvas/50 text-muted';

  return (
    <div className="space-y-5">
      <section aria-label="Bootloader detection" className="space-y-3">
        <p
          role="status"
          aria-live="polite"
          data-bootloader-status={detection.status}
          className={cx(
            'flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm',
            statusTone,
          )}
        >
          {detection.status === 'bootloader' ? (
            <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <Usb aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span>{detection.message}</span>
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={primaryButtonClass}
            disabled={connectionStatus === 'requesting'}
            onClick={handleConnectBootloader}
          >
            {connectionStatus === 'requesting' ? (
              <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Usb aria-hidden="true" className="h-4 w-4" />
            )}
            Connect Bootloader Device
          </button>
          <span className="text-xs text-muted">
            Pre-filtered to declared bootloader devices (2DC8:3208, page 0x008C).
          </span>
        </div>
        {connectionError && connectionStatus === 'error' ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
          >
            <ShieldAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{connectionError}</span>
          </p>
        ) : null}
      </section>

      <section aria-labelledby="bootloader-entry-heading" className="space-y-2">
        <h3 id="bootloader-entry-heading" className="text-sm font-semibold text-ink">
          Bootloader entry wizard
        </h3>
        {showModelSteps && steps.length > 0 ? (
          <>
            <p className="text-xs text-muted">
              {bootloaderManifest?.name} steps. Follow them in order. The status above updates
              automatically when the bootloader device appears.
            </p>
            <ol className="space-y-2">
              {steps.map((step) => (
                <li
                  key={step.index}
                  aria-current={step.status === 'current' ? 'step' : undefined}
                  data-step-status={step.status}
                  className={cx(
                    'rounded-xl border p-3',
                    step.status === 'current'
                      ? 'border-brand/40 bg-brand/10'
                      : 'border-line/80 bg-canvas/50',
                  )}
                >
                  <div className="flex items-start gap-2">
                    <StepStatusIcon status={step.status} />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-ink">
                        {step.index + 1}. {step.label}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">{step.detail}</p>
                      <p className="mt-1 text-[11px] text-muted">
                        {stepStatusLabel[step.status]}
                        {step.holdMs !== undefined
                          ? ` · Hold for ${(step.holdMs / 1000).toFixed(0)} seconds`
                          : ''}
                      </p>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={bootloaderDetected || guideStep === 0}
                onClick={previousStep}
              >
                <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                Previous step
              </button>
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={bootloaderDetected || guideStep >= steps.length - 1}
                onClick={() => nextStep(steps.length)}
              >
                Next step
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </button>
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={bootloaderDetected || guideStep === 0}
                onClick={resetGuide}
              >
                <RotateCcw aria-hidden="true" className="h-4 w-4" />
                Reset steps
              </button>
            </div>
            {bootloaderDetected ? (
              <p className="text-xs text-ok">
                Bootloader detected. Entry steps are complete.
              </p>
            ) : null}
          </>
        ) : (
          <p className="rounded-xl border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">
            {detection.manifest
              ? `Bootloader entry for ${detection.manifest.name} is unverified. No guessed combination is shown.`
              : 'Bootloader entry for this model is unverified. No guessed combination is shown.'}
          </p>
        )}
      </section>

      <section aria-labelledby="bootloader-backup-heading" className="space-y-3">
        <h3 id="bootloader-backup-heading" className="text-sm font-semibold text-ink">
          Backup verification and guided recovery
        </h3>
        {bootloaderManifest?.bootloader?.display?.protocolSummary ? (
          <p className="text-xs text-muted">
            {bootloaderManifest.bootloader.display.protocolSummary}
          </p>
        ) : null}
        <p className="text-xs text-muted">
          Validate a user-selected stock backup file. Checks SHA-256 and the manifest model
          match. Max 2 MiB. No HID command is sent during validation.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            id="recovery-backup-input"
            type="file"
            accept=".json,application/json"
            onChange={(event) => void handleBackupFile(event)}
            className="sr-only"
          />
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={!bootloaderManifest}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload aria-hidden="true" className="h-4 w-4" />
            Validate backup file
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={!bootloaderManifest}
            onClick={handleDownloadBaseline}
          >
            <Download aria-hidden="true" className="h-4 w-4" />
            Download baseline backup
          </button>
          <span className="text-xs text-muted">
            {validation?.filename ? `Selected file: ${validation.filename}` : 'No backup file validated yet.'}
          </span>
        </div>
        <p className="text-xs text-muted">
          Download baseline backup creates a baseline configuration and probe snapshot from the
          selected model manifest, connected device metadata, and probe summary. It is not raw
          flash firmware bytes. Re-upload it to check SHA-256 and export a recovery receipt.
        </p>

        {fileError ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
          >
            <ShieldAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{fileError}</span>
          </p>
        ) : null}
        {validation?.ok ? (
          <div
            role="status"
            className="rounded-xl border border-ok/30 bg-ok/10 px-3 py-2 text-xs text-ok"
          >
            <p className="flex items-start gap-2">
              <ShieldCheck aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{validation.message}</span>
            </p>
            {validation.sha256 ? (
              <p className="mt-1 font-mono text-[11px] break-all text-muted">
                SHA-256 {validation.sha256}
              </p>
            ) : null}
          </div>
        ) : validation ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
          >
            <CircleAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{validation.message}</span>
          </p>
        ) : null}

        {restoreProtocolVerified ? (
          <div className="space-y-2 rounded-xl border border-line/80 bg-canvas/50 p-3">
            <p className="text-xs text-ink">
              Verified in-browser restore is declared for this model. It writes the validated
              backup image and reads back every byte before commit.
            </p>
            <label className="flex items-start gap-2 text-xs text-ink">
              <input
                type="checkbox"
                checked={restoreConfirmed}
                onChange={(event) => setRestoreConfirmed(event.target.checked)}
                className="mt-0.5 h-3.5 w-3.5"
              />
              <span>I confirm restoring the validated stock backup to this controller.</span>
            </label>
            <button
              type="button"
              className={primaryButtonClass}
              disabled={!restoreGate.available}
              onClick={() =>
                void restoreVerifiedBackup({
                  manifest: bootloaderManifest,
                  bootloaderDetected,
                  transport: null,
                  currentRecord: null,
                })
              }
            >
              <ShieldCheck aria-hidden="true" className="h-4 w-4" />
              Restore stock backup
            </button>
            {!restoreGate.available ? (
              <p className="text-[11px] text-muted">{restoreGate.reasons.join(' ')}</p>
            ) : null}
          </div>
        ) : (
          <p className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2 text-xs text-muted">
            Restore stock firmware action is unavailable until the bootloader write path is
            verified. Open2C never sends unknown bootloader commands, erase, or program commands.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={!validation?.ok || !bootloaderManifest}
            onClick={() => bootloaderManifest && exportRecoveryReceipt(bootloaderManifest)}
          >
            <Download aria-hidden="true" className="h-4 w-4" />
            Export recovery checklist &amp; checksum receipt
          </button>
          <span className="text-xs text-muted">
            Exports the checklist, backup SHA-256, and model match result. No firmware bytes are
            included.
          </span>
        </div>

        {bootloaderManifest?.bootloader?.display?.recoveryNotes?.length ? (
          <div>
            <p className="text-xs font-semibold text-ink">Documented external recovery steps</p>
            <ul className="mt-1 space-y-1 text-xs text-muted">
              {bootloaderManifest.bootloader.display.recoveryNotes.map((note) => (
                <li key={note} className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand"
                  />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>

      {recoveryError ? (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
        >
          <ShieldAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{recoveryError}</span>
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="rounded-xl border border-brand/25 bg-brand/10 px-3 py-2 text-xs text-brand"
        >
          {notice}
        </p>
      ) : null}
    </div>
  );
}
