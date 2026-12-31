import { ShieldAlert, TriangleAlert } from 'lucide-react';
import {
  U2C_EXTERNAL_TOOL_LINKS,
  U2C_GUIDE_STEPS,
  U2C_STOCK_FIRMWARE_BYTE,
  U2C_USAGE_PAGE,
  U2C_WARNINGS,
  buildUnlockSteps,
  type UnlockContext,
} from '../../device/onboard/8bitdo-u2c-unlock';
import { cx } from '../../lib/utils';
import { useConnectionStore } from '../../stores/connectionStore';

const statusClass: Record<string, string> = {
  ready: 'border-ok/30 bg-ok/10 text-ok',
  done: 'border-ok/30 bg-ok/10 text-ok',
  blocked: 'border-danger/30 bg-danger/10 text-danger',
  pending: 'border-warn/30 bg-warn/10 text-warn',
};

export function UnlockWorkflow() {
  const device = useConnectionStore((state) => state.device);
  const probes = useConnectionStore((state) => state.probes);
  const status = useConnectionStore((state) => state.status);

  const connected = status === 'connected' && Boolean(device);
  const usagePage = device?.usagePages.includes(U2C_USAGE_PAGE)
    ? U2C_USAGE_PAGE
    : (device?.usagePages[0] ?? 0);
  const context: UnlockContext = {
    vendorId: device?.vendorId ?? 0,
    productId: device?.productId ?? 0,
    usagePage,
    firmwareByte: probes?.identify.firmwareByte ?? null,
    firmwareLabel: probes?.identify.firmwareLabel ?? null,
    // Descriptor digests are recorded in G1. Until then preflight stays blocked.
    descriptorSha256: null,
    verifiedDescriptorSha256: null,
    verifiedFirmwareByte: U2C_STOCK_FIRMWARE_BYTE,
  };
  const steps = buildUnlockSteps({
    context,
    bootloader: {
      productId: device?.productId ?? 0,
      usagePage,
      bootloaderReadVerified: false,
    },
  });

  return (
    <div className="space-y-4">
      <p className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2.5 text-sm text-danger">
        <TriangleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        Advanced, opt-in flow for wired 2dc8:310a at 0xFF7A. It is separate from normal reads and
        writes. Open2C v2.0.0 does not bundle, download, or flash firmware images.
      </p>

      <ul className="space-y-1.5 rounded-xl border border-warn/30 bg-warn/10 p-3 text-sm text-warn">
        {U2C_WARNINGS.map((warning) => (
          <li key={warning} className="flex items-start gap-2">
            <ShieldAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{warning}</span>
          </li>
        ))}
      </ul>

      <ol className="space-y-3">
        {steps.map((step) => (
          <li key={step.id} className="rounded-xl border border-line/80 bg-canvas/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">{step.title}</h3>
              <span
                className={cx(
                  'rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase',
                  statusClass[step.status],
                )}
              >
                {step.status === 'blocked'
                  ? 'Blocked'
                  : step.status === 'done'
                    ? 'Done'
                    : step.status === 'ready'
                      ? 'Ready'
                      : 'Pending'}
              </span>
            </div>
            <p className="mt-1.5 text-sm text-muted">{step.detail}</p>
          </li>
        ))}
      </ol>

      <div className="rounded-xl border border-line/80 bg-canvas/50 p-3">
        <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">External guide</h3>
        <ul className="mt-2 space-y-1.5 text-sm text-ink">
          {U2C_GUIDE_STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">Plain-text links, no network fetch:</p>
        <ul className="mt-1 space-y-1 text-xs text-muted">
          {U2C_EXTERNAL_TOOL_LINKS.map((link) => (
            <li key={link.url} className="font-mono break-all">
              {link.label}: {link.url}
            </li>
          ))}
        </ul>
      </div>

      {!connected ? (
        <p className="text-xs text-muted">
          Connect a wired Ultimate 2C to run preflight. Until a verified bootloader backup path
          exists, the workflow stays blocked and no unlock step runs.
        </p>
      ) : null}
    </div>
  );
}
