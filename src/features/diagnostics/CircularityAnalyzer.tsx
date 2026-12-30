import { useEffect, useMemo, useState } from 'react';
import { CircleDot, Eraser, Pause, Play } from 'lucide-react';
import { Panel } from '../../components/ui/Panel';
import { SegmentedPills, type SegmentedOption } from '../../components/ui/SegmentedPills';
import { SettingRow } from '../../components/ui/SettingRow';
import {
  appendTraceSample,
  computeCircularityStats,
  decimateTrace,
  EDGE_THRESHOLD,
  SECTOR_COUNT,
  type TracePoint,
} from '../../domain/diagnostics';
import { useInputStore } from '../../stores/inputStore';
import { StatTile } from './StatTile';

type StickSide = 'left' | 'right';

const STICK_OPTIONS: readonly SegmentedOption<StickSide>[] = [
  { value: 'left', label: 'Left stick' },
  { value: 'right', label: 'Right stick' },
];

const primaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-strong px-4 py-2 text-sm font-semibold text-accent-contrast shadow-button transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted disabled:active:scale-100';
const secondaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink transition duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';

const PLOT_CENTER = 120;
const PLOT_SCALE = 100;

function plotX(x: number): number {
  return PLOT_CENTER + x * PLOT_SCALE;
}

/** Plot Y is up; stick Y is positive down, so flip it at draw time. */
function plotY(y: number): number {
  return PLOT_CENTER - y * PLOT_SCALE;
}

function CircularityRecorder() {
  const [stick, setStick] = useState<StickSide>('left');
  const [running, setRunning] = useState(false);
  const [points, setPoints] = useState<TracePoint[]>([]);

  useEffect(() => {
    if (!running) {
      return;
    }
    return useInputStore.subscribe((state) => {
      const position = stick === 'left' ? state.snapshot.leftStick : state.snapshot.rightStick;
      setPoints((previous) => appendTraceSample(previous, position));
    });
  }, [running, stick]);

  const stats = useMemo(() => computeCircularityStats(points), [points]);
  const plotted = useMemo(() => decimateTrace(points), [points]);

  const polyline = plotted
    .map((point) => `${plotX(point.x).toFixed(1)},${plotY(point.y).toFixed(1)}`)
    .join(' ');
  const chartLabel =
    stats.sampleCount > 0
      ? `Stick trajectory with ${stats.sampleCount} recorded samples and ${stats.sectorsCovered} of ${SECTOR_COUNT} sectors covered.`
      : 'Stick trajectory chart. No samples recorded yet.';

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel title="Trajectory">
        <svg
          viewBox="0 0 240 240"
          role="img"
          aria-label={chartLabel}
          className="mx-auto h-auto w-full max-w-80 rounded-2xl border border-line bg-surface"
        >
          <g aria-hidden="true">
            {Array.from({ length: SECTOR_COUNT }, (_, index) => {
              const angle = (index / SECTOR_COUNT) * Math.PI * 2;
              const inner = PLOT_SCALE - 8;
              const outer = PLOT_SCALE + 6;
              return (
                <line
                  key={index}
                  x1={PLOT_CENTER + Math.cos(angle) * inner}
                  y1={PLOT_CENTER + Math.sin(angle) * inner}
                  x2={PLOT_CENTER + Math.cos(angle) * outer}
                  y2={PLOT_CENTER + Math.sin(angle) * outer}
                  stroke="var(--border-strong)"
                  strokeWidth="1"
                />
              );
            })}
          </g>
          <line x1="20" y1="120" x2="220" y2="120" stroke="var(--border-subtle)" strokeWidth="1" />
          <line x1="120" y1="20" x2="120" y2="220" stroke="var(--border-subtle)" strokeWidth="1" />
          <circle
            cx="120"
            cy="120"
            r={EDGE_THRESHOLD * PLOT_SCALE}
            fill="none"
            stroke="var(--border-strong)"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
          <circle
            cx="120"
            cy="120"
            r={PLOT_SCALE}
            fill="none"
            stroke="var(--text-secondary)"
            strokeOpacity="0.6"
            strokeWidth="1.5"
          />
          {plotted.length > 1 ? (
            <polyline
              points={polyline}
              fill="none"
              stroke="var(--accent-primary)"
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
          <circle cx="120" cy="120" r="2" fill="var(--text-secondary)" />
        </svg>
        <p className="mt-3 text-center text-xs text-muted">
          Solid circle: full reach (1.00). Dashed circle: edge threshold (0.70). Y is up in the
          plot.
        </p>
        {stats.averageErrorPercent === null ? (
          <p role="status" className="mt-2 text-center text-sm text-muted">
            Move the stick around the outer edge to measure.
          </p>
        ) : null}
      </Panel>

      <Panel title="Measurements" flush>
        <SettingRow
          label="Stick under test"
          description="Switching sticks clears the current trace."
          icon={CircleDot}
        >
          <SegmentedPills<StickSide>
            name="circularity-stick"
            ariaLabel="Stick under test"
            value={stick}
            options={STICK_OPTIONS}
            onChange={(side) => {
              if (side !== stick) {
                setStick(side);
                setPoints([]);
              }
            }}
          />
        </SettingRow>

        <div className="flex flex-wrap gap-2 px-4 py-2.5">
          <button
            type="button"
            className={primaryButtonClass}
            disabled={running}
            onClick={() => setRunning(true)}
          >
            <Play aria-hidden="true" className="h-3.5 w-3.5" />
            Start
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={!running}
            onClick={() => setRunning(false)}
          >
            <Pause aria-hidden="true" className="h-3.5 w-3.5" />
            Pause
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={() => {
              setRunning(false);
              setPoints([]);
            }}
          >
            <Eraser aria-hidden="true" className="h-3.5 w-3.5" />
            Clear
          </button>
        </div>

        <dl className="grid grid-cols-2 gap-2 px-4 pt-1 pb-3 sm:grid-cols-3">
          <StatTile
            label="Circularity error"
            stat="circularity-error"
            value={
              stats.averageErrorPercent !== null ? `${stats.averageErrorPercent.toFixed(1)}%` : '—'
            }
          />
          <StatTile
            label="Min reach"
            stat="min-reach"
            value={stats.minReach !== null ? stats.minReach.toFixed(3) : '—'}
          />
          <StatTile
            label="Max reach"
            stat="max-reach"
            value={stats.maxReach !== null ? stats.maxReach.toFixed(3) : '—'}
          />
          <StatTile
            label="Sector coverage"
            stat="sector-coverage"
            value={`${stats.sectorsCovered} / ${SECTOR_COUNT}`}
          />
          <StatTile label="Edge samples" stat="edge-samples" value={String(stats.edgeCount)} />
          <StatTile
            label="Recorded samples"
            stat="sample-count"
            value={String(stats.sampleCount)}
          />
        </dl>

        <p className="border-t border-line px-4 py-2.5 text-xs text-muted">
          Records samples when the stick leaves the center deadzone (0.15). Edge samples use a
          radius of 0.70 or more. The trace keeps the newest 5000 samples.
        </p>
      </Panel>
    </div>
  );
}

export function CircularityAnalyzer() {
  const connected = useInputStore((state) => state.snapshot.connected);

  if (!connected) {
    return (
      <Panel title="No gamepad detected">
        <p role="status">
          Connect the controller and press any button. The analyzer keeps checking for a gamepad
          through the Gamepad API.
        </p>
      </Panel>
    );
  }

  return <CircularityRecorder />;
}
