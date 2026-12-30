import { useEffect, useState } from 'react';
import { Pause, Play, Spline } from 'lucide-react';
import { CurveChart } from '../trigger-curves/CurveChart';
import { HardwareStage } from '../../components/ui/HardwareStage';
import { CURVE_KIND_LABELS, evaluateCurve } from '../../domain/curves';
import { createEmptyButtons } from '../../domain/input';
import { cx } from '../../lib/utils';
import { useInputStore } from '../../stores/inputStore';
import { useProfileStore } from '../../stores/profileStore';

const EMPTY_BUTTONS = createEmptyButtons();

/** Interactive hero preview: hardware stage plus live trigger curve, with a demo signal when idle. */
export function LiveStudioPreview() {
  const snapshot = useInputStore((state) => state.snapshot);
  const curve = useProfileStore((state) => state.curve);
  const [demoRunning, setDemoRunning] = useState(false);
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (!demoRunning) {
      return;
    }
    const interval = window.setInterval(() => {
      setPhase((previous) => (previous + 0.05) % (Math.PI * 2));
    }, 40);
    return () => window.clearInterval(interval);
  }, [demoRunning]);

  const live = snapshot.connected;
  const demoActive = demoRunning && !live;
  const wave = (Math.sin(phase) + 1) / 2;
  const left = live ? snapshot.leftTrigger : demoActive ? 0.08 + wave * 0.82 : 0.32;
  const right = live
    ? snapshot.rightTrigger
    : demoActive
      ? ((phase / (Math.PI * 2) + 0.25) % 1)
      : 0.68;
  const buttons = live
    ? snapshot.buttons
    : demoActive
      ? {
          ...EMPTY_BUTTONS,
          a: Math.sin(phase * 2) > 0.55,
          lb: wave > 0.75,
          up: Math.cos(phase) > 0.8,
        }
      : EMPTY_BUTTONS;
  const sticks = live
    ? { left: snapshot.leftStick, right: snapshot.rightStick }
    : demoActive
      ? {
          left: { x: Math.sin(phase) * 0.85, y: Math.cos(phase) * 0.85 },
          right: { x: Math.cos(phase * 0.6) * 0.6, y: Math.sin(phase * 0.6) * 0.6 },
        }
      : { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } };
  const leftOutput = evaluateCurve(curve, left);
  const rightOutput = evaluateCurve(curve, right);

  return (
    <div className="relative">
      <div
        aria-hidden="true"
        className="absolute -inset-4 -z-10 rounded-[2rem] bg-gradient-to-br from-brand/15 via-transparent to-brand-bright/10 blur-2xl"
      />
      <div className="rounded-3xl border border-line bg-surface p-3 shadow-hero sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-1 pb-3">
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
            <span
              aria-hidden="true"
              className={cx(
                'h-2 w-2 rounded-full',
                live || demoActive ? 'bg-ok shadow-glow' : 'bg-muted/50',
              )}
            />
            {live ? 'Live controller preview' : demoActive ? 'Demo signal running' : 'Live studio preview'}
          </span>
          <button
            type="button"
            onClick={() => setDemoRunning((running) => !running)}
            disabled={live}
            aria-pressed={demoActive}
            className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-line bg-canvas/60 px-2.5 py-1 text-xs font-semibold text-ink transition-colors duration-150 hover:border-line-strong disabled:cursor-not-allowed disabled:opacity-50"
          >
            {demoActive ? (
              <Pause aria-hidden="true" className="h-3.5 w-3.5" />
            ) : (
              <Play aria-hidden="true" className="h-3.5 w-3.5" />
            )}
            {demoActive ? 'Pause demo' : 'Run demo signal'}
          </button>
        </div>

        <div className="mt-3 grid gap-3">
          <div className="rounded-2xl border border-line bg-canvas/50 p-3">
            <HardwareStage
              buttons={buttons}
              sticks={sticks}
              triggers={{ left, right }}
              connected={live || demoActive}
            />
          </div>

          <div className="rounded-2xl border border-line bg-canvas/50 p-3">
            <div className="flex items-center justify-between gap-2 px-1">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink">
                <Spline aria-hidden="true" className="h-4 w-4 text-brand" />
                Trigger response
              </span>
              <span className="font-mono text-[10px] tracking-wide text-muted uppercase tabular-nums">
                {CURVE_KIND_LABELS[curve.kind]}
              </span>
            </div>
            <div className="mt-2">
              <CurveChart curve={curve} leftTrigger={left} rightTrigger={right} />
            </div>
            <div className="mt-1 grid grid-cols-2 gap-2 font-mono text-[11px] text-muted tabular-nums">
              <p>
                L2 <span className="text-ink">{Math.round(left * 100)}%</span> →
                <span className="text-brand"> {Math.round(leftOutput * 100)}%</span>
              </p>
              <p>
                R2 <span className="text-ink">{Math.round(right * 100)}%</span> →
                <span className="text-brand"> {Math.round(rightOutput * 100)}%</span>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
