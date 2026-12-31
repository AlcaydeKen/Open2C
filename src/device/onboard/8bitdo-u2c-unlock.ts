/**
 * Pure gates for the opt-in 8BitDo Ultimate 2C custom firmware unlock workflow.
 * Open2C v2.0.0 never bundles, downloads, or flashes firmware images.
 */

export const U2C_BOOTLOADER_VENDOR_ID = 0x2dc8;
export const U2C_BOOTLOADER_PRODUCT_ID = 0x3208;
export const U2C_BOOTLOADER_USAGE_PAGE = 0x008c;
export const U2C_STOCK_PRODUCT_ID = 0x310a;
export const U2C_USAGE_PAGE = 0xff7a;
export const U2C_STOCK_FIRMWARE_BYTE = 0x6d;
export const U2C_STOCK_FIRMWARE_LABEL = 'v1.09';

export const U2C_WARNINGS: readonly string[] = [
  'This is an advanced, opt-in flow separate from normal read-only use.',
  'Custom firmware voids your warranty and can brick the controller.',
  'Custom firmware can trigger anti-cheat or online-game bans.',
  'A verified full stock backup is required. No backup means no unlock.',
  'Open2C does not bundle, download, or flash firmware images.',
];

export interface UnlockContext {
  vendorId: number;
  productId: number;
  usagePage: number;
  firmwareByte: number | null;
  firmwareLabel: string | null;
  descriptorSha256: string | null;
  verifiedDescriptorSha256: string | null;
  verifiedFirmwareByte: number | null;
}

export type GateStatus = 'ready' | 'blocked';

export interface UnlockGateResult {
  status: GateStatus;
  reasons: string[];
}

/** Step 1 preflight: wired 2dc8:310a at 0xFF7A, stock v1.09, verified fixture. */
export function evaluateUnlockPreflight(context: UnlockContext): UnlockGateResult {
  const reasons: string[] = [];
  if (context.vendorId !== U2C_BOOTLOADER_VENDOR_ID || context.productId !== U2C_STOCK_PRODUCT_ID) {
    reasons.push('Connect a wired 8BitDo Ultimate 2C (2dc8:310a) to start the unlock workflow.');
  }
  if (context.usagePage !== U2C_USAGE_PAGE) {
    reasons.push('The vendor config usage page 0xFF7A is required.');
  }
  if (context.firmwareByte !== U2C_STOCK_FIRMWARE_BYTE || context.firmwareLabel !== U2C_STOCK_FIRMWARE_LABEL) {
    reasons.push('Unknown firmware. Only stock v1.09 can enter this flow.');
  }
  if (
    context.verifiedFirmwareByte === null ||
    context.verifiedFirmwareByte !== context.firmwareByte
  ) {
    reasons.push('The firmware does not match the verified fixture. The flow stops here.');
  }
  if (
    !context.descriptorSha256 ||
    !context.verifiedDescriptorSha256 ||
    context.descriptorSha256 !== context.verifiedDescriptorSha256
  ) {
    reasons.push('The HID descriptor digest is not verified for this unit. The flow stops here.');
  }
  return { status: reasons.length === 0 ? 'ready' : 'blocked', reasons };
}

export interface BootloaderContext {
  productId: number;
  usagePage: number;
  bootloaderReadVerified: boolean;
}

/** Step 2 stock backup: requires a verified bootloader flash read path. */
export function evaluateStockBackupGate(context: BootloaderContext): UnlockGateResult {
  const reasons: string[] = [];
  if (
    context.productId !== U2C_BOOTLOADER_PRODUCT_ID ||
    context.usagePage !== U2C_BOOTLOADER_USAGE_PAGE
  ) {
    reasons.push('Bootloader mode (2dc8:3208, usage page 0x008C) was not detected.');
  }
  if (!context.bootloaderReadVerified) {
    reasons.push(
      'The bootloader read path is not verified for this unit. A safe stock backup is unavailable, so the unlock is blocked.',
    );
  }
  return { status: reasons.length === 0 ? 'ready' : 'blocked', reasons };
}

export interface UnlockStep {
  id: 'preflight' | 'backup' | 'guide' | 'verify';
  title: string;
  status: 'pending' | 'ready' | 'blocked' | 'done';
  detail: string;
}

export const U2C_GUIDE_STEPS: readonly string[] = [
  '1. Keep the controller wired. Do not unplug it during any firmware step.',
  '2. Download and keep the stock backup file. Record its SHA-256.',
  '3. Use only a trusted external flashing tool that you choose. Open2C does not download or flash firmware.',
  '4. Enter the SHA-256 of the firmware file you selected so it is recorded in your backup notes.',
  '5. Flash externally, then reconnect in normal mode.',
  '6. Reconnect and run post-unlock verification: identify, custom marker, descriptor digest, and config read.',
];

export const U2C_EXTERNAL_TOOL_LINKS: readonly { label: string; url: string }[] = [
  { label: 'Open2C repository notes (plain text, no fetch)', url: 'https://github.com/AlcaydeKen/Open2C' },
];

export interface UnlockWorkflowInput {
  context: UnlockContext;
  bootloader: BootloaderContext;
  firmwareFileSha256?: string;
  customFirmwareVerified?: boolean;
}

/** Builds the visible unlock steps. Bootloader backup and flashing stay blocked until verified. */
export function buildUnlockSteps(input: UnlockWorkflowInput): UnlockStep[] {
  const preflight = evaluateUnlockPreflight(input.context);
  const backup = evaluateStockBackupGate(input.bootloader);
  return [
    {
      id: 'preflight',
      title: 'Step 1 — Preflight',
      status: preflight.status === 'ready' ? 'ready' : 'blocked',
      detail:
        preflight.status === 'ready'
          ? 'Wired Ultimate 2C stock v1.09 with a verified descriptor.'
          : preflight.reasons.join(' '),
    },
    {
      id: 'backup',
      title: 'Step 2 — Stock backup',
      status: backup.status === 'ready' ? 'ready' : 'blocked',
      detail:
        backup.status === 'ready'
          ? 'Bootloader flash read is verified. Read, hash, and download the full stock backup.'
          : backup.reasons.join(' '),
    },
    {
      id: 'guide',
      title: 'Step 3 — Unlock guide',
      status: preflight.status === 'ready' && backup.status === 'ready' ? 'ready' : 'blocked',
      detail: input.firmwareFileSha256
        ? `External firmware SHA-256 recorded: ${input.firmwareFileSha256}`
        : 'Enter the SHA-256 of the external firmware file before flashing externally.',
    },
    {
      id: 'verify',
      title: 'Step 4 — Post-unlock verification',
      status: input.customFirmwareVerified ? 'done' : 'pending',
      detail: input.customFirmwareVerified
        ? 'Known custom-firmware marker and descriptor digest verified. Config read is available.'
        : 'Reconnect, identify, and confirm the known custom-firmware marker and descriptor digest. Writes stay disabled until then.',
    },
  ];
}

export interface RecoveryStateInput {
  detected: 'bootloader' | 'normal' | 'none';
  backupFilename?: string | null;
  backupSha256?: string | null;
  bootloaderWriteVerified: boolean;
  bootloaderReadVerified: boolean;
}

export interface RecoveryState {
  bootloaderDetected: boolean;
  normalWritesBlocked: boolean;
  restoreAvailable: boolean;
  backupLabel: string;
  steps: string[];
}

/** Bootloader recovery guidance. Restore is offered only when the write path is verified. */
export function buildRecoveryState(input: RecoveryStateInput): RecoveryState {
  const bootloaderDetected = input.detected === 'bootloader';
  const restoreAvailable = bootloaderDetected && input.bootloaderWriteVerified;
  const steps: string[] = [];
  if (bootloaderDetected) {
    steps.push('Bootloader mode detected (2dc8:3208, usage page 0x008C). Normal writes are blocked.');
    steps.push(
      input.backupFilename
        ? `Saved stock backup: ${input.backupFilename}${input.backupSha256 ? ` (SHA-256 ${input.backupSha256})` : ''}`
        : 'No saved stock backup was found. Use the documented external recovery steps.',
    );
    if (restoreAvailable) {
      steps.push('Restore stock firmware with the verified backup using the guarded restore path.');
    } else if (!input.bootloaderReadVerified) {
      steps.push(
        'This bootloader path is not verified. Open2C does not send unknown bootloader commands, erase, or program commands. Use the documented external recovery steps.',
      );
    } else {
      steps.push(
        'The bootloader write path is not verified. Use the documented external recovery steps and do not erase or program outside the verified restore path.',
      );
    }
  } else {
    steps.push('No bootloader device detected.');
    steps.push('If the controller does not boot, reconnect it wired and check for 2dc8:3208.');
  }
  return {
    bootloaderDetected,
    normalWritesBlocked: bootloaderDetected,
    restoreAvailable,
    backupLabel: input.backupFilename ?? 'None',
    steps,
  };
}
