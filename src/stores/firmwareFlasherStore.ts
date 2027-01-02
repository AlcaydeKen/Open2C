import { create } from 'zustand';
import { BUILTIN_MANIFESTS } from '../device/manifests/builtin';
import {
  buildFlashBackupReceipt,
  flashBackupFilename,
  flashBackupReceiptFilename,
  serializeFlashBackupReceipt,
  verifyFlashBackupFile,
} from '../device/firmware/backupImage';
import {
  assembleFlashImage,
  computeFlashDiff,
  formatterOffset,
  headerChecksMatch,
  parseFirmwareImage,
  type FirmwareContainer,
  type FlashDiff,
  type ParsedFirmwareImage,
} from '../device/firmware/image';
import { evaluateFirmwareTrust, isValidSha256Pin } from '../device/firmware/allowlist';
import {
  buildPatchedFlashImage,
  evaluatePatchCatalogCompatibility,
  PATCH_RECIPES,
  U2C_STOCK_V109_PAYLOAD_SHA256,
} from '../device/firmware/patchCatalog';
import {
  executeGuardedWrite,
  readStockFlash as readStockFlashPipeline,
  resetAndVerifyNormalMode,
  waitForNormalMode,
  type FlashProgress,
} from '../device/firmware/pipeline';
import {
  BootloaderHidTransport,
  createNormalModeWatcher,
  isBootloaderDevice,
  type BootloaderHidDevice,
  type BootloaderTransport,
} from '../device/firmware/transport';
import { sha256Hex } from '../device/onboard/sha256';
import type { FlashBackupReceipt } from '../domain/firmware';
import { downloadBytesFile, downloadTextFile } from '../lib/download';
import {
  getActiveHidDevice,
  getConnectedHidDevices,
  useConnectionStore,
} from './connectionStore';

export type FlasherStageStatus =
  | 'locked'
  | 'ready'
  | 'valid'
  | 'in_progress'
  | 'verified'
  | 'blocked'
  | 'failed';

export interface FlasherProgress {
  phase: string;
  bytesRead?: number;
  bytesWritten?: number;
  totalBytes: number;
  percent: number;
  address?: number;
  sectorAddress?: number;
}

export interface FlasherImageInfo {
  fileName: string;
  fileSize: number;
  container: FirmwareContainer;
  sha256: string;
}

export interface FlasherTrustView {
  status: 'allowlist' | 'user-pin' | 'blocked';
  label: string;
  reason?: string;
}

export interface FlasherDeviceGateInput {
  activeIsBootloader: boolean;
  bootloaderCount: number;
  connectionStatus: string;
}

export interface FlasherDeviceGate {
  ready: boolean;
  reason: string | null;
}

/** Pure device gate for the flasher panel. No HID command is sent. */
export function evaluateFlasherDeviceGate(input: FlasherDeviceGateInput): FlasherDeviceGate {
  if (input.bootloaderCount === 0) {
    return {
      ready: false,
      reason: 'Connect the controller in bootloader mode (2DC8:3208, page 0x008C).',
    };
  }
  if (input.bootloaderCount > 1) {
    return {
      ready: false,
      reason:
        'More than one bootloader interface is connected. Disconnect extras so exactly one remains.',
    };
  }
  if (input.connectionStatus !== 'connected') {
    return {
      ready: false,
      reason: 'Connect the bootloader device to open a HID session.',
    };
  }
  if (!input.activeIsBootloader) {
    return {
      ready: false,
      reason: 'Select the bootloader device as the active device.',
    };
  }
  return { ready: true, reason: null };
}

export interface Stage3GateInput {
  deviceReady: boolean;
  flasherVerified: boolean;
  stage1Verified: boolean;
  stage2Valid: boolean;
  confirmPhrase: string;
  confirmWarning: boolean;
}

/** Pure Stage 3 enablement gate. Every requirement must pass. */
export function evaluateStage3Gate(input: Stage3GateInput): {
  ready: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];
  if (!input.flasherVerified) {
    reasons.push(
      'Firmware flash writes are disabled until hardware gate G3 passes for 8bitdo-u2c.',
    );
  }
  if (!input.deviceReady) {
    reasons.push('Connect exactly one 2DC8:3208 bootloader device with an open session.');
  }
  if (!input.stage1Verified) {
    reasons.push('Complete Stage 1 and re-select the downloaded stock backup .bin.');
  }
  if (!input.stage2Valid) {
    reasons.push('Validate a differing firmware image in Stage 2 first.');
  }
  if (input.confirmPhrase.trim() !== 'FLASH') {
    reasons.push('Type FLASH in the confirmation field.');
  }
  if (!input.confirmWarning) {
    reasons.push(
      'Check the warning box to confirm that a failed flash can leave the controller in bootloader mode.',
    );
  }
  return { ready: reasons.length === 0, reasons };
}

function isMockFlasherVerified(): boolean {
  if (!import.meta.env.DEV || typeof window === 'undefined') {
    return false;
  }
  return window.__open2cMockHid?.firmwareFlasherVerified === true;
}

function isFlasherVerifiedForBuiltin(): boolean {
  if (isMockFlasherVerified()) {
    return true;
  }
  const manifest = BUILTIN_MANIFESTS.find((item) => item.id === '8bitdo-u2c');
  return manifest?.bootloader?.firmwareFlasherVerified === true;
}

/** Dev-only mock override so synthetic E2E flash can exercise the patch catalog. */
function getExpectedStockPayloadSha256(): string {
  if (import.meta.env.DEV && typeof window !== 'undefined') {
    const mock = window.__open2cMockHid;
    if (
      mock?.firmwareFlasherVerified === true &&
      typeof mock.firmwarePatchCatalogStockSha256 === 'string' &&
      isValidSha256Pin(mock.firmwarePatchCatalogStockSha256)
    ) {
      return mock.firmwarePatchCatalogStockSha256;
    }
  }
  return U2C_STOCK_V109_PAYLOAD_SHA256;
}

function createTransport(device: HIDDevice): BootloaderTransport {
  return new BootloaderHidTransport(device as unknown as BootloaderHidDevice);
}

function resolveDevice(): {
  ready: boolean;
  reason: string | null;
  count: number;
  device: HIDDevice | null;
} {
  const connection = useConnectionStore.getState();
  const tracked = getConnectedHidDevices();
  const bootloaderDevices = tracked.filter((device) => isBootloaderDevice(device));
  const active = getActiveHidDevice();
  const activeIsBootloader = active !== null && isBootloaderDevice(active);
  const gate = evaluateFlasherDeviceGate({
    activeIsBootloader,
    bootloaderCount: bootloaderDevices.length,
    connectionStatus: connection.status,
  });
  return {
    ready: gate.ready,
    reason: gate.reason,
    count: bootloaderDevices.length,
    device: gate.ready && active ? active : null,
  };
}

function mapProgress(progress: FlashProgress): FlasherProgress {
  return {
    phase: progress.stage,
    bytesRead: progress.bytesRead,
    bytesWritten: progress.bytesWritten,
    totalBytes: progress.totalBytes,
    percent: Math.max(0, Math.min(100, progress.percent)),
    address: progress.address,
    sectorAddress: progress.sectorAddress,
  };
}

function formatFailure(outcome: {
  phase: string;
  reason: string;
  sectorAddress?: number;
  offset?: number;
}): string {
  const parts: string[] = [`Phase ${outcome.phase}`];
  if (outcome.sectorAddress !== undefined) {
    parts.push(`sector ${formatterOffset(outcome.sectorAddress)}`);
  }
  if (outcome.offset !== undefined) {
    parts.push(`offset ${formatterOffset(outcome.offset)}`);
  }
  parts.push(outcome.reason);
  return parts.join(' · ');
}

export function containerLabel(container: FirmwareContainer): string {
  if (container === 'bin-full') {
    return 'Full .bin (0x13000)';
  }
  if (container === 'bin-app') {
    return 'App-only .bin (0x12400)';
  }
  return 'Vendor .dat (0x1241C)';
}

export function trustBadgeLabel(trust: FlasherTrustView | null): string {
  if (!trust) {
    return 'Blocked';
  }
  if (trust.status === 'allowlist') {
    return trust.label;
  }
  if (trust.status === 'user-pin') {
    return 'User-pinned image (not on the allowlist)';
  }
  return 'Blocked';
}

export interface FirmwareFlasherState {
  deviceReady: boolean;
  deviceReason: string | null;
  bootloaderCount: number;
  flasherVerified: boolean;
  flasherGateReason: string | null;

  stage1Status: FlasherStageStatus;
  stage1Progress: FlasherProgress | null;
  backupImage: Uint8Array | null;
  backupSha256: string | null;
  backupPayloadSha256: string | null;
  backupTailSha256: string | null;
  backupFileName: string | null;
  backupReceiptName: string | null;
  backupReceipt: FlashBackupReceipt | null;
  backupReverified: boolean;
  stage1Message: string | null;
  stage1Error: string | null;

  stage2Status: FlasherStageStatus;
  selectionKind: 'file' | 'patch' | null;
  patchCatalogCompatible: boolean;
  patchCatalogReason: string | null;
  patchRecipeOutputSha256: Record<string, string>;
  selectedPatchIds: string[];
  selectedImage: FlasherImageInfo | null;
  imageTrust: FlasherTrustView | null;
  userPin: string;
  pinConfirmed: boolean;
  targetImage: Uint8Array | null;
  targetSha256: string | null;
  flashDiff: FlashDiff | null;
  stage2Message: string | null;
  stage2Error: string | null;

  stage3Status: FlasherStageStatus;
  stage3Progress: FlasherProgress | null;
  stage3TargetSha256: string | null;
  readbackSha256: string | null;
  confirmPhrase: string;
  confirmWarning: boolean;
  stage3Message: string | null;
  stage3Error: string | null;

  stage4Status: FlasherStageStatus;
  stage4Message: string | null;
  stage4Error: string | null;
  stage4At: string | null;

  syncDevice: () => void;
  readStockFlash: () => Promise<void>;
  reverifyBackup: (bytes: Uint8Array) => Promise<boolean>;
  selectImage: (bytes: Uint8Array, fileName: string) => Promise<void>;
  togglePatch: (recipeId: string) => Promise<void>;
  setUserPin: (pin: string) => Promise<void>;
  setPinConfirmed: (confirmed: boolean) => Promise<void>;
  setConfirmPhrase: (value: string) => void;
  setConfirmWarning: (value: boolean) => void;
  executeFlash: () => Promise<void>;
  restoreStockBackup: () => Promise<void>;
  runStage4Reset: () => Promise<void>;
  checkNormalModeAgain: () => Promise<void>;
  resetSession: () => void;
}

export function createInitialFirmwareFlasherState(): Pick<
  FirmwareFlasherState,
  | 'deviceReady'
  | 'deviceReason'
  | 'bootloaderCount'
  | 'flasherVerified'
  | 'flasherGateReason'
  | 'stage1Status'
  | 'stage1Progress'
  | 'backupImage'
  | 'backupSha256'
  | 'backupPayloadSha256'
  | 'backupTailSha256'
  | 'backupFileName'
  | 'backupReceiptName'
  | 'backupReceipt'
  | 'backupReverified'
  | 'stage1Message'
  | 'stage1Error'
  | 'stage2Status'
  | 'selectionKind'
  | 'patchCatalogCompatible'
  | 'patchCatalogReason'
  | 'patchRecipeOutputSha256'
  | 'selectedPatchIds'
  | 'selectedImage'
  | 'imageTrust'
  | 'userPin'
  | 'pinConfirmed'
  | 'targetImage'
  | 'targetSha256'
  | 'flashDiff'
  | 'stage2Message'
  | 'stage2Error'
  | 'stage3Status'
  | 'stage3Progress'
  | 'stage3TargetSha256'
  | 'readbackSha256'
  | 'confirmPhrase'
  | 'confirmWarning'
  | 'stage3Message'
  | 'stage3Error'
  | 'stage4Status'
  | 'stage4Message'
  | 'stage4Error'
  | 'stage4At'
> {
  return {
    deviceReady: false,
    deviceReason: 'Connect the controller in bootloader mode (2DC8:3208, page 0x008C).',
    bootloaderCount: 0,
    flasherVerified: false,
    flasherGateReason: null,
    stage1Status: 'locked',
    stage1Progress: null,
    backupImage: null,
    backupSha256: null,
    backupPayloadSha256: null,
    backupTailSha256: null,
    backupFileName: null,
    backupReceiptName: null,
    backupReceipt: null,
    backupReverified: false,
    stage1Message: null,
    stage1Error: null,
    stage2Status: 'locked',
    selectionKind: null,
    patchCatalogCompatible: false,
    patchCatalogReason:
      'Verify the Stage 1 stock backup to check patch catalog compatibility.',
    patchRecipeOutputSha256: {},
    selectedPatchIds: [],
    selectedImage: null,
    imageTrust: null,
    userPin: '',
    pinConfirmed: false,
    targetImage: null,
    targetSha256: null,
    flashDiff: null,
    stage2Message: null,
    stage2Error: null,
    stage3Status: 'locked',
    stage3Progress: null,
    stage3TargetSha256: null,
    readbackSha256: null,
    confirmPhrase: '',
    confirmWarning: false,
    stage3Message: null,
    stage3Error: null,
    stage4Status: 'locked',
    stage4Message: null,
    stage4Error: null,
    stage4At: null,
  };
}

/** In-memory only. Never persisted to IndexedDB or localStorage. */
let selectedFileBytes: Uint8Array | null = null;
let selectedParsedImage: ParsedFirmwareImage | null = null;

async function evaluateSelectedImage(set: (partial: Partial<FirmwareFlasherState>) => void, get: () => FirmwareFlasherState) {
  const state = get();
  if (state.selectionKind === 'patch') {
    return;
  }
  if (!state.selectedImage || !selectedParsedImage || !selectedFileBytes) {
    set({
      stage2Status: 'locked',
      imageTrust: null,
      targetImage: null,
      targetSha256: null,
      flashDiff: null,
      stage2Message: null,
      stage2Error: null,
    });
    return;
  }

  const trust = evaluateFirmwareTrust({
    fileSize: state.selectedImage.fileSize,
    sha256: state.selectedImage.sha256,
    userPin: state.userPin,
  });

  if (trust.status === 'blocked') {
    set({
      imageTrust: { status: 'blocked', label: 'Blocked', reason: trust.reason },
      targetImage: null,
      targetSha256: null,
      flashDiff: null,
      stage2Status: 'blocked',
      stage2Message: null,
      stage2Error: trust.reason,
    });
    return;
  }

  if (trust.status === 'allowlist') {
    const headerCheck = headerChecksMatch(trust.entry, selectedParsedImage);
    if (!headerCheck.ok) {
      set({
        imageTrust: { status: 'blocked', label: 'Blocked', reason: headerCheck.reason },
        targetImage: null,
        targetSha256: null,
        flashDiff: null,
        stage2Status: 'blocked',
        stage2Message: null,
        stage2Error: headerCheck.reason,
      });
      return;
    }
    set({
      imageTrust: {
        status: 'allowlist',
        label: `Verified allowlist: ${trust.entry.label}`,
      },
    });
  } else {
    if (!state.pinConfirmed) {
      set({
        imageTrust: {
          status: 'user-pin',
          label: 'User-pinned image (not on the allowlist)',
          reason: 'Confirm that you verified this SHA-256 from the release notes.',
        },
        targetImage: null,
        targetSha256: null,
        flashDiff: null,
        stage2Status: 'blocked',
        stage2Message: null,
        stage2Error: 'Confirm that you verified this SHA-256 from the release notes.',
      });
      return;
    }
    set({
      imageTrust: {
        status: 'user-pin',
        label: 'User-pinned image (not on the allowlist)',
      },
    });
  }

  if (!state.backupImage || !state.backupReverified) {
    set({
      targetImage: null,
      targetSha256: null,
      flashDiff: null,
      stage2Status: 'blocked',
      stage2Message: null,
      stage2Error: 'Verify the Stage 1 stock backup before comparing this firmware image.',
    });
    return;
  }

  const tail = state.backupImage.slice(0x12400);
  const assembled = assembleFlashImage(selectedParsedImage, tail);
  if (!assembled.ok) {
    set({
      targetImage: null,
      targetSha256: null,
      flashDiff: null,
      stage2Status: 'failed',
      stage2Message: null,
      stage2Error: assembled.reason,
    });
    return;
  }
  const target = assembled.image;
  const targetSha256 = await sha256Hex(target);
  const diff = computeFlashDiff(state.backupImage, target);
  if (diff.changedSectors.length === 0) {
    set({
      targetImage: target,
      targetSha256,
      flashDiff: diff,
      stage2Status: 'blocked',
      stage2Message: 'No changes to write. The selected image matches the current flash.',
      stage2Error: null,
      stage3Status: 'locked',
      stage3TargetSha256: null,
      readbackSha256: null,
      stage3Message: null,
      stage3Error: null,
      stage4Status: 'locked',
      stage4Message: null,
      stage4Error: null,
      stage4At: null,
    });
    return;
  }
  set({
    targetImage: target,
    targetSha256,
    flashDiff: diff,
    stage2Status: 'valid',
    stage2Message: `Image verified. ${diff.changedSectors.length} sector(s), ${diff.totalChangedBytes} changed byte(s).`,
    stage2Error: null,
    stage3Status: 'locked',
    stage3Progress: null,
    stage3TargetSha256: null,
    readbackSha256: null,
    stage3Message: null,
    stage3Error: null,
    stage4Status: 'locked',
    stage4Message: null,
    stage4Error: null,
    stage4At: null,
  });
}

async function refreshPatchCatalog(
  set: (partial: Partial<FirmwareFlasherState>) => void,
  get: () => FirmwareFlasherState,
): Promise<boolean> {
  const state = get();
  if (!state.backupImage || !state.backupPayloadSha256) {
    set({
      patchCatalogCompatible: false,
      patchCatalogReason:
        'Verify the Stage 1 stock backup to check patch catalog compatibility.',
      patchRecipeOutputSha256: {},
    });
    return false;
  }
  const expectedPayloadSha256 = getExpectedStockPayloadSha256();
  const compatibility = evaluatePatchCatalogCompatibility(
    state.backupPayloadSha256,
    expectedPayloadSha256,
  );
  if (!compatibility.compatible) {
    set({
      patchCatalogCompatible: false,
      patchCatalogReason: compatibility.reason,
      patchRecipeOutputSha256: {},
    });
    return false;
  }
  const outputs: Record<string, string> = {};
  for (const recipe of PATCH_RECIPES) {
    const built = await buildPatchedFlashImage({
      stockImage: state.backupImage,
      recipeIds: [recipe.id],
      expectedPayloadSha256,
    });
    if (built.ok) {
      outputs[recipe.id] = built.imageSha256;
    }
  }
  set({
    patchCatalogCompatible: true,
    patchCatalogReason: null,
    patchRecipeOutputSha256: outputs,
  });
  return true;
}

async function evaluatePatchSelection(
  set: (partial: Partial<FirmwareFlasherState>) => void,
  get: () => FirmwareFlasherState,
) {
  const state = get();
  if (state.selectionKind !== 'patch' || state.selectedPatchIds.length === 0) {
    return;
  }
  if (!state.backupImage || !state.backupReverified || !state.backupPayloadSha256) {
    set({
      selectedImage: null,
      imageTrust: null,
      targetImage: null,
      targetSha256: null,
      flashDiff: null,
      stage2Status: 'blocked',
      stage2Message: null,
      stage2Error: 'Verify the Stage 1 stock backup before applying catalog patches.',
    });
    return;
  }
  const built = await buildPatchedFlashImage({
    stockImage: state.backupImage,
    recipeIds: state.selectedPatchIds,
    expectedPayloadSha256: getExpectedStockPayloadSha256(),
  });
  if (!built.ok) {
    set({
      selectedImage: null,
      imageTrust: null,
      targetImage: null,
      targetSha256: null,
      flashDiff: null,
      stage2Status: 'blocked',
      stage2Message: null,
      stage2Error: built.reason,
      stage3Status: 'locked',
      stage3Progress: null,
      stage3TargetSha256: null,
      readbackSha256: null,
      stage3Message: null,
      stage3Error: null,
      stage4Status: 'locked',
      stage4Message: null,
      stage4Error: null,
      stage4At: null,
    });
    return;
  }
  const diff = computeFlashDiff(state.backupImage, built.image);
  const selectedImage: FlasherImageInfo = {
    fileName: `Community patches: ${built.appliedRecipes.map((recipe) => recipe.title).join(' + ')}`,
    fileSize: built.image.length,
    container: 'bin-full',
    sha256: built.payloadSha256,
  };
  const imageTrust: FlasherTrustView = {
    status: 'allowlist',
    label: 'Verified community patch catalog',
  };
  if (built.changedBytes === 0 || diff.changedSectors.length === 0) {
    set({
      selectedImage,
      imageTrust,
      targetImage: built.image,
      targetSha256: built.imageSha256,
      flashDiff: diff,
      stage2Status: 'blocked',
      stage2Message: 'No changes to write. The selected patches match the current flash.',
      stage2Error: null,
      stage3Status: 'locked',
      stage3Progress: null,
      stage3TargetSha256: null,
      readbackSha256: null,
      stage3Message: null,
      stage3Error: null,
      stage4Status: 'locked',
      stage4Message: null,
      stage4Error: null,
      stage4At: null,
    });
    return;
  }
  set({
    selectedImage,
    imageTrust,
    targetImage: built.image,
    targetSha256: built.imageSha256,
    flashDiff: diff,
    stage2Status: 'valid',
    stage2Message: `Community patches verified. ${diff.changedSectors.length} sector(s), ${diff.totalChangedBytes} changed byte(s).`,
    stage2Error: null,
    stage3Status: 'locked',
    stage3Progress: null,
    stage3TargetSha256: null,
    readbackSha256: null,
    stage3Message: null,
    stage3Error: null,
    stage4Status: 'locked',
    stage4Message: null,
    stage4Error: null,
    stage4At: null,
  });
}

export const useFirmwareFlasherStore = create<FirmwareFlasherState>((set, get) => ({
  ...createInitialFirmwareFlasherState(),

  syncDevice: () => {
    const device = resolveDevice();
    const flasherVerified = isFlasherVerifiedForBuiltin();
    const state = get();
    const nextStage1Status: FlasherStageStatus =
      state.stage1Status === 'in_progress' ||
      state.stage1Status === 'verified' ||
      state.stage1Status === 'failed'
        ? state.stage1Status
        : device.ready
          ? 'ready'
          : 'locked';
    set({
      deviceReady: device.ready,
      deviceReason: device.reason,
      bootloaderCount: device.count,
      flasherVerified,
      flasherGateReason: flasherVerified
        ? null
        : 'Firmware flash writes are disabled until hardware gate G3 passes for 8bitdo-u2c. Stage 1 readback and backup are available.',
      stage1Status: nextStage1Status,
    });
  },

  readStockFlash: async () => {
    const device = resolveDevice();
    if (!device.ready || !device.device) {
      set({ stage1Error: device.reason ?? 'Connect the bootloader device first.' });
      return;
    }
    selectedFileBytes = null;
    selectedParsedImage = null;
    set({
      stage1Status: 'in_progress',
      stage1Progress: {
        phase: 'identity',
        totalBytes: 0x13000,
        percent: 0,
      },
      stage1Error: null,
      stage1Message: null,
      backupReverified: false,
      stage2Status: 'locked',
      selectionKind: null,
      patchCatalogCompatible: false,
      patchCatalogReason:
        'Verify the Stage 1 stock backup to check patch catalog compatibility.',
      patchRecipeOutputSha256: {},
      selectedPatchIds: [],
      selectedImage: null,
      imageTrust: null,
      userPin: '',
      pinConfirmed: false,
      targetImage: null,
      targetSha256: null,
      flashDiff: null,
      stage2Message: null,
      stage2Error: null,
      stage3Status: 'locked',
      stage3Progress: null,
      stage3TargetSha256: null,
      readbackSha256: null,
      stage3Message: null,
      stage3Error: null,
      stage4Status: 'locked',
      stage4Message: null,
      stage4Error: null,
      stage4At: null,
    });
    const transport: BootloaderTransport = createTransport(device.device);
    let outcome;
    try {
      outcome = await readStockFlashPipeline({
        transport,
        onProgress: (progress) => set({ stage1Progress: mapProgress(progress) }),
      });
    } finally {
      try {
        await transport.close();
      } catch {
        // The device may already be gone.
      }
    }
    if (outcome.status === 'failed') {
      set({
        stage1Status: 'failed',
        stage1Progress: null,
        stage1Error: `Phase ${outcome.phase}: ${outcome.reason}`,
      });
      return;
    }
    const now = new Date();
    const fileName = flashBackupFilename('8bitdo-u2c', now);
    const receiptName = flashBackupReceiptFilename('8bitdo-u2c', now);
    const connectionDevice = useConnectionStore.getState().device;
    try {
      const { receipt } = await buildFlashBackupReceipt({
        manifestId: '8bitdo-u2c',
        image: outcome.result.image,
        fileName,
        createdAt: now,
        controller: {
          vendorId: connectionDevice?.vendorId ?? 0x2dc8,
          productId: connectionDevice?.productId ?? 0x3208,
          productName: connectionDevice?.productName || '8BitDo Ultimate 2C Bootloader',
        },
        bootloader: {
          vendorId: 0x2dc8,
          productId: 0x3208,
          usagePage: 0x008c,
          identity: outcome.result.identity,
          normalVendorId: 0x2dc8,
          normalProductId: 0x310a,
        },
      });
      downloadBytesFile(fileName, outcome.result.image);
      downloadTextFile(receiptName, serializeFlashBackupReceipt(receipt), 'application/json');
      set({
        stage1Status: 'ready',
        stage1Progress: null,
        backupImage: outcome.result.image,
        backupSha256: outcome.result.sha256,
        backupPayloadSha256: outcome.result.payloadSha256,
        backupTailSha256: outcome.result.tailSha256,
        backupFileName: fileName,
        backupReceiptName: receiptName,
        backupReceipt: receipt,
        backupReverified: false,
        stage1Error: null,
        stage1Message: `Stock flash read complete. Downloaded ${fileName} and its SHA-256 receipt. Re-select the saved .bin to verify the backup.`,
      });
      await refreshPatchCatalog(set, get);
    } catch (error) {
      set({
        stage1Status: 'failed',
        stage1Progress: null,
        stage1Error:
          error instanceof Error ? error.message : 'Could not build the backup receipt.',
      });
    }
  },

  reverifyBackup: async (bytes) => {
    const state = get();
    if (!state.backupImage || !state.backupSha256 || !state.backupReceipt) {
      set({
        stage1Error: 'Read the stock flash and download the backup before re-selecting it.',
        backupReverified: false,
      });
      return false;
    }
    const result = await verifyFlashBackupFile({
      bytes,
      expectedSha256: state.backupSha256,
      receipt: state.backupReceipt,
    });
    if (!result.ok) {
      selectedFileBytes = null;
      selectedParsedImage = null;
      set({
        backupReverified: false,
        stage1Status: 'failed',
        stage1Error: result.reason,
        stage1Message: null,
        stage2Status: 'locked',
        selectionKind: null,
        patchCatalogCompatible: false,
        patchCatalogReason: 'Stage 1 backup verification failed. The patch catalog stays locked.',
        patchRecipeOutputSha256: {},
        selectedPatchIds: [],
        selectedImage: null,
        imageTrust: null,
        targetImage: null,
        targetSha256: null,
        flashDiff: null,
        stage2Message: null,
        stage2Error: null,
        stage3Status: 'locked',
        stage3Progress: null,
        stage3TargetSha256: null,
        readbackSha256: null,
        stage3Message: null,
        stage3Error: null,
        stage4Status: 'locked',
        stage4Message: null,
        stage4Error: null,
        stage4At: null,
      });
      return false;
    }
    set({
      backupReverified: true,
      stage1Status: 'verified',
      stage1Error: null,
      stage1Message: 'Backup re-verified. SHA-256 matches the Stage 1 readback and receipt.',
    });
    await refreshPatchCatalog(set, get);
    if (get().selectionKind === 'patch' && get().selectedPatchIds.length > 0) {
      await evaluatePatchSelection(set, get);
    } else {
      await evaluateSelectedImage(set, get);
    }
    return true;
  },

  selectImage: async (bytes, fileName) => {
    selectedFileBytes = Uint8Array.from(bytes);
    set({ selectedPatchIds: [], selectionKind: 'file' });
    const parsed = parseFirmwareImage(selectedFileBytes);
    if (!parsed.ok) {
      selectedParsedImage = null;
      set({
        selectedImage: null,
        imageTrust: null,
        targetImage: null,
        targetSha256: null,
        flashDiff: null,
        stage2Status: 'failed',
        stage2Message: null,
        stage2Error: parsed.reason,
      });
      return;
    }
    selectedParsedImage = parsed.image;
    const fileSha256 = await sha256Hex(selectedFileBytes);
    set({
      selectedImage: {
        fileName,
        fileSize: selectedFileBytes.length,
        container: parsed.image.container,
        sha256: fileSha256,
      },
      stage2Error: null,
      stage2Message: null,
    });
    await evaluateSelectedImage(set, get);
  },

  togglePatch: async (recipeId) => {
    const state = get();
    if (!state.patchCatalogCompatible) {
      set({
        stage2Error:
          state.patchCatalogReason ??
          'Verify a stock v1.09 Stage 1 backup before selecting catalog patches.',
      });
      return;
    }
    if (!PATCH_RECIPES.some((recipe) => recipe.id === recipeId)) {
      return;
    }
    const nextIds = state.selectedPatchIds.includes(recipeId)
      ? state.selectedPatchIds.filter((id) => id !== recipeId)
      : [...state.selectedPatchIds, recipeId];
    selectedFileBytes = null;
    selectedParsedImage = null;
    const cleared = {
      userPin: '',
      pinConfirmed: false,
      selectedImage: null,
      imageTrust: null,
      targetImage: null,
      targetSha256: null,
      flashDiff: null,
      stage2Message: null,
      stage2Error: null,
      stage3Status: 'locked' as const,
      stage3Progress: null,
      stage3TargetSha256: null,
      readbackSha256: null,
      stage3Message: null,
      stage3Error: null,
      stage4Status: 'locked' as const,
      stage4Message: null,
      stage4Error: null,
      stage4At: null,
    };
    if (nextIds.length === 0) {
      set({
        ...cleared,
        selectedPatchIds: [],
        selectionKind: null,
        stage2Status: 'locked',
      });
      return;
    }
    set({
      ...cleared,
      selectedPatchIds: nextIds,
      selectionKind: 'patch',
    });
    await evaluatePatchSelection(set, get);
  },

  setUserPin: async (pin) => {
    set({ userPin: pin });
    await evaluateSelectedImage(set, get);
  },

  setPinConfirmed: async (confirmed) => {
    set({ pinConfirmed: confirmed });
    await evaluateSelectedImage(set, get);
  },

  setConfirmPhrase: (value) => set({ confirmPhrase: value }),

  setConfirmWarning: (value) => set({ confirmWarning: value }),

  executeFlash: async () => {
    const state = get();
    const gate = evaluateStage3Gate({
      deviceReady: state.deviceReady,
      flasherVerified: state.flasherVerified,
      stage1Verified: state.stage1Status === 'verified' && state.backupReverified,
      stage2Valid: state.stage2Status === 'valid',
      confirmPhrase: state.confirmPhrase,
      confirmWarning: state.confirmWarning,
    });
    if (!gate.ready) {
      set({ stage3Error: gate.reasons.join(' ') });
      return;
    }
    const device = resolveDevice();
    if (!device.ready || !device.device || !state.targetImage || !state.targetSha256 || !state.backupSha256) {
      set({ stage3Error: device.reason ?? 'No verified bootloader session is available.' });
      return;
    }
    set({
      stage3Status: 'in_progress',
      stage3Progress: { phase: 'identity', totalBytes: 0x13000, percent: 0 },
      stage3Error: null,
      stage3Message: null,
      stage3TargetSha256: null,
      readbackSha256: null,
      stage4Status: 'locked',
      stage4Message: null,
      stage4Error: null,
      stage4At: null,
    });
    const transport: BootloaderTransport = createTransport(device.device);
    let outcome;
    try {
      outcome = await executeGuardedWrite({
        transport,
        target: state.targetImage,
        targetSha256: state.targetSha256,
        expectedCurrentSha256: state.backupSha256,
        onProgress: (progress) => set({ stage3Progress: mapProgress(progress) }),
      });
    } finally {
      try {
        await transport.close();
      } catch {
        // The device may already be gone.
      }
    }
    if (outcome.status === 'failed') {
      set({
        stage3Status: 'failed',
        stage3Progress: null,
        stage3Error: formatFailure(outcome),
      });
      return;
    }
    set({
      stage3Status: 'verified',
      stage3Progress: {
        phase: 'verified',
        bytesWritten: 0x13000,
        totalBytes: 0x13000,
        percent: 100,
      },
      stage3TargetSha256: outcome.targetSha256,
      readbackSha256: outcome.readbackSha256,
      stage3Message: `Flash verified. ${outcome.changedSectors.length} sector(s), ${outcome.changedBytes} byte(s) written and read back.`,
      stage3Error: null,
      stage4Status: 'ready',
      stage4Message: null,
      stage4Error: null,
      stage4At: null,
    });
  },

  restoreStockBackup: async () => {
    const state = get();
    const gate = evaluateStage3Gate({
      deviceReady: state.deviceReady,
      flasherVerified: state.flasherVerified,
      stage1Verified: state.stage1Status === 'verified' && state.backupReverified,
      stage2Valid: true,
      confirmPhrase: state.confirmPhrase,
      confirmWarning: state.confirmWarning,
    });
    if (!gate.ready) {
      set({ stage3Error: gate.reasons.join(' ') });
      return;
    }
    const device = resolveDevice();
    if (!device.ready || !device.device || !state.backupImage || !state.backupSha256) {
      set({ stage3Error: device.reason ?? 'No verified Stage 1 stock backup is available.' });
      return;
    }
    set({
      stage3Status: 'in_progress',
      stage3Progress: { phase: 'restore-preflight', totalBytes: 0x13000, percent: 0 },
      stage3Error: null,
      stage3Message: null,
      stage3TargetSha256: null,
      readbackSha256: null,
      stage4Status: 'locked',
      stage4Message: null,
      stage4Error: null,
      stage4At: null,
    });
    const transport: BootloaderTransport = createTransport(device.device);
    let outcome;
    try {
      outcome = await executeGuardedWrite({
        transport,
        target: state.backupImage,
        targetSha256: state.backupSha256,
        onProgress: (progress) => set({ stage3Progress: mapProgress(progress) }),
      });
    } finally {
      try {
        await transport.close();
      } catch {
        // The device may already be gone.
      }
    }
    if (outcome.status === 'failed') {
      set({
        stage3Status: 'failed',
        stage3Progress: null,
        stage3Error: formatFailure(outcome),
      });
      return;
    }
    set({
      stage3Status: 'verified',
      stage3Progress: {
        phase: 'verified',
        bytesWritten: 0x13000,
        totalBytes: 0x13000,
        percent: 100,
      },
      stage3TargetSha256: state.backupSha256,
      readbackSha256: outcome.readbackSha256,
      stage3Message: 'Stage 1 stock backup restored and verified byte-for-byte.',
      stage3Error: null,
      stage4Status: 'ready',
      stage4Message: null,
      stage4Error: null,
      stage4At: null,
    });
  },

  runStage4Reset: async () => {
    const state = get();
    if (state.stage3Status !== 'verified') {
      set({ stage4Error: 'Verify Stage 3 before resetting the bootloader.' });
      return;
    }
    const device = resolveDevice();
    if (!device.ready || !device.device) {
      set({ stage4Error: device.reason ?? 'Reconnect the bootloader device before resetting.' });
      return;
    }
    if (state.stage4Status !== 'ready') {
      set({ stage4Error: 'Reset is already in progress or has finished. Use Check again.' });
      return;
    }
    set({
      stage4Status: 'in_progress',
      stage4Error: null,
      stage4Message: null,
    });
    const transport = createTransport(device.device);
    const watcher = createNormalModeWatcher({ pollIntervalMs: 200 });
    const outcome = await resetAndVerifyNormalMode({
      transport,
      timeoutMs: 15000,
      pollIntervalMs: 200,
      isNormalModePresent: watcher.isPresent,
      subscribe: watcher.subscribe,
    });
    if (outcome.status === 'failed') {
      set({
        stage4Status: 'failed',
        stage4Error: outcome.reason,
        stage4Message: null,
      });
      return;
    }
    set({
      stage4Status: 'verified',
      stage4Error: null,
      stage4Message: 'Normal mode re-enumerated: 2DC8:310A',
      stage4At: new Date().toISOString(),
    });
  },

  checkNormalModeAgain: async () => {
    set({ stage4Status: 'in_progress', stage4Error: null });
    const watcher = createNormalModeWatcher({ pollIntervalMs: 200 });
    const found = await waitForNormalMode({
      timeoutMs: 15000,
      pollIntervalMs: 200,
      isNormalModePresent: watcher.isPresent,
      subscribe: watcher.subscribe,
    });
    if (!found) {
      set({
        stage4Status: 'failed',
        stage4Error:
          'Normal mode 2DC8:310A is still not present. Check the cable and controller, then check again. No reset command was resent.',
        stage4Message: null,
      });
      return;
    }
    set({
      stage4Status: 'verified',
      stage4Error: null,
      stage4Message: 'Normal mode re-enumerated: 2DC8:310A',
      stage4At: new Date().toISOString(),
    });
  },

  resetSession: () => {
    selectedFileBytes = null;
    selectedParsedImage = null;
    set({ ...createInitialFirmwareFlasherState() });
    get().syncDevice();
  },
}));
