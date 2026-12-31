import type { DeviceManifest } from '../../domain/manifests';
import { DeviceManifestSchema } from '../../domain/manifests';
import type { HidIdentity } from '../drivers/types';
import { collectHidUsagePages } from '../drivers/types';
import { findManifestForHid } from './match';

export interface InspectedReport {
  kind: 'input' | 'output' | 'feature';
  reportId: number;
  lengthBytes: number | null;
}

export interface InspectedHidDevice {
  vendorId: number;
  productId: number;
  productName: string;
  usagePages: number[];
  reports: InspectedReport[];
}

type ReportEntryLike = { reportId?: number; byteLength?: number };

function collectionReports(identity: HidIdentity): InspectedReport[] {
  const found = new Map<string, InspectedReport>();
  const visit = (collection: unknown) => {
    if (!collection || typeof collection !== 'object') {
      return;
    }
    const anyCollection = collection as {
      inputReports?: readonly ReportEntryLike[];
      outputReports?: readonly ReportEntryLike[];
      featureReports?: readonly ReportEntryLike[];
      children?: readonly unknown[];
    };
    const add = (kind: InspectedReport['kind'], entries: readonly ReportEntryLike[] | undefined) => {
      for (const entry of entries ?? []) {
        if (typeof entry.reportId !== 'number' || entry.reportId <= 0) {
          continue;
        }
        const key = `${kind}:${entry.reportId}`;
        if (!found.has(key)) {
          found.set(key, {
            kind,
            reportId: entry.reportId,
            lengthBytes:
              typeof entry.byteLength === 'number' && entry.byteLength > 0 ? entry.byteLength : null,
          });
        }
      }
    };
    add('input', anyCollection.inputReports);
    add('output', anyCollection.outputReports);
    add('feature', anyCollection.featureReports);
    for (const child of anyCollection.children ?? []) {
      visit(child);
    }
  };
  for (const collection of identity.collections ?? []) {
    visit(collection);
  }
  return [...found.values()];
}

/** Minimal HID report-descriptor walk: extracts report IDs and bit lengths per report type. */
function reportMapReports(reportMap: HidIdentity['reportMap']): InspectedReport[] {
  if (!reportMap) {
    return [];
  }
  const bytes =
    reportMap instanceof ArrayBuffer
      ? new Uint8Array(reportMap)
      : ArrayBuffer.isView(reportMap)
        ? new Uint8Array(reportMap.buffer, reportMap.byteOffset, reportMap.byteLength)
        : null;
  if (!bytes) {
    return [];
  }
  const found = new Map<string, InspectedReport>();
  let reportSize = 0;
  let reportCount = 0;
  let reportId = 0;
  let index = 0;
  while (index < bytes.length) {
    const prefix = bytes[index];
    index += 1;
    if (prefix === 0xfe) {
      break;
    }
    const sizeCode = prefix & 0x03;
    const size = sizeCode === 3 ? 4 : sizeCode;
    if (index + size > bytes.length) {
      break;
    }
    let value = 0;
    for (let offset = 0; offset < size; offset += 1) {
      value |= bytes[index + offset]! << (8 * offset);
    }
    index += size;
    const type = (prefix >> 2) & 0x03;
    const tag = (prefix >> 4) & 0x0f;
    if (type === 1) {
      if (tag === 7) {
        reportSize = value;
      } else if (tag === 9) {
        reportCount = value;
      } else if (tag === 8) {
        reportId = value;
      }
    } else if (type === 0) {
      const kind = tag === 8 ? 'input' : tag === 9 ? 'output' : tag === 11 ? 'feature' : null;
      if (!kind || reportId <= 0) {
        continue;
      }
      const key = `${kind}:${reportId}`;
      const bitLength = reportSize * reportCount;
      const existing = found.get(key);
      if (existing) {
        existing.lengthBytes =
          existing.lengthBytes !== null && bitLength > 0
            ? existing.lengthBytes + Math.ceil(bitLength / 8)
            : existing.lengthBytes;
      } else {
        found.set(key, {
          kind,
          reportId,
          lengthBytes: bitLength > 0 ? Math.ceil(bitLength / 8) : null,
        });
      }
    }
  }
  return [...found.values()];
}

/** Read-only descriptor inspection. Never opens or sends to the device. */
export function inspectHidDevice(identity: HidIdentity): InspectedHidDevice {
  const reports = new Map<string, InspectedReport>();
  for (const report of [...collectionReports(identity), ...reportMapReports(identity.reportMap)]) {
    const key = `${report.kind}:${report.reportId}`;
    const existing = reports.get(key);
    if (!existing || (existing.lengthBytes === null && report.lengthBytes !== null)) {
      reports.set(key, report);
    }
  }
  return {
    vendorId: identity.vendorId ?? 0,
    productId: identity.productId ?? 0,
    productName: identity.productName?.trim() || 'HID device',
    usagePages: collectHidUsagePages(identity),
    reports: [...reports.values()].sort(
      (left, right) => left.kind.localeCompare(right.kind) || left.reportId - right.reportId,
    ),
  };
}

export interface ManifestDraftInput {
  inspected: InspectedHidDevice;
  matchedManifest: DeviceManifest | null;
  now?: Date;
}

/** Builds a safe custom draft manifest from inspection facts. Never invents onboard offsets. */
export function buildManifestDraft(input: ManifestDraftInput): DeviceManifest {
  const { inspected, matchedManifest } = input;
  const id = `draft-${inspected.vendorId.toString(16).padStart(4, '0')}-${inspected.productId
    .toString(16)
    .padStart(4, '0')}`;
  const name = `${inspected.productName} (draft)`.slice(0, 80);
  const usagePages =
    inspected.usagePages.length > 0 ? inspected.usagePages.slice(0, 8) : undefined;
  const probes =
    matchedManifest?.probes && matchedManifest.probes.length > 0
      ? matchedManifest.probes.map((probe) => ({ ...probe, readOnly: true as const }))
      : undefined;
  const draft = {
    format: 'open2c-device-manifest',
    version: 1,
    id,
    name,
    evidence: 'generated-draft',
    origin: 'custom',
    match: {
      vendorId: inspected.vendorId,
      productIds: [inspected.productId],
      ...(usagePages ? { usagePages, filterUsagePages: usagePages } : {}),
    },
    capabilities: {
      readVerified: false,
      writeVerified: false,
      readOnlyProbes: Boolean(probes),
      telemetry: false,
    },
    writeReason: 'Custom draft. Persistent writes stay disabled until a hardware-verified built-in manifest is added.',
    ...(probes ? { probes } : {}),
    ...(matchedManifest?.onboard ? { onboard: matchedManifest.onboard } : {}),
    display: {
      connectionModes: ['WebHID'],
      protocolSummary: `Draft manifest generated from read-only inspection of ${inspected.productName}.`,
      telemetry: [
        'Read-only descriptor inspection',
        ...(probes ? ['Opt-in allowlisted read-only probes'] : []),
      ],
      preview: [],
      onboardWrites: [],
      limitations: [
        'Generated draft. Hardware capture is required before any write path is enabled.',
        ...(matchedManifest?.onboard ? [] : ['Unknown onboard record schema.']),
      ],
      safety: ['Custom manifests never enable persistent writes.'],
    },
  };
  return DeviceManifestSchema.parse(draft);
}

export function findMatchedManifestForInspected(
  inspected: InspectedHidDevice,
  manifests: readonly DeviceManifest[],
): DeviceManifest | null {
  const matched = findManifestForHid(manifests, {
    vendorId: inspected.vendorId,
    productId: inspected.productId,
    productName: inspected.productName,
    collections: [],
  });
  return matched && !matched.match.fallback ? matched : null;
}
