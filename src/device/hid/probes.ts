import {
  bytesToHex,
  formatFirmware,
  isC1Reply,
  parseIdentifyFirmware,
} from '../protocol/codecs';
import { C1_COMMAND, IDENTIFY_COMMAND, VENDOR_OUT_REPORT_ID } from '../protocol/reports';
import { ProbeTransport, type ProbeDevice, type ProbeReportObserver } from './transport';

export const PROBE_TIMEOUT_MS = 500;

function requestLabels() {
  const prefix = [VENDOR_OUT_REPORT_ID];
  return {
    identify: bytesToHex(Uint8Array.from([...prefix, ...IDENTIFY_COMMAND])),
    c1: bytesToHex(Uint8Array.from([...prefix, ...C1_COMMAND])),
  };
}

export interface IdentifyProbeResult {
  requestHex: string;
  replyHex: string | null;
  firmwareByte: number | null;
  firmwareLabel: string | null;
}

export interface C1ProbeResult {
  requestHex: string;
  replyHex: string | null;
  matched: boolean;
}

export interface DeviceProbeResults {
  identify: IdentifyProbeResult;
  c1: C1ProbeResult;
}

/**
 * Runs the two approved read-only probes: identify first, then c1.
 * Opens the device, sends only report 0x81 probes, and always closes it.
 */
export async function runReadOnlyProbes(
  device: ProbeDevice,
  options: { timeoutMs?: number; onReport?: ProbeReportObserver } = {},
): Promise<DeviceProbeResults> {
  const timeoutMs = options.timeoutMs ?? PROBE_TIMEOUT_MS;
  const labels = requestLabels();
  const transport = new ProbeTransport(device, options.onReport);

  await transport.open();
  try {
    const identifyReply = (await transport.sendProbe(IDENTIFY_COMMAND, { timeoutMs })).reply;
    const c1Reply = (await transport.sendProbe(C1_COMMAND, { timeoutMs })).reply;

    const firmwareByte = identifyReply ? parseIdentifyFirmware(identifyReply) : null;

    return {
      identify: {
        requestHex: labels.identify,
        replyHex: identifyReply ? bytesToHex(identifyReply) : null,
        firmwareByte,
        firmwareLabel: firmwareByte !== null ? formatFirmware(firmwareByte) : null,
      },
      c1: {
        requestHex: labels.c1,
        replyHex: c1Reply ? bytesToHex(c1Reply) : null,
        matched: c1Reply ? isC1Reply(c1Reply) : false,
      },
    };
  } finally {
    await transport.close();
  }
}
