import { useEffect, useRef, useState } from 'react';
import { Play, RotateCcw, X } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import {
  addCalibrationSample,
  CALIBRATION_PHASES,
  CALIBRATION_STEP_COUNT,
  CALIBRATION_TOTAL_MS,
  computeCalibrationStats,
  createCalibrationAccumulator,
  type CalibrationAccumulator,
  type CalibrationStats,
  type StickCalibrationStats,
  type TriggerCalibrationStats,
} from '../../domain/calibration';
import { cx } from '../../lib/utils';
import { useInputStore } from '../../stores/inputStore';

const primaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-strong px-4 py-2 text-sm font-semibold text-accent-contrast shadow-button transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted disabled:active:scale-100';
const secondaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink transition duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';

type CalibrationStatus = 'idle' | 'running' | 'done';

function formatValue(value: number | null): string {
  return value === null ? 'No samples' : value.toFixed(3);
}

function StatRow({ label, value, resultKey }: { label: string; value: string; resultKey: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-line/60 py-1.5 last:border-b-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd data-cal-result={resultKey} className="font-mono text-sm text-ink tabular-nums">
        {value}
      </dd>
    </div>
  );
}

function StickResult({ side, stats }: { side: 'left' | 'right'; stats: StickCalibrationStats }) {
  const name = side === 'left' ? 'Left stick' : 'Right stick';
  return (
    <div className="rounded-xl border border-line/80 bg-canvas/50 p-4 shadow-inset">
      <h3 className="font-medium text-ink">{name}</h3>
      <dl className="mt-2">
        <StatRow
          label="Rest samples"
          value={String(stats.restSampleCount)}
          resultKey={`${side}-rest-samples`}
        />
        <StatRow
          label="Center X"
          value={formatValue(stats.centerX)}
          resultKey={`${side}-center-x`}
        />
        <StatRow
          label="Center Y"
          value={formatValue(stats.centerY)}
          resultKey={`${side}-center-y`}
        />
        <StatRow
          label="Mean drift radius"
          value={formatValue(stats.meanDriftRadius)}
          resultKey={`${side}-mean-drift`}
        />
        <StatRow
          label="Max drift radius"
          value={formatValue(stats.maxDriftRadius)}
          resultKey={`${side}-max-drift`}
        />
        <StatRow
          label="Suggested center deadzone"
          value={formatValue(stats.suggestedCenterDeadzone)}
          resultKey={`${side}-deadzone`}
        />
        <StatRow
          label="Bounds samples"
          value={String(stats.boundsSampleCount)}
          resultKey={`${side}-bounds-samples`}
        />
        <StatRow label="Min X" value={formatValue(stats.minX)} resultKey={`${side}-min-x`} />
        <StatRow label="Max X" value={formatValue(stats.maxX)} resultKey={`${side}-max-x`} />
        <StatRow label="Min Y" value={formatValue(stats.minY)} resultKey={`${side}-min-y`} />
        <StatRow label="Max Y" value={formatValue(stats.maxY)} resultKey={`${side}-max-y`} />
        <StatRow
          label="Max reach radius"
          value={formatValue(stats.maxReach)}
          resultKey={`${side}-max-reach`}
        />
      </dl>
    </div>
  );
}

function TriggerResult({ label, stats }: { label: 'L2' | 'R2'; stats: TriggerCalibrationStats }) {
  const key = label === 'L2' ? 'l2' : 'r2';
  return (
    <div className="rounded-xl border border-line/80 bg-canvas/50 p-4 shadow-inset">
      <h3 className="font-medium text-ink">{label}</h3>
      <dl className="mt-2">
        <StatRow
          label="Rest samples"
          value={String(stats.restSampleCount)}
          resultKey={`${key}-rest-samples`}
        />
        <StatRow
          label="Resting max"
          value={formatValue(stats.restingMax)}
          resultKey={`${key}-rest-max`}
        />
        <StatRow
          label="Suggested min deadzone"
          value={formatValue(stats.suggestedMinDeadzone)}
          resultKey={`${key}-min-deadzone`}
        />
        <StatRow
          label="Pull samples"
          value={String(stats.pullSampleCount)}
          resultKey={`${key}-pull-samples`}
        />
        <StatRow
          label="Full pull max"
          value={formatValue(stats.fullPullMax)}
          resultKey={`${key}-full-max`}
        />
        <StatRow
          label="Full-pull shortfall"
          value={formatValue(stats.fullPullShortfall)}
          resultKey={`${key}-shortfall`}
        />
      </dl>
    </div>
  );
}

export function CalibrationPage() {
  const snapshot = useInputStore((state) => state.snapshot);
  const connected = snapshot.connected;
  const [status, setStatus] = useState<CalibrationStatus>('idle');
  const [phaseIndex, setPhaseIndex] = useState(0);
  const [phaseElapsedMs, setPhaseElapsedMs] = useState(0);
  const [results, setResults] = useState<CalibrationStats | null>(null);
  const accumulatorRef = useRef<CalibrationAccumulator>(createCalibrationAccumulator());
  const startedAtRef = useRef(0);

  useEffect(() => {
    if (status !== 'running') {
      return;
    }
    const interval = window.setInterval(() => {
      const now = Date.now();
      const totalElapsed = now - startedAtRef.current;
      const current = useInputStore.getState().snapshot;

      if (!current.connected) {
        accumulatorRef.current = createCalibrationAccumulator();
        setResults(null);
        setPhaseIndex(0);
        setPhaseElapsedMs(0);
        setStatus('idle');
        return;
      }

      const clampedTotal = Math.min(totalElapsed, CALIBRATION_TOTAL_MS);
      let remaining = clampedTotal;
      let index = CALIBRATION_PHASES.length - 1;
      for (let position = 0; position < CALIBRATION_PHASES.length; position += 1) {
        const duration = CALIBRATION_PHASES[position].durationMs;
        if (remaining < duration) {
          index = position;
          break;
        }
        remaining -= duration;
      }
      const phase = CALIBRATION_PHASES[index];
      accumulatorRef.current = addCalibrationSample(accumulatorRef.current, phase.id, current);

      if (totalElapsed >= CALIBRATION_TOTAL_MS) {
        setResults(computeCalibrationStats(accumulatorRef.current));
        setPhaseIndex(CALIBRATION_PHASES.length - 1);
        setPhaseElapsedMs(phase.durationMs);
        setStatus('done');
        return;
      }
      setPhaseIndex(index);
      setPhaseElapsedMs(remaining);
    }, 50);
    return () => window.clearInterval(interval);
  }, [status]);

  const phase = CALIBRATION_PHASES[phaseIndex];
  const phaseProgress = phase.durationMs > 0 ? Math.min(1, phaseElapsedMs / phase.durationMs) : 1;
  const completedBefore = CALIBRATION_PHASES.slice(0, phaseIndex).reduce(
    (total, item) => total + item.durationMs,
    0,
  );
  const overallPercent = Math.round(
    Math.min(1, (completedBefore + phaseElapsedMs) / CALIBRATION_TOTAL_MS) * 100,
  );
  const remainingSeconds = Math.max(0, (phase.durationMs - phaseElapsedMs) / 1000);

  function startRun() {
    if (!useInputStore.getState().snapshot.connected) {
      return;
    }
    accumulatorRef.current = createCalibrationAccumulator();
    startedAtRef.current = Date.now();
    setResults(null);
    setPhaseIndex(0);
    setPhaseElapsedMs(0);
    setStatus('running');
  }

  function cancelRun() {
    accumulatorRef.current = createCalibrationAccumulator();
    setResults(null);
    setPhaseIndex(0);
    setPhaseElapsedMs(0);
    setStatus('idle');
  }

  return (
    <div>
      <PageHeader
        eyebrow="App-only / Measurement"
        title="Calibration"
        description="Measure stick resting drift, stick outer bounds, and trigger rest and full pull in three timed steps."
      />

      <p className="mb-4 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
        App-only measurement. Does not change the controller.
      </p>

      <Panel title="Guided calibration">
        {!connected ? (
          <p role="status" className="text-ink">
            No gamepad detected. Connect the controller and wait for it to appear in the Input
            tester, then start calibration.
          </p>
        ) : status === 'idle' ? (
          <p role="status" className="text-ink">
            Ready. The run has three timed steps: stick rest, stick outer bounds, and trigger rest
            and full pull.
          </p>
        ) : status === 'running' ? (
          <div>
            <p
              role="status"
              aria-live="polite"
              data-calibration-phase={phase.id}
              className="text-ink"
            >
              Step {phase.step} of {CALIBRATION_STEP_COUNT}: {phase.stepTitle}. {phase.instruction}{' '}
              {remainingSeconds.toFixed(1)} s left.
            </p>
            <div
              role="progressbar"
              aria-label="Calibration progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={overallPercent}
              className="mt-4 h-3 w-full overflow-hidden rounded-full bg-elevated"
            >
              <div
                className="h-full rounded-full bg-gradient-to-r from-brand-strong to-brand-bright transition-[width] duration-150 ease-out"
                style={{ width: `${overallPercent}%` }}
              />
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>Overall progress: {overallPercent}%</span>
              <span>
                Current phase: {Math.round(phaseProgress * 100)}% ({remainingSeconds.toFixed(1)} s
                left)
              </span>
            </div>
            <ol className="mt-4 flex flex-wrap gap-2 text-xs">
              {CALIBRATION_PHASES.map((item, index) => (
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
                  {item.stepTitle}
                  {index === phaseIndex ? ' (current)' : index < phaseIndex ? ' (done)' : ''}
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <p role="status" className="text-ok">
            Calibration complete. Results are shown below.
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          {status === 'running' ? (
            <button type="button" className={secondaryButtonClass} onClick={cancelRun}>
              <X aria-hidden="true" className="h-3.5 w-3.5" />
              Cancel
            </button>
          ) : (
            <button
              type="button"
              className={primaryButtonClass}
              disabled={!connected}
              onClick={startRun}
            >
              {status === 'done' ? (
                <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
              ) : (
                <Play aria-hidden="true" className="h-3.5 w-3.5" />
              )}
              {status === 'done' ? 'Restart' : 'Start calibration'}
            </button>
          )}
        </div>
        <p className="mt-3 text-xs text-muted">
          Results stay in memory for this page only. Leaving or reloading clears them. Calibration
          does not change profiles, curves, or the controller.
        </p>
      </Panel>

      {status === 'done' && results ? (
        <Panel title="Calibration results" className="mt-4">
          <div className="grid gap-3 lg:grid-cols-2">
            <StickResult side="left" stats={results.leftStick} />
            <StickResult side="right" stats={results.rightStick} />
            <TriggerResult label="L2" stats={results.leftTrigger} />
            <TriggerResult label="R2" stats={results.rightTrigger} />
          </div>
        </Panel>
      ) : null}
    </div>
  );
}
