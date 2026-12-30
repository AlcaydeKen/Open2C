import { useEffect, useMemo, useState } from 'react';
import { Eraser, Play, Square } from 'lucide-react';
import { Panel } from '../../components/ui/Panel';
import {
  appendPollSample,
  computePollStats,
  POLL_WINDOW,
  type PollSample,
} from '../../domain/diagnostics';
import { useInputStore } from '../../stores/inputStore';
import { StatTile } from './StatTile';

const primaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-strong px-4 py-2 text-sm font-semibold text-accent-contrast shadow-button transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted disabled:active:scale-100';
const secondaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink transition duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';

const COLLECTING = 'Collecting samples...';

function PollingRecorder() {
  const [running, setRunning] = useState(false);
  const [samples, setSamples] = useState<PollSample[]>([]);

  useEffect(() => {
    if (!running) {
      return;
    }
    return useInputStore.subscribe((state) => {
      setSamples((previous) =>
        appendPollSample(previous, {
          sampledAt: state.snapshot.sampledAt,
          deviceTimestamp: state.snapshot.deviceTimestamp,
        }),
      );
    });
  }, [running]);

  const stats = useMemo(() => computePollStats(samples), [samples]);
  const collecting = stats.sampleCount < 2;
  const formatMs = (value: number | null) =>
    collecting ? COLLECTING : value !== null ? `${value.toFixed(2)} ms` : '—';
  const formatHz = (value: number | null) =>
    collecting ? COLLECTING : value !== null ? `${value.toFixed(1)} Hz` : '—';
  const deviceRateText = collecting
    ? COLLECTING
    : stats.deviceRateHz !== null
      ? `${stats.deviceRateHz.toFixed(1)} Hz`
      : 'Not reported by this browser';

  return (
    <Panel title="Polling rate">
      <div className="flex flex-wrap gap-2">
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
          <Square aria-hidden="true" className="h-3.5 w-3.5" />
          Stop
        </button>
        <button
          type="button"
          className={secondaryButtonClass}
          onClick={() => {
            setRunning(false);
            setSamples([]);
          }}
        >
          <Eraser aria-hidden="true" className="h-3.5 w-3.5" />
          Clear
        </button>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <StatTile label="Sample rate" stat="sample-rate" value={formatHz(stats.rateHz)} />
        <StatTile label="Mean interval" stat="mean-interval" value={formatMs(stats.meanMs)} />
        <StatTile label="Min interval" stat="min-interval" value={formatMs(stats.minMs)} />
        <StatTile label="Max interval" stat="max-interval" value={formatMs(stats.maxMs)} />
        <StatTile label="Interval jitter" stat="interval-jitter" value={formatMs(stats.jitterMs)} />
        <StatTile label="Device update rate" stat="device-rate" value={deviceRateText} />
      </dl>

      <p className="mt-4 text-xs text-muted">
        Sample rate comes from the Gamepad API poll loop and is capped by your display refresh rate.
        Device update rate comes from changes in the Gamepad API timestamp between polls. Statistics
        use the last {POLL_WINDOW} samples.
      </p>
    </Panel>
  );
}

export function PollingAnalyzer() {
  const connected = useInputStore((state) => state.snapshot.connected);

  if (!connected) {
    return (
      <Panel title="No gamepad detected">
        <p role="status">
          Connect the controller and press any button. The polling analyzer keeps checking for a
          gamepad through the Gamepad API.
        </p>
      </Panel>
    );
  }

  return <PollingRecorder />;
}
