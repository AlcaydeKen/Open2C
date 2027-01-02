import { useEffect } from 'react';
import { CheckCircle2, CircleAlert, LoaderCircle, ShieldCheck, Unlock } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import { WRITE_PHASE_LABELS } from '../../device/onboard/types';
import { cx } from '../../lib/utils';
import { useConnectionStore } from '../../stores/connectionStore';
import { useOnboardStore } from '../../stores/onboardStore';
import { BackupPanel } from './BackupPanel';
import { BootloaderRecoveryPanel } from './BootloaderRecoveryPanel';
import { ConfirmWriteModal } from './ConfirmWriteModal';
import { DeviceSwitcher } from './DeviceSwitcher';
import { DiffPreview } from './DiffPreview';
import { FirmwareFlasherPanel } from './FirmwareFlasherPanel';
import { ProbeWizard } from './ProbeWizard';
import { ReadinessChecklist } from './ReadinessChecklist';
import { UnlockWorkflow } from './UnlockWorkflow';

const secondaryButtonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line bg-surface/40 px-4 py-2 text-sm font-medium text-ink transition duration-150 ease-out hover:border-line-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';
const numberInputClass =
  'w-20 rounded-md border border-line bg-canvas px-2 py-1.5 font-mono text-sm text-ink transition-colors duration-150 focus:border-brand focus:outline-none disabled:cursor-not-allowed disabled:text-muted';

function parseRangeValue(raw: string): number {
  if (raw.trim() === '') {
    return Number.NaN;
  }
  return Number(raw);
}

export function OnboardWriterPage() {
  const connectionStatus = useConnectionStore((state) => state.status);
  const connectionDevice = useConnectionStore((state) => state.device);
  const activeDeviceKey = useConnectionStore((state) => state.activeDeviceKey);
  const syncConnection = useOnboardStore((state) => state.syncConnection);
  const endSession = useOnboardStore((state) => state.endSession);

  const initialized = useOnboardStore((state) => state.initialized);
  const driverId = useOnboardStore((state) => state.driverId);
  const controllerName = useOnboardStore((state) => state.controllerName);
  const firmwareLabel = useOnboardStore((state) => state.firmwareLabel);
  const writeReady = useOnboardStore((state) => state.writeReady);
  const writeReason = useOnboardStore((state) => state.writeReason);
  const hasRecord = useOnboardStore((state) => state.hasRecord);
  const slots = useOnboardStore((state) => state.slots);
  const phase = useOnboardStore((state) => state.phase);
  const error = useOnboardStore((state) => state.error);
  const status = useOnboardStore((state) => state.status);
  const outcome = useOnboardStore((state) => state.outcome);
  const operations = useOnboardStore((state) => state.operations);
  const updateSlot = useOnboardStore((state) => state.updateSlot);
  const cancelWrite = useOnboardStore((state) => state.cancelWrite);
  const clearError = useOnboardStore((state) => state.clearError);

  useEffect(() => {
    void syncConnection();
  }, [connectionStatus, connectionDevice, syncConnection]);

  useEffect(() => {
    return () => {
      void endSession();
    };
  }, [endSession]);

  const busy = phase === 'write' || phase === 'read-back' || phase === 'commit' || phase === 'verify';
  const canCancel = phase === 'write' || phase === 'read-back' || phase === 'read';

  return (
    <div>
      <PageHeader
        eyebrow="Studio / Guarded onboard"
        title="Onboard writer"
        description="Review connected controller status, edit allowlisted profile and trigger fields, and run guarded writes with a full backup, SHA-256 verification, byte diff, explicit confirmation, and read-back."
      />

      {error ? (
        <p
          role="alert"
          className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-danger/30 bg-danger/10 px-4 py-2.5 text-sm text-danger"
        >
          <span className="flex items-start gap-2">
            <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={clearError} className="text-xs font-semibold underline">
            Dismiss
          </button>
        </p>
      ) : null}

      {status ? (
        <p
          role="status"
          className="mb-4 rounded-xl border border-brand/25 bg-brand/10 px-4 py-2.5 text-sm text-brand"
        >
          {status}
        </p>
      ) : null}

      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <DeviceSwitcher />
        <ReadinessChecklist />
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <Panel title="Connected device">
            {initialized && driverId ? (
              <div className="space-y-3">
                <dl className="grid gap-2 text-sm sm:grid-cols-3">
                  <div className="rounded-xl border border-line/80 bg-canvas/50 p-3">
                    <dt className="text-[11px] tracking-wider text-muted uppercase">Controller</dt>
                    <dd className="mt-1 font-semibold text-ink">{controllerName ?? 'Controller'}</dd>
                  </div>
                  <div className="rounded-xl border border-line/80 bg-canvas/50 p-3">
                    <dt className="text-[11px] tracking-wider text-muted uppercase">Driver</dt>
                    <dd className="mt-1 font-mono text-xs text-ink">{driverId}</dd>
                  </div>
                  <div className="rounded-xl border border-line/80 bg-canvas/50 p-3">
                    <dt className="text-[11px] tracking-wider text-muted uppercase">Firmware</dt>
                    <dd className="mt-1 font-mono text-xs text-ink">{firmwareLabel ?? 'Unknown'}</dd>
                  </div>
                </dl>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={cx(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold',
                      writeReady
                        ? 'border-ok/30 bg-ok/10 text-ok'
                        : 'border-warn/30 bg-warn/10 text-warn',
                    )}
                  >
                    <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
                    {writeReady ? 'Onboard Read/Write ready (mock verified)' : 'Onboard Read/Write locked'}
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas/70 px-2.5 py-1 font-semibold text-ink">
                    <LoaderCircle
                      aria-hidden="true"
                      className={cx('h-3.5 w-3.5', busy ? 'animate-spin' : 'hidden')}
                    />
                    {WRITE_PHASE_LABELS[phase]}
                  </span>
                </div>
                {!writeReady && writeReason ? (
                  <p className="rounded-xl border border-warn/30 bg-warn/10 px-3 py-2.5 text-sm text-warn">
                    {writeReason}
                  </p>
                ) : null}
                {writeReady ? (
                  <p className="text-xs text-muted">
                    Writes remain disabled on real hardware until G1 and G2 pass. The mock flow is
                    for tests only.
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-muted">
                {writeReason ?? 'Connect a controller to view onboard tools.'}
              </p>
            )}
          </Panel>

          <Panel title="Profile slots">
            {writeReady && hasRecord && slots && slots.length === 3 ? (
              <div className="space-y-3">
                {slots.map((slot) => (
                  <fieldset
                    key={slot.index}
                    className="rounded-xl border border-line/80 bg-canvas/50 p-3"
                  >
                    <legend className="px-1 text-xs font-semibold tracking-wide text-muted uppercase">
                      Slot {slot.index + 1}
                    </legend>
                    <div className="mt-2 grid gap-3">
                      <label className="block">
                        <span className="mb-1 block text-xs text-muted">Profile name</span>
                        <input
                          type="text"
                          value={slot.name}
                          maxLength={16}
                          disabled={busy}
                          aria-label={`Slot ${slot.index + 1} profile name`}
                          onChange={(event) =>
                            updateSlot(slot.index, { name: event.target.value })
                          }
                          className="h-9 w-full rounded-md border border-line bg-canvas px-2.5 text-sm text-ink focus:border-brand focus:outline-none disabled:cursor-not-allowed disabled:text-muted"
                        />
                      </label>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                        <label className="block">
                          <span className="mb-1 block text-[11px] text-muted">Left start</span>
                          <input
                            type="number"
                            min={0}
                            max={255}
                            value={Number.isFinite(slot.leftStart) ? slot.leftStart : ''}
                            disabled={busy}
                            aria-label={`Slot ${slot.index + 1} left trigger start`}
                            onChange={(event) =>
                              updateSlot(slot.index, {
                                leftStart: parseRangeValue(event.target.value),
                              })
                            }
                            className={numberInputClass}
                          />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[11px] text-muted">Left end</span>
                          <input
                            type="number"
                            min={0}
                            max={255}
                            value={Number.isFinite(slot.leftEnd) ? slot.leftEnd : ''}
                            disabled={busy}
                            aria-label={`Slot ${slot.index + 1} left trigger end`}
                            onChange={(event) =>
                              updateSlot(slot.index, {
                                leftEnd: parseRangeValue(event.target.value),
                              })
                            }
                            className={numberInputClass}
                          />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[11px] text-muted">Right start</span>
                          <input
                            type="number"
                            min={0}
                            max={255}
                            value={Number.isFinite(slot.rightStart) ? slot.rightStart : ''}
                            disabled={busy}
                            aria-label={`Slot ${slot.index + 1} right trigger start`}
                            onChange={(event) =>
                              updateSlot(slot.index, {
                                rightStart: parseRangeValue(event.target.value),
                              })
                            }
                            className={numberInputClass}
                          />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-[11px] text-muted">Right end</span>
                          <input
                            type="number"
                            min={0}
                            max={255}
                            value={Number.isFinite(slot.rightEnd) ? slot.rightEnd : ''}
                            disabled={busy}
                            aria-label={`Slot ${slot.index + 1} right trigger end`}
                            onChange={(event) =>
                              updateSlot(slot.index, {
                                rightEnd: parseRangeValue(event.target.value),
                              })
                            }
                            className={numberInputClass}
                          />
                        </label>
                      </div>
                    </div>
                  </fieldset>
                ))}
                <p className="text-xs text-muted">
                  Only profile names and trigger ranges are editable. All other bytes and flags are
                  protected and preserved byte-for-byte. Macro slot assignment is planned for the
                  verified macro write path.
                </p>
              </div>
            ) : (
              <div className="space-y-2 text-sm text-muted">
                <p>
                  {driverId === '8bitdo-u2-wireless'
                    ? 'Slot editing becomes available only when a verified writable config endpoint passes hardware gates G1 and G2.'
                    : 'This controller has no verified onboard write channel. Stock v1.09 stays read-only.'}
                </p>
              </div>
            )}
          </Panel>
        </div>

        <div className="space-y-4">
          <Panel title="Backup, diff, and confirmation">
            {writeReady ? (
              <>
                <BackupPanel />
                <div className="mt-5 border-t border-line pt-4">
                  <DiffPreview />
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    disabled={!canCancel}
                    onClick={cancelWrite}
                  >
                    Cancel before commit
                  </button>
                </div>
              </>
            ) : (
              <p className="text-sm text-muted">
                {writeReason ?? 'Backup, diff, and guarded write tools are disabled for this controller.'}
              </p>
            )}
          </Panel>

          {outcome ? (
            <Panel title="Last operation">
              <p
                role="status"
                className={cx(
                  'flex items-start gap-2 text-sm',
                  outcome.status === 'verified' ? 'text-ok' : outcome.status === 'cancelled' ? 'text-warn' : 'text-danger',
                )}
              >
                <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {outcome.status === 'verified'
                    ? `Verified. ${outcome.changedBytes ?? 0} byte(s) written and read back.`
                    : outcome.status === 'cancelled'
                      ? 'Cancelled before commit. Nothing was committed.'
                      : (outcome.reason ?? 'The write did not verify.')}
                </span>
              </p>
              {outcome.proposedSha256 ? (
                <p className="mt-2 font-mono text-[11px] break-all text-muted">
                  Proposed SHA-256: {outcome.proposedSha256}
                </p>
              ) : null}
            </Panel>
          ) : null}

          <Panel title="Local operation log">
            {operations.length === 0 ? (
              <p className="text-sm text-muted">No onboard operations in this session.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {operations.map((entry, index) => (
                  <li
                    key={`${entry.at}-${index}`}
                    className="rounded-xl border border-line/80 bg-canvas/50 p-2.5 font-mono text-muted"
                  >
                    <span className="font-semibold text-ink">{entry.action}</span> · {entry.result}
                    {entry.changedBytes !== undefined ? ` · ${entry.changedBytes} bytes` : ''}
                    {entry.backupSha256 ? (
                      <span className="mt-1 block break-all">backup {entry.backupSha256}</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted">
              Metadata only. Full backup contents are never logged.
            </p>
          </Panel>
        </div>
      </div>

      <div className="mt-4">
        <ProbeWizard key={activeDeviceKey ?? 'no-device'} />
      </div>

      <div className="mt-4">
        <Panel title="Guarded USB firmware flasher (2DC8:3208)">
          <FirmwareFlasherPanel />
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <Panel title="8BitDo Ultimate 2C unlock workflow (opt-in)">
          <UnlockWorkflow />
        </Panel>
        <Panel title="Bootloader recovery">
          <BootloaderRecoveryPanel />
        </Panel>
      </div>

      <p className="mt-4 flex items-start gap-2 text-xs text-muted">
        <Unlock aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        No write happens on page load, connect, profile save, macro preview, trainer, or timer. Only
        the explicit confirmation action sends write and commit commands.
      </p>

      <ConfirmWriteModal />
    </div>
  );
}
