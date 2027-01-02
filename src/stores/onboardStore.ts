import { create } from 'zustand';
import {
  getActiveHidDevice,
  useConnectionStore,
} from './connectionStore';
import { useLogStore } from './logStore';
import type { BackupController, OnboardBackup, OnboardOperationRecord } from '../domain/onboard';
import {
  createUltimate2Backup,
  ultimate2Allowlist,
  ultimate2FieldFor,
} from '../device/onboard/8bitdo-u2-wireless';
import {
  backupFilename,
  compareBackupToCurrent,
  parseOnboardBackupText,
  serializeOnboardBackup,
} from '../device/onboard/backup';
import { computeByteDiff, type ByteDiff } from '../device/onboard/diff';
import { executeOnboardWrite, evaluateWriteGate } from '../device/onboard/engine';
import { bytesEqual, sha256Hex } from '../device/onboard/sha256';
import { Ultimate2HidTransport, type OnboardHidDevice } from '../device/onboard/transport';
import type {
  OnboardTransport,
  WriteGateRequirements,
  WriteOutcome,
  WritePhase,
} from '../device/onboard/types';
import {
  U2_DONGLE_PRODUCT_ID,
  U2_DONGLE_CONFIG_PAGE,
  U2_WIRED_PRODUCT_ID,
  U2_WIRED_CONFIG_PAGE,
} from '../device/drivers/8bitdo-u2-wireless';
import { isUltimate2WriteVerified } from '../device/drivers/8bitdo-u2-wireless';
import type { Ultimate2TriggerRange } from '../device/protocol/ultimate2';
import {
  U2_CONFIG_RECORD_LENGTH,
  applyUltimate2Edits,
  parseUltimate2Config,
  type Ultimate2SlotConfig,
} from '../device/protocol/ultimate2';
import { downloadTextFile } from '../lib/download';

declare global {
  interface Window {
    __open2cMockHid?: {
      onboardVerified?: boolean;
      firmwareFlasherVerified?: boolean;
      firmwarePatchCatalogStockSha256?: string;
    };
  }
}

export interface OnboardSlotDraft {
  index: number;
  name: string;
  leftStart: number;
  leftEnd: number;
  rightStart: number;
  rightEnd: number;
}

export interface OnboardConfirmState {
  saved: boolean;
  changes: boolean;
  risk: boolean;
  typed: string;
}

export interface DeviceBackupReadiness {
  downloaded: boolean;
  reverified: boolean;
  matchesBaseline: boolean;
}

export const CONFIRM_WORD = 'WRITE';

const EMPTY_CONFIRM: OnboardConfirmState = {
  saved: false,
  changes: false,
  risk: false,
  typed: '',
};

function slotDraftsFrom(slots: Ultimate2SlotConfig[]): OnboardSlotDraft[] {
  return slots.map((slot) => ({
    index: slot.index,
    name: slot.name,
    leftStart: slot.triggerRange.leftStart,
    leftEnd: slot.triggerRange.leftEnd,
    rightStart: slot.triggerRange.rightStart,
    rightEnd: slot.triggerRange.rightEnd,
  }));
}

function triggerRangeOf(draft: OnboardSlotDraft): Ultimate2TriggerRange {
  return {
    leftStart: draft.leftStart,
    leftEnd: draft.leftEnd,
    rightStart: draft.rightStart,
    rightEnd: draft.rightEnd,
  };
}

/**
 * E2E/dev-only hook. The Playwright mock HID adapter sets this flag so the
 * mock write flow can run. Production builds have DEV=false, so this never
 * enables writes on real hardware.
 */
function isTestOnboardVerified(): boolean {
  if (!import.meta.env.DEV || typeof window === 'undefined') {
    return false;
  }
  return window.__open2cMockHid?.onboardVerified === true;
}

export interface OnboardState {
  initialized: boolean;
  driverId: string | null;
  controllerName: string | null;
  firmwareLabel: string | null;
  writeReady: boolean;
  writeReason: string | null;
  hasRecord: boolean;
  baseline: Uint8Array | null;
  proposed: Uint8Array | null;
  slots: OnboardSlotDraft[] | null;
  backup: OnboardBackup | null;
  backupFilename: string | null;
  backupDownloaded: boolean;
  backupReverified: boolean;
  backupMatchesBaseline: boolean;
  diff: ByteDiff | null;
  phase: WritePhase;
  error: string | null;
  status: string | null;
  confirmOpen: boolean;
  confirm: OnboardConfirmState;
  pendingAction: 'write' | 'restore' | null;
  outcome: WriteOutcome | null;
  operations: OnboardOperationRecord[];
  deviceBackups: Record<string, DeviceBackupReadiness>;
  syncConnection: () => Promise<void>;
  endSession: () => Promise<void>;
  createBackup: () => Promise<void>;
  reverifyBackupText: (text: string) => Promise<boolean>;
  updateSlot: (slotIndex: number, patch: Partial<OnboardSlotDraft>) => void;
  prepareWrite: () => Promise<boolean>;
  openConfirm: () => void;
  closeConfirm: () => void;
  setConfirm: (patch: Partial<OnboardConfirmState>) => void;
  executePending: () => Promise<void>;
  prepareRestore: () => Promise<boolean>;
  cancelWrite: () => void;
  clearError: () => void;
}

export function createInitialOnboardState(): Pick<
  OnboardState,
  | 'initialized'
  | 'driverId'
  | 'controllerName'
  | 'firmwareLabel'
  | 'writeReady'
  | 'writeReason'
  | 'hasRecord'
  | 'baseline'
  | 'proposed'
  | 'slots'
  | 'backup'
  | 'backupFilename'
  | 'backupDownloaded'
  | 'backupReverified'
  | 'backupMatchesBaseline'
  | 'diff'
  | 'phase'
  | 'error'
  | 'status'
  | 'confirmOpen'
  | 'confirm'
  | 'pendingAction'
  | 'outcome'
  | 'operations'
  | 'deviceBackups'
> {
  return {
    initialized: false,
    driverId: null,
    controllerName: null,
    firmwareLabel: null,
    writeReady: false,
    writeReason: null,
    hasRecord: false,
    baseline: null,
    proposed: null,
    slots: null,
    backup: null,
    backupFilename: null,
    backupDownloaded: false,
    backupReverified: false,
    backupMatchesBaseline: false,
    diff: null,
    phase: 'idle',
    error: null,
    status: null,
    confirmOpen: false,
    confirm: { ...EMPTY_CONFIRM },
    pendingAction: null,
    outcome: null,
    operations: [],
    deviceBackups: {},
  };
}

let transport: OnboardTransport | null = null;
let sessionDevice: HIDDevice | null = null;
let verifiedBackupSections: Record<string, Uint8Array> | null = null;
let controllerMeta: BackupController | null = null;
let descriptorSha = '';
let cancelRequested = false;
/** Guards stale async session work across disconnects and React StrictMode remounts. */
let sessionEpoch = 0;

interface StoredDeviceBackup extends DeviceBackupReadiness {
  backup: OnboardBackup | null;
  filename: string | null;
  sections: Record<string, Uint8Array> | null;
}

/** Per-device backup progress so switching controllers keeps each readiness pipeline. */
const perDeviceBackups = new Map<string, StoredDeviceBackup>();

function backupSummaryMap(): Record<string, DeviceBackupReadiness> {
  const summary: Record<string, DeviceBackupReadiness> = {};
  for (const [key, entry] of perDeviceBackups) {
    summary[key] = {
      downloaded: entry.downloaded,
      reverified: entry.reverified,
      matchesBaseline: entry.matchesBaseline,
    };
  }
  return summary;
}

function updateDeviceBackup(key: string | null, snapshot: Partial<StoredDeviceBackup>): void {
  if (!key) {
    return;
  }
  const current: StoredDeviceBackup = perDeviceBackups.get(key) ?? {
    downloaded: false,
    reverified: false,
    matchesBaseline: false,
    backup: null,
    filename: null,
    sections: null,
  };
  perDeviceBackups.set(key, { ...current, ...snapshot });
  useOnboardStore.setState({ deviceBackups: backupSummaryMap() });
}

function pruneDeviceBackups(activeKeys: readonly string[]): void {
  const keep = new Set(activeKeys);
  let changed = false;
  for (const key of [...perDeviceBackups.keys()]) {
    if (!keep.has(key)) {
      perDeviceBackups.delete(key);
      changed = true;
    }
  }
  if (changed) {
    useOnboardStore.setState({ deviceBackups: backupSummaryMap() });
  }
}

function resetModuleSession() {
  transport = null;
  sessionDevice = null;
  verifiedBackupSections = null;
  controllerMeta = null;
  descriptorSha = '';
  cancelRequested = false;
}

function describeRecordOffsets(offset: number): string {
  return ultimate2FieldFor(offset);
}

function recordOperation(record: OnboardOperationRecord) {
  useOnboardStore.setState((state) => ({
    operations: [record, ...state.operations].slice(0, 25),
  }));
  // Log metadata only, never full backup contents. The report log is opt-in.
  useLogStore.getState().recordHidReport('out', 0x81, new TextEncoder().encode(JSON.stringify({
    onboard: record.action,
    result: record.result,
    changedBytes: record.changedBytes ?? 0,
  }).slice(0, 128)));
}

async function readCurrentRecord(currentTransport: OnboardTransport): Promise<Uint8Array> {
  const record = await currentTransport.readRecord();
  if (record.length !== U2_CONFIG_RECORD_LENGTH) {
    throw new Error('The controller returned an unexpected config record length.');
  }
  return record;
}

export const useOnboardStore = create<OnboardState>((set, get) => {
  const syncConnection = async () => {
    const connection = useConnectionStore.getState();
    const deviceInfo = connection.device;
    const device = getActiveHidDevice();
    pruneDeviceBackups(connection.connectedDevices.map((item) => item.key));
    if (connection.status !== 'connected' || !device || !deviceInfo) {
      if (transport) {
        await get().endSession();
      }
      if (!get().initialized) {
        set({
          ...createInitialOnboardState(),
          initialized: true,
          writeReason: 'Connect a controller to view onboard tools.',
        });
      } else if (get().driverId) {
        // Keep the latest reason and record visible but drop the session.
        set({
          initialized: true,
          writeReady: false,
          hasRecord: false,
          baseline: null,
          proposed: null,
          slots: null,
          diff: null,
          phase: 'idle',
          confirmOpen: false,
          status: null,
          writeReason:
            get().writeReason ?? 'The controller disconnected. Reconnect to continue.',
        });
      }
      return;
    }
    if (sessionDevice === device && get().initialized && get().driverId) {
      return;
    }
    // Start a new session for a newly connected device.
    if (transport) {
      await get().endSession();
    }
    const activeEpoch = ++sessionEpoch;
    resetModuleSession();
    sessionDevice = device;
    cancelRequested = false;
    const activeKey = connection.activeDeviceKey;
    const storedBackup = activeKey ? perDeviceBackups.get(activeKey) : undefined;
    if (storedBackup?.sections) {
      verifiedBackupSections = storedBackup.sections;
    }

    const productId = deviceInfo.productId;
    const usagePages = deviceInfo.usagePages;
    const configEndpointOk =
      deviceInfo.driverId === '8bitdo-u2-wireless' &&
      ((productId === U2_WIRED_PRODUCT_ID && usagePages.includes(U2_WIRED_CONFIG_PAGE)) ||
        (productId === U2_DONGLE_PRODUCT_ID && usagePages.includes(U2_DONGLE_CONFIG_PAGE)));

    let writeReason: string | null = null;
    if (deviceInfo.driverId !== '8bitdo-u2-wireless') {
      writeReason =
        deviceInfo.writeReason ??
        (deviceInfo.driverId === '8bitdo-u2c'
          ? 'Stock Ultimate 2C v1.09 is read-only. Use the opt-in unlock workflow only after a verified stock backup.'
          : 'This driver has no onboard write support.');
    } else if (!configEndpointOk) {
      writeReason =
        deviceInfo.writeReason ??
        'No documented config endpoint is exposed on this interface (needs 0xFF7A on 310B or 0xFFA0 on 6013).';
    }

    const writeReady =
      configEndpointOk && (isUltimate2WriteVerified() || isTestOnboardVerified());

    const baseState = {
      ...createInitialOnboardState(),
      deviceBackups: backupSummaryMap(),
      initialized: true,
      driverId: deviceInfo.driverId ?? null,
      controllerName:
        deviceInfo.driverLabel ?? deviceInfo.productName ?? 'Controller',
      firmwareLabel: connection.probes?.identify.firmwareLabel ?? 'Protocol reference',
      backup: storedBackup?.backup ?? null,
      backupFilename: storedBackup?.filename ?? null,
      backupDownloaded: storedBackup?.downloaded ?? false,
      backupReverified: storedBackup?.reverified ?? false,
      backupMatchesBaseline: storedBackup?.matchesBaseline ?? false,
      writeReady,
      writeReason: writeReady
        ? null
        : (writeReason ??
          deviceInfo.writeReason ??
          'Onboard writes are disabled until hardware verification gates G1 and G2 pass for this firmware and descriptor.'),
    };

    if (!writeReady) {
      set(baseState);
      return;
    }

    const nextTransport = new Ultimate2HidTransport(device as unknown as OnboardHidDevice);
    transport = nextTransport;
    const digest = await sha256Hex(
      new TextEncoder().encode(
        JSON.stringify({
          vendorId: deviceInfo.vendorId,
          productId: deviceInfo.productId,
          usagePages: deviceInfo.usagePages,
        }),
      ),
    );
    if (activeEpoch !== sessionEpoch) {
      if (transport === nextTransport) {
        resetModuleSession();
      }
      try {
        await nextTransport.close();
      } catch {
        // The session was closed by a newer mount or disconnect.
      }
      return;
    }
    descriptorSha = digest;
    controllerMeta = {
      vendorId: deviceInfo.vendorId,
      productId: deviceInfo.productId,
      productName: deviceInfo.productName || '8BitDo Ultimate 2 Wireless',
      firmwareLabel: baseState.firmwareLabel ?? 'protocol-reference',
      transport: productId === U2_DONGLE_PRODUCT_ID ? 'dongle' : 'usb',
    };
    try {
      const record = await readCurrentRecord(nextTransport);
      if (activeEpoch !== sessionEpoch) {
        if (transport === nextTransport) {
          resetModuleSession();
        }
        try {
          await nextTransport.close();
        } catch {
          // The session was closed by a newer mount or disconnect.
        }
        return;
      }
      const slots = parseUltimate2Config(record);
      if (!slots) {
        set({ ...baseState, writeReady: false, error: 'The config record could not be parsed.' });
        return;
      }
      set({
        ...baseState,
        hasRecord: true,
        baseline: record,
        proposed: Uint8Array.from(record),
        slots: slotDraftsFrom(slots),
      });
    } catch (error) {
      set({
        ...baseState,
        writeReady: false,
        error: error instanceof Error ? error.message : 'Could not read the config record.',
      });
    }
  };

  const endSession = async () => {
    sessionEpoch += 1;
    cancelRequested = true;
    const activeTransport = transport;
    resetModuleSession();
    if (activeTransport instanceof Ultimate2HidTransport) {
      try {
        await activeTransport.close();
      } catch {
        // The device may already be gone.
      }
    }
    set({
      ...createInitialOnboardState(),
      deviceBackups: backupSummaryMap(),
    });
  };

  const rebuildProposedFromSlots = (drafts: OnboardSlotDraft[]) => {
    const baseline = get().baseline;
    if (!baseline) {
      return;
    }
    const result = applyUltimate2Edits(
      baseline,
      drafts.map((draft) => ({
        slotIndex: draft.index,
        name: draft.name,
        triggerRange: triggerRangeOf(draft),
      })),
    );
    if (result.ok) {
      set({ proposed: result.record, diff: null, error: null, phase: 'idle', outcome: null });
    } else {
      set({ error: result.reason });
    }
  };

  const createBackup = async () => {
    const state = get();
    const activeTransport = transport;
    if (!state.writeReady || !activeTransport || !controllerMeta) {
      set({ error: state.writeReason ?? 'Onboard writes are not enabled for this controller.' });
      return;
    }
    const deviceKey = useConnectionStore.getState().activeDeviceKey;
    try {
      const record = await readCurrentRecord(activeTransport);
      const backup = await createUltimate2Backup({
        controller: controllerMeta,
        descriptorSha256: descriptorSha,
        config: record,
      });
      const filename = backupFilename('8bitdo-u2-wireless', state.firmwareLabel ?? 'unknown');
      downloadTextFile(filename, serializeOnboardBackup(backup), 'application/json');
      verifiedBackupSections = null;
      updateDeviceBackup(deviceKey, {
        downloaded: true,
        reverified: false,
        matchesBaseline: false,
        backup,
        filename,
        sections: null,
      });
      set({
        deviceBackups: backupSummaryMap(),
        backup,
        backupFilename: filename,
        backupDownloaded: true,
        backupReverified: false,
        backupMatchesBaseline: false,
        error: null,
        status: `Full backup downloaded as ${filename}. Re-select that file to verify it before any write.`,
      });
      recordOperation({
        at: new Date().toISOString(),
        driverId: '8bitdo-u2-wireless',
        firmwareLabel: state.firmwareLabel ?? 'unknown',
        action: 'backup',
        result: 'ok',
        backupSha256: backup.sha256,
      });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Could not create the backup.' });
    }
  };

  const reverifyBackupText = async (text: string) => {
    const state = get();
    const deviceKey = useConnectionStore.getState().activeDeviceKey;
    const failReverify = (error: string) => {
      updateDeviceBackup(deviceKey, {
        reverified: false,
        matchesBaseline: false,
        sections: null,
      });
      set({
        deviceBackups: backupSummaryMap(),
        backupReverified: false,
        backupMatchesBaseline: false,
        error,
      });
    };
    if (!state.backup) {
      set({ error: 'Download a full backup first, then re-select that file.' });
      return false;
    }
    const parsed = await parseOnboardBackupText(text);
    if (!parsed.ok) {
      failReverify(parsed.reason);
      return false;
    }
    if (
      parsed.backup.sha256 !== state.backup.sha256 ||
      parsed.backup.driverId !== state.backup.driverId
    ) {
      failReverify('The selected file does not match the backup captured in this session.');
      return false;
    }
    const activeTransport = transport;
    if (!activeTransport) {
      set({ error: 'Reconnect the controller to verify the backup.' });
      return false;
    }
    try {
      const current = await readCurrentRecord(activeTransport);
      const match = compareBackupToCurrent(parsed.sections, { config: current });
      if (!match.matches) {
        failReverify(match.reason ?? 'The current controller record differs from the backup.');
        return false;
      }
      verifiedBackupSections = parsed.sections;
      updateDeviceBackup(deviceKey, {
        reverified: true,
        matchesBaseline: true,
        sections: parsed.sections,
      });
      set({
        deviceBackups: backupSummaryMap(),
        backupReverified: true,
        backupMatchesBaseline: true,
        error: null,
        status: 'Backup verified and matches the current controller record.',
      });
      return true;
    } catch (error) {
      failReverify(
        error instanceof Error ? error.message : 'Could not verify the backup against the controller.',
      );
      return false;
    }
  };

  const prepareWrite = async () => {
    const state = get();
    if (!state.writeReady || !transport || !state.baseline || !state.proposed) {
      set({ error: state.writeReason ?? 'Onboard writes are not enabled for this controller.' });
      return false;
    }
    if (!state.backupDownloaded) {
      set({ error: 'Download the full backup before preparing a write.' });
      return false;
    }
    if (!state.backupReverified || !state.backupMatchesBaseline) {
      set({ error: 'Re-select and verify the downloaded backup file before preparing a write.' });
      return false;
    }
    try {
      const diff = await computeByteDiff(state.baseline, state.proposed, {
        allowlist: ultimate2Allowlist,
        fieldFor: describeRecordOffsets,
      });
      if (diff.protectedOffsets.length > 0) {
        set({
          error: 'The proposed change touches protected bytes. Only allowlisted fields can be written.',
        });
        return false;
      }
      if (diff.changedBytes === 0) {
        set({ diff, error: 'No changes to write. Edit a profile name or trigger range first.' });
        return false;
      }
      set({
        diff,
        phase: 'diff',
        error: null,
        status: `${diff.changedBytes} changed byte(s). Review the diff, then continue to confirmation.`,
      });
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Could not compare the records.' });
      return false;
    }
  };

  const openConfirm = () => {
    const state = get();
    if (!state.diff || state.diff.changedBytes === 0 || state.diff.protectedOffsets.length > 0) {
      set({ error: 'Prepare a valid non-empty diff first.' });
      return;
    }
    if (!state.backupReverified || !state.backupMatchesBaseline) {
      set({ error: 'Re-select and verify the downloaded backup file first.' });
      return;
    }
    set({
      confirmOpen: true,
      confirm: { ...EMPTY_CONFIRM },
      pendingAction: state.pendingAction ?? 'write',
      phase: 'confirm',
      error: null,
    });
  };

  const closeConfirm = () => {
    const state = get();
    set({
      confirmOpen: false,
      confirm: { ...EMPTY_CONFIRM },
      phase: state.phase === 'confirm' ? (state.diff ? 'diff' : 'idle') : state.phase,
    });
  };

  const executePending = async () => {
    const state = get();
    const activeTransport = transport;
    const action = state.pendingAction ?? 'write';
    if (!activeTransport || !state.baseline || !state.proposed || !state.diff) {
      set({ error: 'No prepared change to write.' });
      return;
    }
    const gate: WriteGateRequirements = {
      writeVerified: state.writeReady,
      identityMatches: state.writeReady,
      firmwareMatches: state.writeReady,
      descriptorMatches: state.writeReady,
      activeSession: useConnectionStore.getState().status === 'connected',
      backupDownloaded: state.backupDownloaded,
      backupReverified: state.backupReverified,
      backupMatchesBaseline: state.backupMatchesBaseline,
      diffNonEmpty: state.diff.changedBytes > 0 && state.diff.protectedOffsets.length === 0,
      confirmationComplete:
        state.confirm.saved &&
        state.confirm.changes &&
        state.confirm.risk &&
        state.confirm.typed.trim() === CONFIRM_WORD,
    };
    const gateResult = evaluateWriteGate(gate);
    if (!gateResult.ok) {
      set({ error: gateResult.reasons.join(' '), phase: 'failed' });
      return;
    }
    const baseline = state.baseline;
    const proposed = state.proposed;
    cancelRequested = false;
    set({ confirmOpen: false, confirm: { ...EMPTY_CONFIRM }, outcome: null, error: null });
    const outcome = await executeOnboardWrite({
      transport: activeTransport,
      gate,
      baseline,
      proposed,
      allowlist: ultimate2Allowlist,
      fieldFor: describeRecordOffsets,
      shouldCancel: () => cancelRequested,
      isDisconnected: () => useConnectionStore.getState().status !== 'connected',
      onPhase: (phase) => set({ phase }),
    });
    const baseOperation = {
      at: new Date().toISOString(),
      driverId: '8bitdo-u2-wireless',
      firmwareLabel: state.firmwareLabel ?? 'unknown',
      action: action === 'restore' ? ('restore' as const) : ('write' as const),
      changedBytes: outcome.changedBytes ?? state.diff.changedBytes,
      backupSha256: state.backup?.sha256,
      currentSha256: outcome.currentSha256 ?? state.diff.currentSha256,
      proposedSha256: outcome.proposedSha256 ?? state.diff.proposedSha256,
    };
    if (outcome.status === 'verified') {
      const slots = parseUltimate2Config(proposed);
      const nextBackupMatches = action === 'restore';
      const nextDownloaded = action === 'restore' ? state.backupDownloaded : false;
      const nextReverified = action === 'restore' ? state.backupReverified : false;
      updateDeviceBackup(useConnectionStore.getState().activeDeviceKey, {
        downloaded: nextDownloaded,
        reverified: nextReverified,
        matchesBaseline: nextBackupMatches,
        backup: state.backup,
        filename: state.backupFilename,
        sections: action === 'restore' ? verifiedBackupSections : null,
      });
      set({
        deviceBackups: backupSummaryMap(),
        baseline: Uint8Array.from(proposed),
        proposed: Uint8Array.from(proposed),
        slots: slots ? slotDraftsFrom(slots) : state.slots,
        diff: null,
        phase: 'verified',
        outcome,
        pendingAction: null,
        backupDownloaded: nextDownloaded,
        backupReverified: nextReverified,
        backupMatchesBaseline: nextBackupMatches,
        status:
          action === 'restore'
            ? 'Restore verified. The controller record matches the saved backup.'
            : 'Write verified. Make a new backup before the next write.',
      });
      recordOperation({ ...baseOperation, result: 'ok' });
      return;
    }
    if (outcome.status === 'cancelled') {
      set({
        phase: 'cancelled',
        outcome,
        pendingAction: null,
        status: 'Write cancelled before commit. Nothing was committed.',
        error: null,
      });
      recordOperation({ ...baseOperation, result: 'cancelled', reason: outcome.reason });
      return;
    }
    set({
      phase: 'failed',
      outcome,
      pendingAction: null,
      error: outcome.reason ?? 'The write stopped before it was verified.',
    });
    recordOperation({
      ...baseOperation,
      result: 'failed',
      reason: outcome.reason,
    });
  };

  const prepareRestore = async () => {
    const state = get();
    const activeTransport = transport;
    if (!state.writeReady || !activeTransport || !state.backup || !verifiedBackupSections) {
      set({ error: 'Verify a downloaded backup before restoring.' });
      return false;
    }
    const target = verifiedBackupSections.config;
    if (!target) {
      set({ error: 'The backup has no config section.' });
      return false;
    }
    try {
      const current = await readCurrentRecord(activeTransport);
      const diff = await computeByteDiff(current, target, {
        allowlist: ultimate2Allowlist,
        fieldFor: describeRecordOffsets,
      });
      if (diff.protectedOffsets.length > 0) {
        set({
          error: 'The restore touches protected bytes. The restore is blocked.',
        });
        return false;
      }
      if (diff.changedBytes === 0) {
        set({ status: 'The controller already matches the saved backup.', error: null });
        return false;
      }
      set({
        baseline: current,
        proposed: target,
        slots: state.slots,
        diff,
        pendingAction: 'restore',
        phase: 'confirm',
        error: null,
        status: 'Review the restore diff and confirm with the same opt-in dialog.',
      });
      return true;
    } catch (error) {
      set({ error: error instanceof Error ? error.message : 'Could not prepare the restore.' });
      return false;
    }
  };

  return {
    ...createInitialOnboardState(),

    syncConnection,

    endSession,

    createBackup,

    reverifyBackupText,

    updateSlot: (slotIndex, patch) => {
      const state = get();
      if (!state.slots) {
        return;
      }
      const nextSlots = state.slots.map((slot) =>
        slot.index === slotIndex ? { ...slot, ...patch } : slot,
      );
      set({ slots: nextSlots });
      rebuildProposedFromSlots(nextSlots);
    },

    prepareWrite,

    openConfirm,

    closeConfirm,

    setConfirm: (patch) => {
      set((state) => ({ confirm: { ...state.confirm, ...patch } }));
    },

    executePending,

    prepareRestore,

    cancelWrite: () => {
      const state = get();
      if (state.phase === 'confirm') {
        get().closeConfirm();
        return;
      }
      if (state.phase === 'write' || state.phase === 'read-back' || state.phase === 'read') {
        cancelRequested = true;
        set({ status: 'Cancelling before commit...' });
        return;
      }
      if (state.phase === 'commit' || state.phase === 'verify') {
        set({ error: 'The commit already started and cannot be cancelled.' });
      }
    },

    clearError: () => set({ error: null }),
  };
});

export function canConfirmWrite(confirm: OnboardConfirmState): boolean {
  return (
    confirm.saved && confirm.changes && confirm.risk && confirm.typed.trim() === CONFIRM_WORD
  );
}

/** Snapshot helper used by unit tests to compare baseline/proposed bytes. */
export function onboardBytesEqual(left: Uint8Array | null, right: Uint8Array | null): boolean {
  if (!left || !right) {
    return false;
  }
  return bytesEqual(left, right);
}
