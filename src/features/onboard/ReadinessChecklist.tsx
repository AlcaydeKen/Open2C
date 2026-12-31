import { CheckCircle2, Circle, CircleAlert } from 'lucide-react';
import { Panel } from '../../components/ui/Panel';
import { findManifestForHid, manifestChannelVerified } from '../../device/manifests/match';
import {
  evaluateDeviceReadiness,
  overallReadiness,
  type ReadinessStepStatus,
} from '../../device/manifests/readiness';
import { cx } from '../../lib/utils';
import { useConnectionStore } from '../../stores/connectionStore';
import { useManifestsStore } from '../../stores/manifestsStore';
import { useOnboardStore } from '../../stores/onboardStore';

const STATUS_LABELS: Record<ReadinessStepStatus, string> = {
  done: 'Done',
  current: 'Current',
  blocked: 'Blocked',
};

function StatusIcon({ status }: { status: ReadinessStepStatus }) {
  if (status === 'done') {
    return <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-ok" />;
  }
  if (status === 'current') {
    return <Circle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warn" />;
  }
  return <CircleAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-muted" />;
}

export function ReadinessChecklist() {
  const device = useConnectionStore((state) => state.device);
  const deviceInfo = useConnectionStore((state) => state.connectedDevices.find((item) => item.key === state.activeDeviceKey));
  const connected = useConnectionStore((state) => state.status === 'connected');
  const customManifests = useManifestsStore((state) => state.custom);
  const builtinManifests = useManifestsStore((state) => state.builtin);
  const writeReady = useOnboardStore((state) => state.writeReady);
  const deviceBackups = useOnboardStore((state) => state.deviceBackups);
  const activeKey = deviceInfo?.key ?? null;

  if (!device) {
    return (
      <Panel title="Readiness pipeline">
        <p className="text-sm text-muted">
          Connect a controller to see the 4-step readiness checklist.
        </p>
      </Panel>
    );
  }

  const identity = {
    vendorId: device.vendorId,
    productId: device.productId,
    productName: device.productName,
    usagePages: device.usagePages,
  };
  const matchedManifest = findManifestForHid(
    [...builtinManifests, ...customManifests],
    identity,
  );
  const channelVerified = connected && manifestChannelVerified(matchedManifest, identity);
  const backup = activeKey
    ? (deviceBackups[activeKey] ?? {
        downloaded: false,
        reverified: false,
        matchesBaseline: false,
      })
    : { downloaded: false, reverified: false, matchesBaseline: false };
  const steps = evaluateDeviceReadiness({
    matchedManifest,
    channelVerified,
    backupDownloaded: backup.downloaded,
    backupReverified: backup.reverified,
    backupMatchesBaseline: backup.matchesBaseline,
    writeReady: connected && writeReady,
  });
  const overall = overallReadiness(steps);
  const controllerName = device.driverLabel ?? device.productName;

  return (
    <Panel title="Readiness pipeline">
      <div role="status" aria-live="polite" className="mb-3 flex flex-wrap items-center gap-2">
        <span
          data-readiness-overall={overall}
          className={cx(
            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold',
            overall === 'ready'
              ? 'border-ok/30 bg-ok/10 text-ok'
              : 'border-warn/30 bg-warn/10 text-warn',
          )}
        >
          {overall === 'ready' ? (
            <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
          ) : (
            <CircleAlert aria-hidden="true" className="h-3.5 w-3.5" />
          )}
          {overall === 'ready' ? 'Ready to Write' : 'Not ready to write'}
        </span>
        <span className="text-xs text-muted">{controllerName}</span>
        {matchedManifest?.origin === 'custom' ? (
          <span className="rounded-full border border-warn/30 bg-warn/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-warn uppercase">
            Custom (unverified)
          </span>
        ) : null}
      </div>
      <ol className="grid gap-2" aria-label={`Readiness pipeline for ${controllerName}`}>
        {steps.map((step, index) => (
          <li
            key={step.id}
            data-readiness-step={step.id}
            data-status={step.status}
            className={cx(
              'flex items-start gap-2.5 rounded-xl border px-3 py-2.5',
              step.status === 'done'
                ? 'border-ok/25 bg-ok/5'
                : step.status === 'current'
                  ? 'border-warn/30 bg-warn/5'
                  : 'border-line bg-canvas/40',
            )}
          >
            <StatusIcon status={step.status} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-ink">
                  <span className="text-muted">{index + 1}.</span> {step.label}
                </p>
                <span
                  className={cx(
                    'rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase',
                    step.status === 'done'
                      ? 'border-ok/30 bg-ok/10 text-ok'
                      : step.status === 'current'
                        ? 'border-warn/30 bg-warn/10 text-warn'
                        : 'border-line bg-canvas/60 text-muted',
                  )}
                >
                  {STATUS_LABELS[step.status]}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted">{step.reason}</p>
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
