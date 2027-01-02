import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import {
  CheckCircle2,
  CircleAlert,
  Download,
  LoaderCircle,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Usb,
} from 'lucide-react';
import { formatterOffset, MAX_FIRMWARE_FILE_BYTES } from '../../device/firmware/image';
import {
  getPatchRecipeRanges,
  PATCH_CATALOG_SOURCES,
  PATCH_RECIPES,
} from '../../device/firmware/patchCatalog';
import { cx } from '../../lib/utils';
import { useConnectionStore } from '../../stores/connectionStore';
import {
  containerLabel,
  evaluateStage3Gate,
  trustBadgeLabel,
  useFirmwareFlasherStore,
  type FlasherStageStatus,
} from '../../stores/firmwareFlasherStore';

const primaryButtonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-brand/40 bg-brand/15 px-4 py-2 text-sm font-semibold text-ink transition duration-150 ease-out hover:border-brand active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:bg-surface/40 disabled:text-muted disabled:active:scale-100';
const secondaryButtonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line bg-surface/40 px-4 py-2 text-sm font-medium text-ink transition duration-150 ease-out hover:border-line-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';
const inputClass =
  'h-10 w-full rounded-md border border-line bg-canvas px-2.5 font-mono text-xs text-ink transition-colors duration-150 focus:border-brand focus:outline-none disabled:cursor-not-allowed disabled:text-muted';

const badgeLabel: Record<FlasherStageStatus, string> = {
  locked: 'Locked',
  ready: 'Ready',
  valid: 'Verified',
  in_progress: 'In progress',
  verified: 'Verified',
  blocked: 'Blocked',
  failed: 'Failed',
};

const badgeTone: Record<FlasherStageStatus, string> = {
  locked: 'border-line bg-canvas/70 text-muted',
  ready: 'border-brand/30 bg-brand/10 text-brand',
  valid: 'border-ok/30 bg-ok/10 text-ok',
  in_progress: 'border-warn/30 bg-warn/10 text-warn',
  verified: 'border-ok/30 bg-ok/10 text-ok',
  blocked: 'border-warn/30 bg-warn/10 text-warn',
  failed: 'border-danger/30 bg-danger/10 text-danger',
};

const linkClass =
  'underline decoration-line-strong underline-offset-2 transition-colors duration-150 hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';

function patchRangeLabel(recipe: (typeof PATCH_RECIPES)[number]): string {
  return getPatchRecipeRanges(recipe)
    .map((range) => `${formatterOffset(range.start)}–${formatterOffset(range.end - 1)}`)
    .join(', ');
}

function formatHexByte(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(2, '0')}`;
}

function StageBadge({ status }: { status: FlasherStageStatus }) {
  return (
    <span
      data-stage-badge={status}
      className={cx(
        'inline-flex shrink-0 items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold',
        badgeTone[status],
      )}
    >
      {badgeLabel[status]}
    </span>
  );
}

function StageSection({
  stage,
  title,
  status,
  children,
}: {
  stage: number;
  title: string;
  status: FlasherStageStatus;
  children: ReactNode;
}) {
  const headingId = `flasher-stage-${stage}-heading`;
  return (
    <section
      aria-labelledby={headingId}
      data-flasher-stage={stage}
      data-stage-status={status}
      className="rounded-xl border border-line/80 bg-canvas/40 p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} className="text-sm font-semibold text-ink">
          {title}
        </h3>
        <StageBadge status={status} />
      </div>
      <div className="mt-3 space-y-3">{children}</div>
    </section>
  );
}

export function FirmwareFlasherPanel() {
  const backupInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const connectionStatus = useConnectionStore((state) => state.status);
  const connectionDevice = useConnectionStore((state) => state.device);
  const connectedDevices = useConnectionStore((state) => state.connectedDevices);

  const syncDevice = useFirmwareFlasherStore((state) => state.syncDevice);
  const resetSession = useFirmwareFlasherStore((state) => state.resetSession);

  const deviceReady = useFirmwareFlasherStore((state) => state.deviceReady);
  const deviceReason = useFirmwareFlasherStore((state) => state.deviceReason);
  const flasherVerified = useFirmwareFlasherStore((state) => state.flasherVerified);
  const flasherGateReason = useFirmwareFlasherStore((state) => state.flasherGateReason);

  const stage1Status = useFirmwareFlasherStore((state) => state.stage1Status);
  const stage1Progress = useFirmwareFlasherStore((state) => state.stage1Progress);
  const backupImage = useFirmwareFlasherStore((state) => state.backupImage);
  const backupSha256 = useFirmwareFlasherStore((state) => state.backupSha256);
  const backupPayloadSha256 = useFirmwareFlasherStore((state) => state.backupPayloadSha256);
  const backupTailSha256 = useFirmwareFlasherStore((state) => state.backupTailSha256);
  const backupFileName = useFirmwareFlasherStore((state) => state.backupFileName);
  const backupReceiptName = useFirmwareFlasherStore((state) => state.backupReceiptName);
  const backupReverified = useFirmwareFlasherStore((state) => state.backupReverified);
  const stage1Message = useFirmwareFlasherStore((state) => state.stage1Message);
  const stage1Error = useFirmwareFlasherStore((state) => state.stage1Error);
  const readStockFlash = useFirmwareFlasherStore((state) => state.readStockFlash);
  const reverifyBackup = useFirmwareFlasherStore((state) => state.reverifyBackup);

  const stage2Status = useFirmwareFlasherStore((state) => state.stage2Status);
  const selectionKind = useFirmwareFlasherStore((state) => state.selectionKind);
  const patchCatalogCompatible = useFirmwareFlasherStore(
    (state) => state.patchCatalogCompatible,
  );
  const patchCatalogReason = useFirmwareFlasherStore((state) => state.patchCatalogReason);
  const patchRecipeOutputSha256 = useFirmwareFlasherStore(
    (state) => state.patchRecipeOutputSha256,
  );
  const selectedPatchIds = useFirmwareFlasherStore((state) => state.selectedPatchIds);
  const selectedImage = useFirmwareFlasherStore((state) => state.selectedImage);
  const imageTrust = useFirmwareFlasherStore((state) => state.imageTrust);
  const userPin = useFirmwareFlasherStore((state) => state.userPin);
  const pinConfirmed = useFirmwareFlasherStore((state) => state.pinConfirmed);
  const targetSha256 = useFirmwareFlasherStore((state) => state.targetSha256);
  const flashDiff = useFirmwareFlasherStore((state) => state.flashDiff);
  const stage2Message = useFirmwareFlasherStore((state) => state.stage2Message);
  const stage2Error = useFirmwareFlasherStore((state) => state.stage2Error);
  const selectImage = useFirmwareFlasherStore((state) => state.selectImage);
  const togglePatch = useFirmwareFlasherStore((state) => state.togglePatch);
  const setUserPin = useFirmwareFlasherStore((state) => state.setUserPin);
  const setPinConfirmed = useFirmwareFlasherStore((state) => state.setPinConfirmed);

  const stage3Status = useFirmwareFlasherStore((state) => state.stage3Status);
  const stage3Progress = useFirmwareFlasherStore((state) => state.stage3Progress);
  const stage3TargetSha256 = useFirmwareFlasherStore((state) => state.stage3TargetSha256);
  const readbackSha256 = useFirmwareFlasherStore((state) => state.readbackSha256);
  const confirmPhrase = useFirmwareFlasherStore((state) => state.confirmPhrase);
  const confirmWarning = useFirmwareFlasherStore((state) => state.confirmWarning);
  const stage3Message = useFirmwareFlasherStore((state) => state.stage3Message);
  const stage3Error = useFirmwareFlasherStore((state) => state.stage3Error);
  const setConfirmPhrase = useFirmwareFlasherStore((state) => state.setConfirmPhrase);
  const setConfirmWarning = useFirmwareFlasherStore((state) => state.setConfirmWarning);
  const executeFlash = useFirmwareFlasherStore((state) => state.executeFlash);
  const restoreStockBackup = useFirmwareFlasherStore((state) => state.restoreStockBackup);

  const stage4Status = useFirmwareFlasherStore((state) => state.stage4Status);
  const stage4Message = useFirmwareFlasherStore((state) => state.stage4Message);
  const stage4Error = useFirmwareFlasherStore((state) => state.stage4Error);
  const stage4At = useFirmwareFlasherStore((state) => state.stage4At);
  const runStage4Reset = useFirmwareFlasherStore((state) => state.runStage4Reset);
  const checkNormalModeAgain = useFirmwareFlasherStore((state) => state.checkNormalModeAgain);

  useEffect(() => {
    syncDevice();
  }, [connectionStatus, connectionDevice, connectedDevices, syncDevice]);

  useEffect(() => {
    return () => {
      resetSession();
    };
  }, [resetSession]);

  const stage1Badge: FlasherStageStatus =
    stage1Status === 'verified'
      ? 'verified'
      : stage1Status === 'in_progress'
        ? 'in_progress'
        : stage1Status === 'failed'
          ? 'failed'
          : deviceReady
            ? 'ready'
            : 'locked';

  const stage2Badge: FlasherStageStatus =
    stage2Status === 'valid'
      ? 'valid'
      : stage2Status === 'failed'
        ? 'failed'
        : stage2Status === 'blocked' || stage2Status === 'in_progress'
          ? stage2Status
          : 'locked';

  const stage3Gate = evaluateStage3Gate({
    deviceReady,
    flasherVerified,
    stage1Verified: stage1Status === 'verified' && backupReverified,
    stage2Valid: stage2Status === 'valid',
    confirmPhrase,
    confirmWarning,
  });
  const restoreGate = evaluateStage3Gate({
    deviceReady,
    flasherVerified,
    stage1Verified: stage1Status === 'verified' && backupReverified,
    stage2Valid: true,
    confirmPhrase,
    confirmWarning,
  });
  const stage3Badge: FlasherStageStatus =
    stage3Status === 'in_progress' || stage3Status === 'verified' || stage3Status === 'failed'
      ? stage3Status
      : deviceReady && !flasherVerified
        ? 'blocked'
        : stage3Gate.ready
          ? 'ready'
          : 'locked';

  const stage4Badge: FlasherStageStatus =
    stage4Status === 'verified'
      ? 'verified'
      : stage4Status === 'in_progress'
        ? 'in_progress'
        : stage4Status === 'failed'
          ? 'failed'
          : stage3Status === 'verified' && deviceReady
            ? 'ready'
            : 'locked';

  const handleReadStock = () => {
    setFileError(null);
    void readStockFlash();
  };

  const handleBackupFile = async (event: ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await reverifyBackup(bytes);
    } catch (error) {
      setFileError(error instanceof Error ? error.message : 'The backup file could not be read.');
    }
  };

  const handleImageFile = async (event: ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    if (file.size > MAX_FIRMWARE_FILE_BYTES) {
      setFileError('Firmware image file is larger than 1 MiB.');
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      await selectImage(bytes, file.name);
    } catch (error) {
      setFileError(error instanceof Error ? error.message : 'The firmware image could not be read.');
    }
  };

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 rounded-xl border border-ok/30 bg-ok/10 px-3 py-2.5 text-xs text-ok">
        <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Read-only bootloader firewall active. Only application flash 0x6000–0x18FFF can be
          written. No firmware binaries are bundled.
        </span>
      </p>

      <p
        role="status"
        aria-live="polite"
        data-flasher-device-status={deviceReady ? 'ready' : 'blocked'}
        className={cx(
          'flex items-start gap-2 rounded-xl border px-3 py-2.5 text-sm',
          deviceReady
            ? 'border-ok/30 bg-ok/10 text-ok'
            : 'border-line bg-canvas/50 text-muted',
        )}
      >
        {deviceReady ? (
          <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        ) : (
          <Usb aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        )}
        <span>
          {deviceReady
            ? 'Bootloader connected: 2DC8:3208 (0x008C). Exactly one matching interface is active.'
            : (deviceReason ?? 'Connect the controller in bootloader mode.')}
        </span>
      </p>

      {flasherGateReason ? (
        <p className="rounded-xl border border-warn/30 bg-warn/10 px-3 py-2 text-xs text-warn">
          {flasherGateReason}
        </p>
      ) : null}

      <StageSection stage={1} title="Stage 1 — Stock flash readback" status={stage1Badge}>
        <p className="text-xs text-muted">
          Reads the full application footprint [0x6000, 0x19000) in 46-byte chunks. Downloads the
          raw 0x13000 .bin and a strict JSON SHA-256 receipt. Read-only: no erase or program command
          is sent.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={primaryButtonClass}
            disabled={!deviceReady || stage1Status === 'in_progress'}
            onClick={handleReadStock}
          >
            {stage1Status === 'in_progress' ? (
              <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Download aria-hidden="true" className="h-4 w-4" />
            )}
            Read stock flash &amp; create backup
          </button>
          {backupImage ? (
            <input
              ref={backupInputRef}
              id="flasher-backup-input"
              type="file"
              accept=".bin,application/octet-stream"
              aria-label="Re-select downloaded backup .bin"
              onChange={(event) => void handleBackupFile(event)}
              className="sr-only"
            />
          ) : null}
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={!backupImage || stage1Status === 'in_progress'}
            onClick={() => backupInputRef.current?.click()}
          >
            <Upload aria-hidden="true" className="h-4 w-4" />
            Re-select downloaded backup .bin
          </button>
        </div>

        {stage1Status === 'in_progress' && stage1Progress ? (
          <div className="space-y-1.5 rounded-xl border border-line/80 bg-canvas/50 p-3">
            <p role="status" className="text-xs text-ink">
              Reading application flash: {stage1Progress.bytesRead ?? 0} /{' '}
              {stage1Progress.totalBytes} bytes ({stage1Progress.percent}%)
              {stage1Progress.address !== undefined
                ? ` · ${formatterOffset(stage1Progress.address)}`
                : ''}
            </p>
            <progress
              value={stage1Progress.percent}
              max={100}
              aria-label="Stage 1 readback progress"
              className="h-2 w-full"
            />
          </div>
        ) : null}

        {backupImage && backupSha256 ? (
          <dl className="space-y-1 rounded-xl border border-line/80 bg-canvas/50 p-3 text-xs">
            <div className="flex flex-wrap gap-x-2">
              <dt className="font-semibold text-ink">Backup file:</dt>
              <dd className="font-mono break-all text-muted">{backupFileName}</dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt className="font-semibold text-ink">Receipt file:</dt>
              <dd className="font-mono break-all text-muted">{backupReceiptName}</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">Image SHA-256</dt>
              <dd className="font-mono break-all text-muted">{backupSha256}</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">Payload SHA-256</dt>
              <dd className="font-mono break-all text-muted">{backupPayloadSha256}</dd>
            </div>
            <div>
              <dt className="font-semibold text-ink">Tail SHA-256</dt>
              <dd className="font-mono break-all text-muted">{backupTailSha256}</dd>
            </div>
          </dl>
        ) : null}

        {stage1Message ? (
          <p
            role="status"
            className="rounded-xl border border-brand/25 bg-brand/10 px-3 py-2 text-xs text-brand"
          >
            {stage1Message}
          </p>
        ) : null}
        {stage1Error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
          >
            <CircleAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{stage1Error}</span>
          </p>
        ) : null}
      </StageSection>

      <StageSection stage={2} title="Stage 2 — Firmware image verification" status={stage2Badge}>
        <p className="text-xs text-muted">
          Accepts full .bin (0x13000), app-only .bin (0x12400), or vendor .dat (0x1241C). The image
          must match the verified allowlist or an exact session-only SHA-256 pin. Max 1 MiB.
        </p>

        {backupImage && backupPayloadSha256 ? (
          <section
            aria-labelledby="flasher-patch-catalog-heading"
            data-flasher-patch-catalog={patchCatalogCompatible ? 'ready' : 'locked'}
            className="space-y-2 rounded-xl border border-line/80 bg-canvas/50 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4
                id="flasher-patch-catalog-heading"
                className="text-xs font-semibold text-ink"
              >
                Built-in community patch catalog
              </h4>
              <span
                className={cx(
                  'inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                  patchCatalogCompatible
                    ? 'border-ok/30 bg-ok/10 text-ok'
                    : 'border-warn/30 bg-warn/10 text-warn',
                )}
              >
                {patchCatalogCompatible ? 'Stock v1.09 verified' : 'Locked'}
              </span>
            </div>

            {patchCatalogCompatible ? (
              <>
                <p className="text-xs text-muted">
                  Verified upstream edits for stock v1.09. Every edit stays inside the writable
                  application footprint [0x6000, 0x19000). Select tweaks to build a target image
                  in memory.
                </p>
                {!backupReverified ? (
                  <p className="rounded-lg border border-warn/30 bg-warn/10 px-2.5 py-2 text-xs text-warn">
                    Re-select the downloaded Stage 1 backup to enable patch selection.
                  </p>
                ) : null}
                <ul className="space-y-2">
                  {PATCH_RECIPES.map((recipe) => {
                    const checked = selectedPatchIds.includes(recipe.id);
                    const outputSha = patchRecipeOutputSha256[recipe.id];
                    return (
                      <li
                        key={recipe.id}
                        data-patch-recipe={recipe.id}
                        className="rounded-xl border border-line/80 bg-canvas/60 p-3"
                      >
                        <label className="flex items-start gap-2 text-xs font-semibold text-ink">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!backupReverified}
                            aria-label={`Apply patch: ${recipe.title}`}
                            onChange={() => void togglePatch(recipe.id)}
                            className="mt-0.5 h-4 w-4 disabled:cursor-not-allowed"
                          />
                          <span>{recipe.title}</span>
                        </label>
                        <p className="mt-1 text-xs text-muted">{recipe.description}</p>
                        <p className="mt-1 font-mono text-[11px] break-words text-muted">
                          Address ranges: {patchRangeLabel(recipe)}
                        </p>
                        <p
                          data-patch-output-sha={recipe.id}
                          className="mt-1 font-mono text-[11px] break-all text-muted"
                        >
                          {outputSha
                            ? `Output SHA-256 ${outputSha}`
                            : 'Computing output SHA-256…'}
                        </p>
                        <p className="mt-1 text-[11px] text-muted">
                          Verify upstream:{' '}
                          {recipe.sources.map((sourceId, index) => {
                            const source = PATCH_CATALOG_SOURCES[sourceId];
                            return (
                              <span key={sourceId}>
                                {index > 0 ? ' · ' : ''}
                                <a
                                  href={source.sourceUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className={linkClass}
                                >
                                  {source.label}
                                </a>
                              </span>
                            );
                          })}
                        </p>
                      </li>
                    );
                  })}
                </ul>
                <p className="text-[11px] text-muted">
                  Upstream repositories:{' '}
                  <a
                    href={PATCH_CATALOG_SOURCES.toolkit.repositoryUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={linkClass}
                  >
                    8bitdo-ultimate-2c-toolkit
                  </a>{' '}
                  and{' '}
                  <a
                    href={PATCH_CATALOG_SOURCES.pad8lab.repositoryUrl}
                    target="_blank"
                    rel="noreferrer"
                    className={linkClass}
                  >
                    Pad8Lab
                  </a>
                  . Check the exact offsets and bytes before you flash.
                </p>
              </>
            ) : (
              <p className="text-xs text-warn">
                {patchCatalogReason ??
                  'The Stage 1 backup is not stock v1.09. The patch catalog stays locked.'}
              </p>
            )}
          </section>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          {deviceReady ? (
            <input
              ref={imageInputRef}
              id="flasher-image-input"
              type="file"
              accept=".bin,.dat"
              aria-label="Select firmware image"
              onChange={(event) => void handleImageFile(event)}
              className="sr-only"
            />
          ) : null}
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={!deviceReady}
            onClick={() => imageInputRef.current?.click()}
          >
            <Upload aria-hidden="true" className="h-4 w-4" />
            Select firmware image
          </button>
          <span className="text-xs text-muted">
            {selectedImage ? selectedImage.fileName : 'No firmware image selected.'}
          </span>
        </div>

        {selectionKind !== 'patch' ? (
          <label className="block">
            <span className="mb-1 block text-xs text-muted">Pin SHA-256</span>
            <input
              id="flasher-pin-input"
              type="text"
              value={userPin}
              maxLength={64}
              spellCheck={false}
              autoComplete="off"
              disabled={!selectedImage}
              aria-label="Pin SHA-256"
              placeholder="64 lowercase hex characters"
              onChange={(event) => void setUserPin(event.target.value)}
              className={inputClass}
            />
          </label>
        ) : null}

        {selectedImage && selectionKind === 'file' && imageTrust?.status !== 'allowlist' ? (
          <label className="flex items-start gap-2 text-xs text-ink">
            <input
              id="flasher-pin-confirm"
              type="checkbox"
              checked={pinConfirmed}
              onChange={(event) => void setPinConfirmed(event.target.checked)}
              className="mt-0.5 h-3.5 w-3.5"
            />
            <span>I verified this SHA-256 from the release notes.</span>
          </label>
        ) : null}

        {selectedImage ? (
          <div className="space-y-1 rounded-xl border border-line/80 bg-canvas/50 p-3 text-xs">
            <p>
              <span
                role="status"
                data-flasher-trust={imageTrust?.status ?? 'blocked'}
                className={cx(
                  'inline-flex rounded-full border px-2.5 py-0.5 font-semibold',
                  imageTrust?.status === 'allowlist' || imageTrust?.status === 'user-pin'
                    ? 'border-ok/30 bg-ok/10 text-ok'
                    : 'border-warn/30 bg-warn/10 text-warn',
                )}
              >
                {trustBadgeLabel(imageTrust)}
              </span>
            </p>
            <p className="text-muted">
              {selectedImage.fileName} · {containerLabel(selectedImage.container)} ·{' '}
              {selectedImage.fileSize} bytes
            </p>
            <p className="font-mono break-all text-muted">
              {selectionKind === 'patch' ? 'Patched payload SHA-256' : 'File SHA-256'}{' '}
              {selectedImage.sha256}
            </p>
            {targetSha256 ? (
              <p className="font-mono break-all text-muted">Target SHA-256 {targetSha256}</p>
            ) : null}
            <p className="text-muted">
              Target flash start 0x6000, length 0x13000, 19 sectors.
            </p>
          </div>
        ) : null}

        {flashDiff ? (
          <div className="space-y-2">
            <p className="text-xs text-muted">
              Total changed bytes: {flashDiff.totalChangedBytes}. First changed:{' '}
              {flashDiff.firstChangedOffset !== null
                ? formatterOffset(flashDiff.firstChangedOffset)
                : 'none'}
              . Last changed:{' '}
              {flashDiff.lastChangedOffset !== null
                ? formatterOffset(flashDiff.lastChangedOffset)
                : 'none'}
              .
            </p>
            <div className="overflow-x-auto">
              <table aria-label="Sector diff preview" className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-line text-[11px] tracking-wide text-muted uppercase">
                    <th className="py-1.5 pr-2 font-semibold">Sector</th>
                    <th className="py-1.5 pr-2 font-semibold">Address</th>
                    <th className="py-1.5 pr-2 font-semibold">Changed bytes</th>
                    <th className="py-1.5 pr-2 font-semibold">State</th>
                    <th className="py-1.5 font-semibold">Preview (current → target)</th>
                  </tr>
                </thead>
                <tbody>
                  {flashDiff.sectors.map((row) => (
                    <tr
                      key={row.index}
                      data-sector-address={formatterOffset(row.address)}
                      data-sector-state={row.state}
                      className="border-b border-line/50 last:border-b-0"
                    >
                      <td className="py-1.5 pr-2 text-muted">{row.index}</td>
                      <td className="py-1.5 pr-2 font-mono text-ink">
                        {formatterOffset(row.address)}
                      </td>
                      <td className="py-1.5 pr-2 text-ink">{row.changedBytes}</td>
                      <td className="py-1.5 pr-2 text-ink">{row.state}</td>
                      <td className="py-1.5 font-mono text-muted">
                        {row.preview.length === 0
                          ? '—'
                          : `${row.preview
                              .map(
                                (item) =>
                                  `${formatterOffset(item.offset)} ${formatHexByte(item.currentByte)} → ${formatHexByte(item.targetByte)}`,
                              )
                              .join(' · ')}${row.changedBytes > row.preview.length ? ' …' : ''}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {flashDiff.byteDiffs.length > 0 ? (
              <div
                data-flasher-byte-diff
                className="space-y-1.5 rounded-xl border border-line/80 bg-canvas/50 p-3"
              >
                <p className="text-xs font-semibold text-ink">
                  Exact byte diff
                  {flashDiff.byteDiffsTruncated
                    ? ` (first ${flashDiff.byteDiffs.length} of ${flashDiff.totalChangedBytes} changed bytes)`
                    : ` (${flashDiff.byteDiffs.length} changed byte${flashDiff.byteDiffs.length === 1 ? '' : 's'})`}
                </p>
                <ul className="grid gap-1 font-mono text-[11px] break-all text-muted sm:grid-cols-2">
                  {flashDiff.byteDiffs.map((item) => (
                    <li key={item.offset} data-diff-offset={formatterOffset(item.offset)}>
                      {formatterOffset(item.offset)}: {formatHexByte(item.currentByte)} →{' '}
                      {formatHexByte(item.targetByte)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}

        {stage2Message ? (
          <p
            role="status"
            className="rounded-xl border border-brand/25 bg-brand/10 px-3 py-2 text-xs text-brand"
          >
            {stage2Message}
          </p>
        ) : null}
        {stage2Error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
          >
            <CircleAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{stage2Error}</span>
          </p>
        ) : null}
        {fileError ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
          >
            <ShieldAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{fileError}</span>
          </p>
        ) : null}
      </StageSection>

      <StageSection
        stage={3}
        title="Stage 3 — Sector erase/program and readback"
        status={stage3Badge}
      >
        <p className="text-xs text-muted">
          Erases only differing sectors in [0x6000, 0x19000), blank-checks each sector, programs in
          46-byte chunks without crossing 256-byte pages, reads each sector back, then verifies the
          full footprint SHA-256. No automatic retry or reset on failure.
        </p>

        {stage3Status !== 'in_progress' && stage3Status !== 'verified' && !stage3Gate.ready ? (
          <ul className="space-y-1 rounded-xl border border-line/80 bg-canvas/50 p-3 text-xs text-muted">
            {stage3Gate.reasons.map((reason) => (
              <li key={reason}>• {reason}</li>
            ))}
          </ul>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs text-muted">Type FLASH to confirm</span>
            <input
              id="flasher-confirm-input"
              type="text"
              value={confirmPhrase}
              disabled={stage3Status === 'in_progress'}
              aria-label="Type FLASH to confirm"
              onChange={(event) => setConfirmPhrase(event.target.value)}
              className={inputClass}
            />
          </label>
          <label className="flex items-start gap-2 self-end text-xs text-ink">
            <input
              id="flasher-confirm-warning"
              type="checkbox"
              checked={confirmWarning}
              disabled={stage3Status === 'in_progress'}
              onChange={(event) => setConfirmWarning(event.target.checked)}
              className="mt-0.5 h-3.5 w-3.5"
            />
            <span>
              I understand that a failed flash can leave the controller in bootloader mode. Keep my
              Stage 1 backup.
            </span>
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={primaryButtonClass}
            disabled={
              !stage3Gate.ready || stage3Status === 'in_progress' || stage3Status === 'verified'
            }
            onClick={() => void executeFlash()}
          >
            {stage3Status === 'in_progress' ? (
              <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldCheck aria-hidden="true" className="h-4 w-4" />
            )}
            Flash verified image
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={
              !backupImage ||
              !restoreGate.ready ||
              stage3Status === 'in_progress'
            }
            onClick={() => void restoreStockBackup()}
          >
            Restore Stage 1 stock backup
          </button>
        </div>

        {stage3Status === 'in_progress' && stage3Progress ? (
          <div className="space-y-1.5 rounded-xl border border-line/80 bg-canvas/50 p-3">
            <p role="status" className="text-xs text-ink">
              {stage3Progress.phase}
              {stage3Progress.sectorAddress !== undefined
                ? ` · sector ${formatterOffset(stage3Progress.sectorAddress)}`
                : ''}
              {stage3Progress.address !== undefined
                ? ` · ${formatterOffset(stage3Progress.address)}`
                : ''}{' '}
              · {stage3Progress.percent}%
            </p>
            <progress
              value={stage3Progress.percent}
              max={100}
              aria-label="Stage 3 flash progress"
              className="h-2 w-full"
            />
          </div>
        ) : null}

        {stage3Status === 'verified' ? (
          <div className="space-y-1 rounded-xl border border-ok/30 bg-ok/10 p-3 text-xs text-ok">
            <p className="flex items-start gap-2">
              <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{stage3Message ?? 'Stage 3 verified.'} 100%.</span>
            </p>
            {stage3TargetSha256 ? (
              <p className="font-mono break-all text-muted">
                Written target SHA-256 {stage3TargetSha256}
              </p>
            ) : null}
            {readbackSha256 ? (
              <p className="font-mono break-all text-muted">Readback SHA-256 {readbackSha256}</p>
            ) : null}
          </div>
        ) : null}

        {stage3Message && stage3Status !== 'verified' ? (
          <p
            role="status"
            className="rounded-xl border border-brand/25 bg-brand/10 px-3 py-2 text-xs text-brand"
          >
            {stage3Message}
          </p>
        ) : null}
        {stage3Error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
          >
            <CircleAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{stage3Error}</span>
          </p>
        ) : null}
      </StageSection>

      <StageSection
        stage={4}
        title="Stage 4 — Bootloader reset and normal-mode check"
        status={stage4Badge}
      >
        <p className="text-xs text-muted">
          Sends reset once, closes the bootloader session, then waits up to 15 seconds for normal
          mode 2DC8:310A to re-enumerate. No automatic reset or retry.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={primaryButtonClass}
            disabled={
              stage3Status !== 'verified' ||
              stage4Status !== 'ready' ||
              !deviceReady
            }
            onClick={() => void runStage4Reset()}
          >
            {stage4Status === 'in_progress' ? (
              <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
            ) : (
              <Usb aria-hidden="true" className="h-4 w-4" />
            )}
            Reset bootloader &amp; verify normal mode
          </button>
          {stage4Status === 'failed' ? (
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => void checkNormalModeAgain()}
            >
              Check again
            </button>
          ) : null}
        </div>

        {stage4Status === 'verified' && stage4Message ? (
          <div className="space-y-1 rounded-xl border border-ok/30 bg-ok/10 p-3 text-xs text-ok">
            <p role="status" className="flex items-start gap-2">
              <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{stage4Message}</span>
            </p>
            {stage3TargetSha256 ? (
              <p className="font-mono break-all text-muted">
                Written target SHA-256 {stage3TargetSha256}
              </p>
            ) : null}
            {readbackSha256 ? (
              <p className="font-mono break-all text-muted">Readback SHA-256 {readbackSha256}</p>
            ) : null}
            {stage4At ? <p className="text-muted">Verified at {stage4At}</p> : null}
          </div>
        ) : null}

        {stage4Error ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
          >
            <CircleAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{stage4Error}</span>
          </p>
        ) : null}
      </StageSection>
    </div>
  );
}
