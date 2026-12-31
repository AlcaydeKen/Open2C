import { useEffect, useRef, useState } from 'react';
import { Download, Play, RotateCcw, Square } from 'lucide-react';
import { Panel } from '../../components/ui/Panel';
import { detectControllerCapabilities } from '../../device/drivers/registry';
import { getLatestGamepadIdentity } from '../../device/gamepad/poller';
import {
  appendHealthSample,
  buildHealthReport,
  createHealthSamples,
  HEALTH_PHASES,
  HEALTH_TOTAL_MS,
  healthPhaseAt,
  type HealthMetric,
  type HealthReport,
  type HealthRunSamples,
} from '../../domain/healthScorecard';
import { downloadTextFile } from '../../lib/download';
import { cx } from '../../lib/utils';
import { useConnectionStore } from '../../stores/connectionStore';
import { useInputStore } from '../../stores/inputStore';

const primaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-strong px-4 py-2 text-sm font-semibold text-accent-contrast shadow-button transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted disabled:active:scale-100';
const secondaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink transition duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';

function gamepadDisplayName(id: string): string {
  const trimmed = id.trim();
  if (!trimmed) {
    return 'Universal Gamepad';
  }
  const head = trimmed.split(' (')[0]?.trim();
  return head || trimmed;
}

function formatMetricValue(metric: HealthMetric): string {
  if (metric.value === null || !Number.isFinite(metric.value)) {
    return '—';
  }
  switch (metric.id) {
    case 'drift':
      return `${metric.value.toFixed(3)} radius`;
    case 'deadzone':
      return `${metric.value.toFixed(1)}%`;
    case 'circularity':
      return `${metric.value.toFixed(2)}%`;
    case 'trigger-noise':
      return `${metric.value.toFixed(4)} range`;
  }
}

function statusLabel(metric: HealthMetric): string {
  if (metric.status === 'measured') return 'Measured';
  if (metric.status === 'invalid') return 'Invalid';
  return 'Not measured';
}

interface PlotPoint {
  x: number;
  y: number;
}

const PLOT_CENTER = 100;
const PLOT_SCALE = 88;

function StickPlot({
  title,
  description,
  left,
  right,
}: {
  title: string;
  description: string;
  left: PlotPoint[];
  right: PlotPoint[];
}) {
  const decimate = (points: PlotPoint[]): PlotPoint[] => {
    if (points.length <= 160) return points;
    const step = Math.ceil(points.length / 160);
    return points.filter((_, index) => index % step === 0);
  };
  const leftPoints = decimate(left);
  const rightPoints = decimate(right);
  const toX = (x: number) => PLOT_CENTER + x * PLOT_SCALE;
  const toY = (y: number) => PLOT_CENTER - y * PLOT_SCALE;
  const label =
    left.length + right.length > 0
      ? `${title}. ${left.length + right.length} samples, left and right sticks. ${description}`
      : `${title}. No samples recorded yet.`;

  return (
    <div className="rounded-xl border border-line/80 bg-canvas/50 p-3 shadow-inset">
      <h3 className="text-xs font-semibold text-ink">{title}</h3>
      <svg
        viewBox="0 0 200 200"
        role="img"
        aria-label={label}
        className="mx-auto mt-2 h-auto w-full max-w-56 rounded-xl border border-line bg-surface"
      >
        <line x1="12" y1="100" x2="188" y2="100" stroke="var(--border-subtle)" strokeWidth="1" />
        <line x1="100" y1="12" x2="100" y2="188" stroke="var(--border-subtle)" strokeWidth="1" />
        <circle
          cx="100"
          cy="100"
          r={PLOT_SCALE * 0.7}
          fill="none"
          stroke="var(--border-strong)"
          strokeWidth="1"
          strokeDasharray="3 5"
        />
        <circle
          cx="100"
          cy="100"
          r={PLOT_SCALE}
          fill="none"
          stroke="var(--text-secondary)"
          strokeOpacity="0.5"
          strokeWidth="1"
        />
        {leftPoints.map((point, index) => (
          <circle
            key={`l-${index}`}
            cx={toX(point.x)}
            cy={toY(point.y)}
            r="1.6"
            fill="var(--accent-primary)"
          />
        ))}
        {rightPoints.map((point, index) => (
          <circle
            key={`r-${index}`}
            cx={toX(point.x)}
            cy={toY(point.y)}
            r="1.6"
            fill="var(--accent-bright)"
          />
        ))}
        <circle cx="100" cy="100" r="1.8" fill="var(--text-secondary)" />
      </svg>
      <p className="mt-2 text-[11px] text-muted">
        <span className="font-semibold text-brand">Left stick</span> ·{' '}
        <span className="font-semibold text-info">Right stick</span>. {description}
      </p>
    </div>
  );
}

export function HealthScorecard() {
  const snapshot = useInputStore((state) => state.snapshot);
  const connected = snapshot.connected;
  const [status, setStatus] = useState<'idle' | 'running' | 'done'>('idle');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [report, setReport] = useState<HealthReport | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [plotSamples, setPlotSamples] = useState<{
    restLeft: PlotPoint[];
    restRight: PlotPoint[];
    outerLeft: PlotPoint[];
    outerRight: PlotPoint[];
  }>({ restLeft: [], restRight: [], outerLeft: [], outerRight: [] });
  const samplesRef = useRef<HealthRunSamples>(createHealthSamples());
  const startRef = useRef(0);
  const activeRef = useRef(false);

  function finalizeReport(elapsed: number, note: string | null) {
    activeRef.current = false;
    const currentSnapshot = useInputStore.getState().snapshot;
    const device = useConnectionStore.getState().device;
    const fallbackCapabilities = detectControllerCapabilities({
      gamepad: getLatestGamepadIdentity() ?? {
        id: currentSnapshot.id,
        connected: currentSnapshot.connected,
      },
    });
    const driverId = device?.driverId ?? fallbackCapabilities.driverId;
    const capabilityTier = device?.capabilityTier ?? fallbackCapabilities.tier;
    const controllerName = device
      ? device.driverId === '8bitdo-u2c'
        ? '8BitDo Ultimate 2C'
        : device.productName
      : gamepadDisplayName(currentSnapshot.id);
    const nextReport = buildHealthReport(samplesRef.current, {
      controllerName,
      controllerId: currentSnapshot.id || device?.productName || null,
      driverId,
      capabilityTier,
      generatedAt: new Date().toISOString(),
    });
    const captured = samplesRef.current;
    setPlotSamples({
      restLeft: captured.rest.map((sample) => sample.left),
      restRight: captured.rest.map((sample) => sample.right),
      outerLeft: captured.outer.map((sample) => sample.left),
      outerRight: captured.outer.map((sample) => sample.right),
    });
    setReport(nextReport);
    setElapsedMs(elapsed);
    setStatus('done');
    setMessage(note);
  }

  useEffect(() => {
    if (status !== 'running') {
      return;
    }
    let frame = 0;
    let stopped = false;

    const tick = () => {
      if (stopped || !activeRef.current) {
        return;
      }
      const current = useInputStore.getState().snapshot;
      const elapsed = performance.now() - startRef.current;
      if (!current.connected) {
        stopped = true;
        finalizeReport(Math.min(Math.max(0, elapsed), HEALTH_TOTAL_MS), 'Controller disconnected. Partial results shown.');
        return;
      }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        stopped = true;
        finalizeReport(Math.min(Math.max(0, elapsed), HEALTH_TOTAL_MS), 'Tab was hidden. Partial results shown.');
        return;
      }
      const phase = healthPhaseAt(elapsed);
      if (phase) {
        samplesRef.current = appendHealthSample(samplesRef.current, phase.id, current);
      }
      if (elapsed >= HEALTH_TOTAL_MS) {
        stopped = true;
        finalizeReport(HEALTH_TOTAL_MS, null);
        return;
      }
      setElapsedMs(elapsed);
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
    };
  }, [status]);

  function startCheck() {
    if (!useInputStore.getState().snapshot.connected) {
      return;
    }
    samplesRef.current = createHealthSamples();
    startRef.current = performance.now();
    activeRef.current = true;
    setPlotSamples({ restLeft: [], restRight: [], outerLeft: [], outerRight: [] });
    setElapsedMs(0);
    setReport(null);
    setMessage(null);
    setStatus('running');
  }

  function stopCheck() {
    if (!activeRef.current) {
      return;
    }
    const elapsed = Math.min(
      Math.max(0, performance.now() - startRef.current),
      HEALTH_TOTAL_MS,
    );
    finalizeReport(elapsed, 'Check stopped early. Partial results shown.');
  }

  function resetCheck() {
    activeRef.current = false;
    samplesRef.current = createHealthSamples();
    setPlotSamples({ restLeft: [], restRight: [], outerLeft: [], outerRight: [] });
    setStatus('idle');
    setElapsedMs(0);
    setReport(null);
    setMessage(null);
  }

  const phase = healthPhaseAt(status === 'running' ? elapsedMs : 0) ?? HEALTH_PHASES[0];
  const phaseIndex = HEALTH_PHASES.findIndex((item) => item.id === phase.id);
  const percent = Math.round(Math.min(1, Math.max(0, elapsedMs / HEALTH_TOTAL_MS)) * 100);
  const remainingSeconds = Math.max(0, (HEALTH_TOTAL_MS - elapsedMs) / 1000);
  const phaseRemainingSeconds =
    status === 'running' ? Math.max(0, (phase.endMs - elapsedMs) / 1000) : phase.durationMs / 1000;

  const reportFilename = report
    ? `open2c-health-${report.generatedAt.replace(/[:.]/g, '-')}.json`
    : 'open2c-health-report.json';


  return (
    <div className="space-y-4">
      <Panel title="Guided 15-second health check">
        <p className="text-xs text-muted">
          App-only estimate. This does not change your controller.
        </p>

        {!connected ? (
          <p role="status" className="mt-3 text-base text-ink">
            No gamepad detected. Connect a controller and wait for it to appear, then start the
            health check. The check keeps looking for a gamepad through the Gamepad API.
          </p>
        ) : status === 'idle' ? (
          <p role="status" className="mt-3 text-base text-ink">
            Ready. The check takes 15 seconds in four phases: rest, deadzone sweep, outer ring, and
            triggers at rest.
          </p>
        ) : status === 'running' ? (
          <div className="mt-3">
            <p
              role="status"
              aria-live="polite"
              data-health-phase={phase.id}
              className="text-base text-ink"
            >
              Phase {phaseIndex + 1} of {HEALTH_PHASES.length}: {phase.title}. {phase.instruction}{' '}
              {phaseRemainingSeconds.toFixed(1)} s left.
            </p>
            <div
              role="progressbar"
              aria-label="Health check progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="mt-4 h-3 w-full overflow-hidden rounded-full bg-elevated"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-strong to-brand-bright transition-[width] duration-150 ease-out"
                style={{ width: `${percent}%` }}
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>Overall progress: {percent}%</span>
              <span>
                Countdown: {remainingSeconds.toFixed(1)} s left · phase {phaseRemainingSeconds.toFixed(1)} s
              </span>
            </div>
            <ol className="mt-4 flex flex-wrap gap-2 text-xs">
              {HEALTH_PHASES.map((item, index) => (
                <li
                  key={item.id}
                  className={cx(
                    'rounded-full border px-2.5 py-1',
                    index === phaseIndex
                      ? 'border-brand bg-brand/10 text-brand'
                      : index < phaseIndex
                        ? 'border-ok/40 bg-ok/10 text-ok'
                        : 'border-line text-muted',
                  )}
                >
                  {item.title}
                  {index === phaseIndex ? ' (current)' : index < phaseIndex ? ' (done)' : ''}
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <p role="status" className="mt-3 text-base text-ok">
            Health check complete. Results are shown below.
            {message ? ` ${message}` : ''}
          </p>
        )}
        {status !== 'done' && message ? (
          <p role="status" className="mt-2 text-xs text-warn">
            {message}
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className={primaryButtonClass}
            disabled={!connected || status === 'running'}
            onClick={startCheck}
          >
            <Play aria-hidden="true" className="h-3.5 w-3.5" />
            Start check
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={status !== 'running'}
            onClick={stopCheck}
          >
            <Square aria-hidden="true" className="h-3.5 w-3.5" />
            Stop
          </button>
          <button type="button" className={secondaryButtonClass} onClick={resetCheck}>
            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
            Reset
          </button>
        </div>
        <p className="mt-3 text-xs text-muted">
          Reports stay in memory for this page only until you download the JSON file. Leaving or
          reloading clears them. No report is saved in storage.
        </p>
      </Panel>

      {report ? (
        <Panel title="Health report">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-baseline gap-2">
              <span className="text-xs font-semibold tracking-wider text-muted uppercase">
                Overall
              </span>
              <span
                data-health-score
                className="font-mono text-3xl font-bold text-ink tabular-nums"
              >
                {report.overall.score !== null ? report.overall.score : 'Incomplete — no grade'}
              </span>
            </div>
            {report.overall.grade ? (
              <span
                data-health-grade
                className="inline-flex items-center gap-2 rounded-full border border-brand/30 bg-brand/10 px-3 py-1 text-sm font-semibold text-brand"
              >
                Grade {report.overall.grade} · {report.overall.gradeLabel}
              </span>
            ) : (
              <span
                data-health-grade
                className="inline-flex items-center gap-2 rounded-full border border-warn/30 bg-warn/10 px-3 py-1 text-sm font-semibold text-warn"
              >
                {report.overall.gradeLabel}
              </span>
            )}
            {report.overall.partial ? (
              <span
                data-health-partial
                className="rounded-full border border-warn/30 bg-warn/10 px-2.5 py-1 text-xs font-semibold text-warn"
              >
                Partial
              </span>
            ) : null}
          </div>

          <p className="mt-2 text-xs text-muted">
            App-only estimate. This does not change your controller. Controller:{' '}
            <span className="font-semibold text-ink">{report.controller.name}</span>
            {report.driverId ? ` · driver ${report.driverId}` : ''}
            {report.capabilityTier ? ` · ${report.capabilityTier}` : ''}
          </p>

          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            {report.metrics.map((metric) => (
              <div
                key={metric.id}
                data-health-metric={metric.id}
                data-health-status={metric.status}
                className="rounded-xl border border-line/80 bg-canvas/50 p-3 shadow-inset"
              >
                <div className="flex items-start justify-between gap-2">
                  <dt className="text-xs font-semibold text-ink">{metric.label}</dt>
                  <span
                    className={cx(
                      'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase',
                      metric.status === 'measured'
                        ? 'bg-ok/15 text-ok'
                        : metric.status === 'invalid'
                          ? 'bg-danger/15 text-danger'
                          : 'bg-warn/15 text-warn',
                    )}
                  >
                    {statusLabel(metric)}
                  </span>
                </div>
                <dd className="mt-2 font-mono text-lg font-semibold text-ink tabular-nums">
                  {formatMetricValue(metric)}
                </dd>
                <dd className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted tabular-nums">
                  <span>Score: {metric.score !== null ? metric.score : '—'}</span>
                  <span>Samples: {metric.sampleCount}</span>
                  <span>Weight: {Math.round(metric.weight * 100)}%</span>
                </dd>
                {metric.note ? <dd className="mt-1.5 text-xs text-warn">{metric.note}</dd> : null}
              </div>
            ))}
          </dl>

          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <StickPlot
              title="Stick rest samples"
              description="Points near the center show resting drift during the first 2.5 seconds."
              left={plotSamples.restLeft}
              right={plotSamples.restRight}
            />
            <StickPlot
              title="Outer-ring samples"
              description="Points near the outer circle show the stroke around the edge."
              left={plotSamples.outerLeft}
              right={plotSamples.outerRight}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => downloadTextFile(reportFilename, JSON.stringify(report, null, 2))}
            >
              <Download aria-hidden="true" className="h-3.5 w-3.5" />
              Download report JSON
            </button>
            <span className="text-xs text-muted">
              Generated {report.generatedAt}. Local file only.
            </span>
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
