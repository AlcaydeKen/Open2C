import { useEffect, useMemo, useState } from 'react';
import { Panel } from '../../components/ui/Panel';
import {
  appendTraceSample,
  computeCircularityStats,
  decimateTrace,
  EDGE_THRESHOLD,
  SECTOR_COUNT,
  type TracePoint,
} from '../../domain/diagnostics';
import { cx } from '../../lib/utils';
import { useInputStore } from '../../stores/inputStore';
import { StatTile } from './StatTile';

type StickSide = 'left' | 'right';

const primaryButtonClass =
  'rounded-lg bg-teal-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-teal-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400';
const secondaryButtonClass =
  'rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-slate-50 disabled:cursor-not-allowed disabled:border-slate-800 disabled:text-slate-500';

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
          className="mx-auto h-auto w-full max-w-80 rounded-xl border border-slate-800 bg-slate-950/60"
        >
          <line x1="20" y1="120" x2="220" y2="120" stroke="#1e293b" strokeWidth="1" />
          <line x1="120" y1="20" x2="120" y2="220" stroke="#1e293b" strokeWidth="1" />
          <circle
            cx="120"
            cy="120"
            r={EDGE_THRESHOLD * PLOT_SCALE}
            fill="none"
            stroke="#334155"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
          <circle
            cx="120"
            cy="120"
            r={PLOT_SCALE}
            fill="none"
            stroke="#475569"
            strokeWidth="1.5"
          />
          {plotted.length > 1 ? (
            <polyline
              points={polyline}
              fill="none"
              stroke="#2dd4bf"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ) : null}
          <circle cx="120" cy="120" r="2" fill="#94a3b8" />
        </svg>
        <p className="mt-3 text-center text-xs text-slate-500">
          Solid circle: full reach (1.00). Dashed circle: edge threshold (0.70). Y is up in the
          plot.
        </p>
        {stats.averageErrorPercent === null ? (
          <p role="status" className="mt-2 text-center text-sm text-slate-400">
            Move the stick around the outer edge to measure.
          </p>
        ) : null}
      </Panel>

      <Panel title="Measurements">
        <fieldset className="flex flex-wrap items-center gap-3">
          <legend className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Stick
          </legend>
          {(['left', 'right'] as const).map((side) => (
            <label
              key={side}
              className={cx(
                'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm',
                stick === side
                  ? 'border-teal-400 bg-teal-500/10 text-teal-200'
                  : 'border-slate-800 bg-slate-950/40 text-slate-300',
              )}
            >
              <input
                type="radio"
                name="circularity-stick"
                value={side}
                checked={stick === side}
                onChange={() => {
                  if (side !== stick) {
                    setStick(side);
                    setPoints([]);
                  }
                }}
                className="accent-teal-400"
              />
              {side === 'left' ? 'Left stick' : 'Right stick'}
            </label>
          ))}
        </fieldset>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className={primaryButtonClass}
            disabled={running}
            onClick={() => setRunning(true)}
          >
            Start
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={!running}
            onClick={() => setRunning(false)}
          >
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
            Clear
          </button>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <StatTile
            label="Circularity error"
            stat="circularity-error"
            value={
              stats.averageErrorPercent !== null
                ? `${stats.averageErrorPercent.toFixed(1)}%`
                : '—'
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

        <p className="mt-4 text-xs text-slate-500">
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
