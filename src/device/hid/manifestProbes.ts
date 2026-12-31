import type { DeviceManifestProbe } from '../../domain/manifests';
import { bytesToHex, hexToBytes } from '../protocol/codecs';
import { ProbeTransport, type ProbeDevice, type ProbeReportObserver } from './transport';

export const MANIFEST_PROBE_TIMEOUT_MS = 500;

export interface ManifestProbeResult {
  id: DeviceManifestProbe['id'];
  requestHex: string;
  replyHex: string | null;
}

/**
 * Runs allowlisted read-only probe commands declared by a manifest. Only
 * entries with readOnly: true are sent. Opens the device and always closes it.
 */
export async function runManifestReadOnlyProbes(
  device: ProbeDevice,
  probes: readonly DeviceManifestProbe[],
  options: { timeoutMs?: number; onReport?: ProbeReportObserver } = {},
): Promise<ManifestProbeResult[]> {
  const timeoutMs = options.timeoutMs ?? MANIFEST_PROBE_TIMEOUT_MS;
  const safeProbes = probes.filter((probe) => probe.readOnly === true);
  if (safeProbes.length === 0) {
    return [];
  }
  const transport = new ProbeTransport(device, options.onReport);
  await transport.open();
  const results: ManifestProbeResult[] = [];
  try {
    for (const probe of safeProbes) {
      const command = hexToBytes(probe.commandHex);
      const requestHex = `${probe.outputReportId.toString(16).padStart(2, '0').toUpperCase()} ${bytesToHex(command).toUpperCase()}`;
      const result = await transport.sendProbe(command, {
        timeoutMs,
        replyReportId: probe.inputReportId,
        outputReportId: probe.outputReportId,
      });
      results.push({
        id: probe.id,
        requestHex,
        replyHex: result.reply ? bytesToHex(result.reply) : null,
      });
    }
    return results;
  } finally {
    await transport.close();
  }
}
