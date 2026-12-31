import type { CapabilityTier } from './types';

export type EvidenceStatus = 'Hardware verified' | 'Protocol reference — capture pending' | 'Fallback only';

export interface ControllerCatalogEntry {
  driverId: string;
  name: string;
  vidPids: readonly string[];
  connectionModes: readonly string[];
  tier: CapabilityTier;
  tierLabel: string;
  evidence: EvidenceStatus;
  protocolSummary: string;
  reports: readonly string[];
  commands: readonly string[];
  telemetry: readonly string[];
  preview: readonly string[];
  write: readonly string[];
  limitations: readonly string[];
  safety: readonly string[];
}

/** Pure, offline catalog of every registered driver. No network data. */
export const CONTROLLER_CATALOG: readonly ControllerCatalogEntry[] = [
  {
    driverId: '8bitdo-u2c',
    name: '8BitDo Ultimate 2C',
    vidPids: ['2DC8:310A'],
    connectionModes: ['Wired USB'],
    tier: 'vendor-read-only',
    tierLabel: 'Vendor Read-Only Telemetry',
    evidence: 'Hardware verified',
    protocolSummary:
      'Vendor usage page 0xFF7A with output report 0x81 and input report 0x02. Stock v1.09 answers only the identify and c1 read-only probes.',
    reports: ['Output 0x81: identify, c1 probe', 'Input 0x02: probe replies'],
    commands: ['Identify: 81 05 00 21 01', 'c1: 81 05 c1 00'],
    telemetry: ['Firmware label (identify reply)', 'c1 echo check'],
    preview: [],
    write: ['Unavailable on stock v1.09', 'Opt-in unlock workflow requires a verified stock bootloader backup'],
    limitations: [
      'No host config channel on stock v1.09.',
      '2.4 GHz dongle and Bluetooth are untested for probes.',
    ],
    safety: [
      'Read-only on stock firmware.',
      'Custom firmware unlock is opt-in, separate, and blocked without a verified stock backup.',
    ],
  },
  {
    driverId: 'sony-dualsense',
    name: 'Sony DualSense',
    vidPids: ['054C:0CE6'],
    connectionModes: ['Wired USB', 'Bluetooth (Gamepad API fallback)'],
    tier: 'vendor-read-only',
    tierLabel: 'Vendor Read-Only Telemetry',
    evidence: 'Protocol reference — capture pending',
    protocolSummary:
      'USB input report 0x01 (64 bytes) and firmware feature report 0x20. Volatile preview uses output report 0x02 with a neutral report on stop.',
    reports: [
      'Input 0x01: battery byte 53, touch points 33-40, trigger status 42/43',
      'Feature 0x20: firmware version',
      'Output 0x02: volatile lightbar, player LEDs, rumble, trigger effect preview',
    ],
    commands: ['getFeatureReport(0x20)', 'sendReport(0x02, preview payload)', 'neutral reset report'],
    telemetry: ['Battery percent and charging state', 'Two touchpad points on 1920x1080', 'Hardware trigger status'],
    preview: ['Lightbar RGB', 'Player LEDs', 'Weak/strong rumble 0-100%', 'Trigger effect presets: off, feedback, weapon'],
    write: [],
    limitations: [
      'No persistent DualSense configuration.',
      'Bluetooth DualSense stays on the Gamepad API fallback in v2.0.0.',
      'Preview resets on stop, disconnect, tab close, or unmount.',
    ],
    safety: [
      'Feature 0x20 is read-only. Pairing info, serials, and MAC addresses are not read.',
      'Preview is volatile and never stored or classified as Onboard Read/Write.',
    ],
  },
  {
    driverId: '8bitdo-u2-wireless',
    name: '8BitDo Ultimate 2 Wireless',
    vidPids: ['2DC8:6012', '2DC8:310B', '2DC8:6013'],
    connectionModes: ['Wired USB (310B)', '2.4 GHz dongle (6013)', 'DInput identity (6012)'],
    tier: 'vendor-read-only',
    tierLabel: 'Vendor Read-Only Telemetry',
    evidence: 'Protocol reference — capture pending',
    protocolSummary:
      'Config channel: usage page 0xFF7A on 310B or 0xFFA0 on 6013, output 0x81 / input 0x02, 64-byte packets, 1592-byte config record with 3 slots. 6012 has no proven config transport.',
    reports: [
      'Request: 81 04 | cmd | sub | len | crc | total | offset | data',
      'Answer: 02 04 | cmd | len | crc | total | offset | data',
    ],
    commands: ['Device info', 'Read config', 'Write config', 'Commit to flash', 'Pause/resume input', 'Macro read/write/erase 0x102/0x103/0x104'],
    telemetry: ['3 profile slots', 'Profile names (UTF-16BE)', 'Trigger ranges at 176 + 8s'],
    preview: [],
    write: ['Profile name', 'Trigger ranges', 'Compiled macros (allowlisted button steps)'],
    limitations: [
      'Writes stay disabled until G1 hardware capture and G2 write verification pass.',
      '2DC8:6012 falls back to the Gamepad API when no config endpoint is verified.',
    ],
    safety: [
      'Every write requires a full backup, SHA-256 re-verification, byte diff, confirmation, and read-back.',
      'Protected bytes are rejected. No arbitrary hex editing.',
    ],
  },
  {
    driverId: 'universal-gamepad',
    name: 'Universal Gamepad',
    vidPids: ['Any Gamepad API controller', 'Generic HID gamepad'],
    connectionModes: ['Gamepad API', 'Generic HID collection'],
    tier: 'universal-gamepad',
    tierLabel: 'Universal Gamepad Fallback',
    evidence: 'Fallback only',
    protocolSummary:
      'Standard Gamepad API mapping with no HID open and no vendor report sends. Live input drives the tester, analyzers, macros, and health scorecard.',
    reports: ['Gamepad API state only'],
    commands: [],
    telemetry: ['Live axes, triggers, and buttons'],
    preview: [],
    write: [],
    limitations: ['No vendor telemetry or onboard writes.', 'Non-standard mappings use a best-effort input hint.'],
    safety: ['No HID session is opened and no probe is sent.'],
  },
];

export function getCatalogEntry(driverId: string): ControllerCatalogEntry | null {
  return CONTROLLER_CATALOG.find((entry) => entry.driverId === driverId) ?? null;
}
