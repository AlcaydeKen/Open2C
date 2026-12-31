import { useState } from 'react';
import { CircleAlert, Download, LoaderCircle, Play, ScanSearch, ShieldCheck } from 'lucide-react';
import { Panel } from '../../components/ui/Panel';
import type { DeviceManifest } from '../../domain/manifests';
import type { ProbeDevice } from '../../device/hid/transport';
import {
  MANIFEST_PROBE_TIMEOUT_MS,
  runManifestReadOnlyProbes,
  type ManifestProbeResult,
} from '../../device/hid/manifestProbes';
import {
  buildManifestDraft,
  inspectHidDevice,
  type InspectedHidDevice,
} from '../../device/manifests/inspect';
import { findManifestForHid } from '../../device/manifests/match';
import { downloadTextFile } from '../../lib/download';
import { cx } from '../../lib/utils';
import {
  getActiveHidDevice,
  hidIdentityFromDevice,
  useConnectionStore,
} from '../../stores/connectionStore';
import { useManifestsStore } from '../../stores/manifestsStore';

const secondaryButtonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line bg-surface/40 px-4 py-2 text-sm font-medium text-ink transition duration-150 ease-out hover:border-line-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';

function formatHex(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
}

function formatReportId(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(2, '0')}`;
}

export function ProbeWizard() {
  const device = useConnectionStore((state) => state.device);
  const connected = useConnectionStore((state) => state.status === 'connected');
  const builtin = useManifestsStore((state) => state.builtin);
  const custom = useManifestsStore((state) => state.custom);
  const [inspected, setInspected] = useState<InspectedHidDevice | null>(null);
  const [matchedManifest, setMatchedManifest] = useState<DeviceManifest | null>(null);
  const [probeResults, setProbeResults] = useState<ManifestProbeResult[] | null>(null);
  const [confirmCustomProbe, setConfirmCustomProbe] = useState(false);
  const [busy, setBusy] = useState<'inspect' | 'probe' | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleInspect = () => {
    setError(null);
    setStatus(null);
    setProbeResults(null);
    setConfirmCustomProbe(false);
    const activeHid = getActiveHidDevice();
    if (!connected || !device || !activeHid) {
      setError('Connect a WebHID controller before inspecting it.');
      return;
    }
    setBusy('inspect');
    try {
      const identity = hidIdentityFromDevice(
        activeHid as HIDDevice & { reportMap?: ArrayBuffer | ArrayBufferView | null },
      );
      const nextInspected = inspectHidDevice(identity);
      const candidate = findManifestForHid([...builtin, ...custom], identity);
      setInspected(nextInspected);
      setMatchedManifest(candidate && !candidate.match.fallback ? candidate : null);
      setStatus('Read-only inspection complete. No reports were sent.');
    } catch (inspectError) {
      setError(
        inspectError instanceof Error ? inspectError.message : 'Could not inspect this device.',
      );
    } finally {
      setBusy(null);
    }
  };

  const handleRunProbes = async () => {
    const probes = matchedManifest?.probes ?? [];
    const activeHid = getActiveHidDevice();
    if (!connected || !activeHid) {
      setError('Connect the controller again before running probes.');
      return;
    }
    if (probes.length === 0) {
      setError('No allowlisted read-only probes are declared for this device.');
      return;
    }
    if (matchedManifest?.origin === 'custom' && !confirmCustomProbe) {
      setError('Confirm the custom manifest probe action first.');
      return;
    }
    setBusy('probe');
    setError(null);
    setStatus(null);
    try {
      const results = await runManifestReadOnlyProbes(
        activeHid as unknown as ProbeDevice,
        probes,
        { timeoutMs: MANIFEST_PROBE_TIMEOUT_MS },
      );
      setProbeResults(results);
      setStatus(
        `Sent ${results.length} allowlisted read-only probe(s). No write, commit, or erase command was sent.`,
      );
    } catch (probeError) {
      setError(
        probeError instanceof Error ? probeError.message : 'The read-only probes did not complete.',
      );
    } finally {
      setBusy(null);
    }
  };

  const handleExport = () => {
    if (!inspected) {
      setError('Inspect a device first.');
      return;
    }
    try {
      const draft = buildManifestDraft({ inspected, matchedManifest });
      downloadTextFile('device-manifest.json', `${JSON.stringify(draft, null, 2)}\n`, 'application/json');
      setError(null);
      setStatus(
        'Exported device-manifest.json as a custom draft. Imported drafts stay unverified and cannot enable writes.',
      );
    } catch (exportError) {
      setError(
        exportError instanceof Error ? exportError.message : 'Could not build the manifest draft.',
      );
    }
  };

  const probes = matchedManifest?.probes ?? [];

  return (
    <Panel title="Probe & Ready New Device">
      <p className="text-xs text-muted">
        A safe, read-only discovery flow. Inspect WebHID collections and reports, run allowlisted
        probes only when you ask, and export a device-manifest.json draft. Nothing is sent on
        connect or inspect.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={secondaryButtonClass}
          disabled={!connected || !device || busy !== null}
          onClick={handleInspect}
        >
          {busy === 'inspect' ? (
            <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
          ) : (
            <ScanSearch aria-hidden="true" className="h-4 w-4" />
          )}
          Inspect device
        </button>
        {inspected ? (
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={() => {
              setInspected(null);
              setMatchedManifest(null);
              setProbeResults(null);
              setStatus(null);
              setError(null);
            }}
          >
            Clear inspection
          </button>
        ) : null}
      </div>
      {!connected || !device ? (
        <p className="mt-2 text-xs text-muted">Connect a WebHID controller to inspect it.</p>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
        >
          <CircleAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
      {status ? (
        <p
          role="status"
          className="mt-3 rounded-xl border border-brand/25 bg-brand/10 px-3 py-2 text-xs text-brand"
        >
          {status}
        </p>
      ) : null}

      {inspected ? (
        <div className="mt-4 space-y-4" data-wizard-inspected="true">
          <dl className="grid gap-2 text-xs sm:grid-cols-2">
            <div className="rounded-xl border border-line/80 bg-canvas/50 p-2.5">
              <dt className="text-[10px] font-semibold tracking-wide text-muted uppercase">
                Candidate manifest
              </dt>
              <dd className="mt-1 text-sm font-semibold text-ink">
                {matchedManifest
                  ? `${matchedManifest.name} (${matchedManifest.origin}, ${matchedManifest.evidence})`
                  : 'No manifest match'}
              </dd>
            </div>
            <div className="rounded-xl border border-line/80 bg-canvas/50 p-2.5">
              <dt className="text-[10px] font-semibold tracking-wide text-muted uppercase">
                Device
              </dt>
              <dd className="mt-1 font-mono text-[11px] break-all text-ink">
                {formatHex(inspected.vendorId)}:{formatHex(inspected.productId).slice(2)} ·{' '}
                {inspected.productName}
              </dd>
            </div>
            <div className="rounded-xl border border-line/80 bg-canvas/50 p-2.5">
              <dt className="text-[10px] font-semibold tracking-wide text-muted uppercase">
                Usage pages
              </dt>
              <dd className="mt-1 font-mono text-[11px] text-ink">
                {inspected.usagePages.length > 0
                  ? inspected.usagePages.map(formatHex).join(', ')
                  : 'None detected'}
              </dd>
            </div>
            <div className="rounded-xl border border-line/80 bg-canvas/50 p-2.5">
              <dt className="text-[10px] font-semibold tracking-wide text-muted uppercase">
                Reports
              </dt>
              <dd className="mt-1 font-mono text-[11px] text-ink">
                {inspected.reports.length > 0
                  ? inspected.reports
                      .map(
                        (report) =>
                          `${report.kind} ${formatReportId(report.reportId)}${
                            report.lengthBytes !== null ? ` (${report.lengthBytes} B)` : ''
                          }`,
                      )
                      .join(', ')
                  : 'None declared in collections or report map'}
              </dd>
            </div>
            <div className="rounded-xl border border-line/80 bg-canvas/50 p-2.5 sm:col-span-2">
              <dt className="text-[10px] font-semibold tracking-wide text-muted uppercase">
                Onboard memory slot schema
              </dt>
              <dd className="mt-1 text-xs text-ink">
                {matchedManifest?.onboard
                  ? `${matchedManifest.onboard.recordLength} bytes, ${matchedManifest.onboard.slotCount} slot(s), ${matchedManifest.onboard.slots.reduce(
                      (total, slot) => total + 1 + slot.fields.length,
                      0,
                    )} allowlisted field(s).`
                  : 'Unknown — needs hardware capture. The draft will not invent offsets.'}
              </dd>
            </div>
          </dl>

          <div className="rounded-xl border border-line/80 bg-canvas/40 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">
                  Read-only probes
                </h3>
                <p className="mt-0.5 text-xs text-muted">
                  {probes.length > 0
                    ? probes
                        .map(
                          (probe) =>
                            `${probe.id}: ${formatReportId(probe.outputReportId)} ${probe.commandHex.toUpperCase()}`,
                        )
                        .join(' · ')
                    : 'No allowlisted read-only probes are declared for this device.'}
                </p>
              </div>
              <button
                type="button"
                className={cx(secondaryButtonClass, 'min-h-9 px-3 py-1.5 text-xs')}
                disabled={
                  probes.length === 0 ||
                  busy !== null ||
                  (matchedManifest?.origin === 'custom' && !confirmCustomProbe)
                }
                onClick={() => void handleRunProbes()}
              >
                {busy === 'probe' ? (
                  <LoaderCircle aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play aria-hidden="true" className="h-3.5 w-3.5" />
                )}
                Run read-only probes
              </button>
            </div>
            {matchedManifest?.origin === 'custom' && probes.length > 0 ? (
              <label className="mt-2 flex items-start gap-2 text-xs text-warn">
                <input
                  type="checkbox"
                  checked={confirmCustomProbe}
                  onChange={(event) => setConfirmCustomProbe(event.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5"
                />
                <span>I confirm sending only allowlisted read-only probes from this custom manifest.</span>
              </label>
            ) : null}
            {probeResults ? (
              <ul className="mt-3 space-y-1.5 text-xs">
                {probeResults.map((result) => (
                  <li
                    key={result.id}
                    className="rounded-lg border border-line/80 bg-surface/60 p-2 font-mono text-[11px]"
                  >
                    <span className="font-semibold text-ink">{result.id}</span> ·{' '}
                    {result.requestHex} → {result.replyHex ?? 'no reply'}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={handleExport}
            >
              <Download aria-hidden="true" className="h-4 w-4" />
              Export device-manifest.json
            </button>
            <span className="flex items-center gap-1.5 text-[11px] text-muted">
              <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 text-brand" />
              Export is a custom draft. Persistent writes stay off.
            </span>
          </div>
        </div>
      ) : null}
    </Panel>
  );
}
