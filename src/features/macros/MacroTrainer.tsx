import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, RotateCcw, Square } from 'lucide-react';
import { Panel } from '../../components/ui/Panel';
import { BUTTON_IDS, BUTTON_LABELS, type InputSnapshot } from '../../domain/input';
import {
  expandMacroSteps,
  framesToMs,
  macroPassCount,
  macroPassIsReverse,
  macroStepLabel,
  macroTotalDurationMs,
  type MacroProfile,
  type MacroStep,
} from '../../domain/macros';
import {
  isStepActiveAt,
  scoreMacroAttempt,
  TRAINER_TOLERANCE_MS,
  type TrainerResult,
  type TrainerSample,
} from '../../domain/macroTrainer';
import { cx } from '../../lib/utils';
import { useInputStore } from '../../stores/inputStore';

const primaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-strong px-4 py-2 text-sm font-semibold text-accent-contrast shadow-button transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted disabled:active:scale-100';
const secondaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink transition duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';

function liveInputMarkers(snapshot: InputSnapshot): string[] {
  if (!snapshot.connected) {
    return [];
  }
  const markers: string[] = [];
  for (const id of BUTTON_IDS) {
    if (snapshot.buttons[id]) {
      markers.push(BUTTON_LABELS[id]);
    }
  }
  const leftRadius = Math.hypot(snapshot.leftStick.x, snapshot.leftStick.y);
  if (Number.isFinite(leftRadius) && leftRadius >= 0.5) {
    markers.push(`Left stick ${leftRadius.toFixed(2)}`);
  }
  const rightRadius = Math.hypot(snapshot.rightStick.x, snapshot.rightStick.y);
  if (Number.isFinite(rightRadius) && rightRadius >= 0.5) {
    markers.push(`Right stick ${rightRadius.toFixed(2)}`);
  }
  if (snapshot.leftTrigger >= 0.05) {
    markers.push(`L2 ${Math.round(snapshot.leftTrigger * 100)}%`);
  }
  if (snapshot.rightTrigger >= 0.05) {
    markers.push(`R2 ${Math.round(snapshot.rightTrigger * 100)}%`);
  }
  return markers;
}

function formatDelta(delta: number | null): string {
  if (delta === null) {
    return 'Missed';
  }
  const rounded = Math.round(delta * 10) / 10;
  return `${rounded >= 0 ? '+' : ''}${rounded.toFixed(1)} ms`;
}

function stepColorClass(step: MacroStep): string {
  if (step.kind === 'button') return 'border-brand/40 bg-brand/20 text-brand';
  if (step.kind === 'stick') return 'border-info/40 bg-info/15 text-info';
  return 'border-warn/40 bg-warn/15 text-warn';
}

interface AttemptRecord {
  id: number;
  score: number;
  grade: string;
  accuracyPercent: number;
  at: string;
}

interface MacroTrainerProps {
  profile: MacroProfile;
}

/** Live combo timing trainer. Reads input only and never sends HID reports. */
export function MacroTrainer({ profile }: MacroTrainerProps) {
  const snapshot = useInputStore((state) => state.snapshot);
  const connected = snapshot.connected;
  const [status, setStatus] = useState<'idle' | 'running' | 'done'>('idle');
  const [runProfile, setRunProfile] = useState<MacroProfile | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [result, setResult] = useState<TrainerResult | null>(null);
  const [history, setHistory] = useState<AttemptRecord[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const samplesRef = useRef<TrainerSample[]>([]);
  const startRef = useRef(0);
  const attemptIdRef = useRef(0);

  useEffect(() => {
    if (status !== 'running' || !runProfile) {
      return;
    }
    const totalMs = macroTotalDurationMs(runProfile);
    let frame = 0;
    let stopped = false;

    const tick = () => {
      if (stopped) {
        return;
      }
      const current = useInputStore.getState().snapshot;
      if (!current.connected) {
        stopped = true;
        samplesRef.current = [];
        setStatus('idle');
        setResult(null);
        setElapsedMs(0);
        setMessage('Controller disconnected. Trainer stopped.');
        return;
      }
      const elapsed = Math.min(performance.now() - startRef.current, totalMs);
      samplesRef.current.push({ timeMs: elapsed, snapshot: current });
      if (samplesRef.current.length > 200000) {
        samplesRef.current.shift();
      }
      if (elapsed >= totalMs) {
        stopped = true;
        const scored = scoreMacroAttempt(runProfile, samplesRef.current, { runEndMs: totalMs });
        setElapsedMs(totalMs);
        setResult(scored);
        attemptIdRef.current += 1;
        setHistory((previous) =>
          [
            {
              id: attemptIdRef.current,
              score: scored.score,
              grade: scored.grade,
              accuracyPercent: scored.accuracyPercent,
              at: new Date().toLocaleTimeString(),
            },
            ...previous,
          ].slice(0, 5),
        );
        setStatus('done');
        setMessage(null);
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
  }, [status, runProfile]);

  function startRun() {
    if (!connected || profile.steps.length === 0) {
      return;
    }
    samplesRef.current = [];
    startRef.current = performance.now();
    setRunProfile(profile);
    setElapsedMs(0);
    setResult(null);
    setMessage(null);
    setStatus('running');
  }

  function stopRun() {
    samplesRef.current = [];
    setStatus('idle');
    setElapsedMs(0);
    setResult(null);
    setMessage('Trainer stopped early. No score recorded.');
  }

  function resetRun() {
    samplesRef.current = [];
    setStatus('idle');
    setRunProfile(null);
    setElapsedMs(0);
    setResult(null);
    setMessage(null);
  }

  const displayProfile = runProfile ?? profile;
  const totalMs = macroTotalDurationMs(displayProfile);
  const passMs = framesToMs(displayProfile.durationFrames);
  const passCount = macroPassCount(displayProfile);
  const passIndex =
    totalMs > 0 && status !== 'idle'
      ? Math.min(passCount - 1, Math.floor(Math.min(elapsedMs, totalMs - 0.0001) / passMs))
      : 0;
  const localMs = Math.max(0, Math.min(passMs, elapsedMs - passIndex * passMs));
  const passReverse = macroPassIsReverse(displayProfile, passIndex);
  const playheadMs =
    status === 'idle'
      ? 0
      : elapsedMs >= totalMs
        ? totalMs
        : passReverse
          ? passIndex * passMs + (passMs - localMs)
          : elapsedMs;
  const playheadPercent = totalMs > 0 ? Math.max(0, Math.min(100, (playheadMs / totalMs) * 100)) : 0;
  const expanded = useMemo(() => expandMacroSteps(displayProfile), [displayProfile]);
  const markers = status === 'running' ? liveInputMarkers(snapshot) : [];
  const remainingSeconds = Math.max(0, (totalMs - elapsedMs) / 1000);

  return (
    <Panel title="Combo Timing Trainer">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={primaryButtonClass}
          disabled={!connected || profile.steps.length === 0 || status === 'running'}
          onClick={startRun}
        >
          <Play aria-hidden="true" className="h-3.5 w-3.5" />
          Start trainer
        </button>
        <button
          type="button"
          className={secondaryButtonClass}
          disabled={status !== 'running'}
          onClick={stopRun}
        >
          <Square aria-hidden="true" className="h-3.5 w-3.5" />
          Stop trainer
        </button>
        <button type="button" className={secondaryButtonClass} onClick={resetRun}>
          <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
          Reset trainer
        </button>
      </div>

      <p role="status" aria-live="polite" className="mt-3 text-sm text-ink">
        {!connected
          ? 'No gamepad connected. Connect a controller to start the trainer.'
          : profile.steps.length === 0
            ? 'Add at least one step to run the trainer.'
            : status === 'running'
              ? `Trainer running. Pass ${passIndex + 1} of ${passCount}. ${remainingSeconds.toFixed(1)} s left.`
              : status === 'done' && result
                ? `Trainer complete. Score ${result.score}, grade ${result.grade}.`
                : 'Ready. Start trainer, then press the steps in time with the timeline.'}
      </p>
      {message ? (
        <p className="mt-2 rounded-lg border border-line bg-canvas/60 px-3 py-2 text-xs text-muted">
          {message}
        </p>
      ) : null}

      <div className="mt-4 rounded-xl border border-line bg-canvas/50 p-3">
        <div className="flex items-center justify-between gap-2 text-xs text-muted">
          <span>Timeline</span>
          <span className="font-mono tabular-nums">
            {Math.round(elapsedMs)} / {Math.round(totalMs)} ms · pass {passIndex + 1} /{' '}
            {passCount}
          </span>
        </div>
        <div className="relative mt-2 h-14 overflow-hidden rounded-lg border border-line bg-surface">
          {expanded.map((item, index) => {
            const left = totalMs > 0 ? (item.startMs / totalMs) * 100 : 0;
            const width = totalMs > 0 ? (item.durationMs / totalMs) * 100 : 0;
            const liveActive = status === 'running' && isStepActiveAt(item.step, snapshot);
            return (
              <div
                key={`${item.pass}-${index}`}
                title={`${macroStepLabel(item.step)} · ${Math.round(item.startMs)} ms`}
                className={cx(
                  'absolute top-2 bottom-2 overflow-hidden rounded border px-1 text-[9px] font-semibold whitespace-nowrap',
                  stepColorClass(item.step),
                  liveActive ? 'ring-2 ring-brand-bright' : '',
                )}
                style={{ left: `${left}%`, width: `${Math.max(width, 1.5)}%` }}
              >
                {item.step.kind === 'button' ? macroStepLabel(item.step) : ''}
              </div>
            );
          })}
          {status !== 'idle' ? (
            <div
              data-testid="trainer-playhead"
              aria-hidden="true"
              className="pointer-events-none absolute top-0 bottom-0 z-10 w-0.5 -translate-x-1/2 bg-brand-bright shadow-glow"
              style={{ left: `${playheadPercent}%` }}
            />
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px] text-muted">
          <span className="font-semibold">Input markers:</span>
          {markers.length === 0 ? (
            <span>{status === 'running' ? 'Neutral' : '—'}</span>
          ) : (
            markers.map((marker) => (
              <span
                key={marker}
                data-input-marker
                className="rounded-full border border-brand/30 bg-brand/10 px-2 py-0.5 font-semibold text-brand"
              >
                {marker}
              </span>
            ))
          )}
        </div>
      </div>

      {result ? (
        <div className="mt-4">
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2.5 shadow-inset">
              <dt className="text-[11px] font-medium tracking-wider text-muted uppercase">Score</dt>
              <dd
                data-trainer-score
                className="mt-1.5 font-mono text-xl font-semibold text-ink tabular-nums"
              >
                {result.score}
              </dd>
            </div>
            <div className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2.5 shadow-inset">
              <dt className="text-[11px] font-medium tracking-wider text-muted uppercase">Grade</dt>
              <dd
                data-trainer-grade
                className="mt-1.5 font-mono text-xl font-semibold text-brand tabular-nums"
              >
                {result.grade}
              </dd>
            </div>
            <div className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2.5 shadow-inset">
              <dt className="text-[11px] font-medium tracking-wider text-muted uppercase">
                Accuracy
              </dt>
              <dd
                data-trainer-accuracy
                className="mt-1.5 font-mono text-xl font-semibold text-ink tabular-nums"
              >
                {result.accuracyPercent}%
              </dd>
            </div>
            <div className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2.5 shadow-inset">
              <dt className="text-[11px] font-medium tracking-wider text-muted uppercase">
                Avg start error
              </dt>
              <dd
                data-trainer-avg-error
                className="mt-1.5 font-mono text-xl font-semibold text-ink tabular-nums"
              >
                {result.avgStartErrorMs !== null ? `${result.avgStartErrorMs.toFixed(1)} ms` : '—'}
              </dd>
            </div>
          </dl>

          <div className="mt-3 overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[560px] text-left text-xs">
              <caption className="sr-only">Per-step trainer results</caption>
              <thead className="border-b border-line bg-canvas/70 text-[10px] tracking-wider text-muted uppercase">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Step
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Expected
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Start delta
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Hold delta
                  </th>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    Score
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {result.steps.map((stepResult) => (
                  <tr key={stepResult.index} data-trainer-step>
                    <td className="px-3 py-2 font-medium text-ink">
                      {macroStepLabel(stepResult.step)}
                      {stepResult.pass > 0 ? ` (pass ${stepResult.pass + 1})` : ''}
                      {!stepResult.matched ? (
                        <span className="ml-1.5 rounded-full bg-danger/15 px-1.5 py-0.5 text-[10px] font-semibold text-danger">
                          Missed
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2 font-mono text-muted tabular-nums">
                      {Math.round(stepResult.expectedStartMs)} ms
                    </td>
                    <td className="px-3 py-2 font-mono text-ink tabular-nums">
                      {formatDelta(stepResult.startDeltaMs)}
                    </td>
                    <td className="px-3 py-2 font-mono text-ink tabular-nums">
                      {formatDelta(stepResult.holdDeltaMs)}
                    </td>
                    <td className="px-3 py-2 font-mono text-ink tabular-nums">
                      {stepResult.score}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {history.length > 0 ? (
        <div className="mt-4">
          <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">
            Attempt history (memory only)
          </h3>
          <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
            {history.map((attempt) => (
              <li
                key={attempt.id}
                data-trainer-attempt
                className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
              >
                <span className="font-mono text-muted tabular-nums">{attempt.at}</span>
                <span className="font-mono text-ink tabular-nums">
                  {attempt.score} / {attempt.grade} · {attempt.accuracyPercent}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="mt-4 text-xs text-muted">
        Timing window: ±{TRAINER_TOLERANCE_MS} ms around each expected start. Step score = 100 − 70
        × (start error ÷ {TRAINER_TOLERANCE_MS} ms) − 30 × (hold error ÷ expected hold), clamped to
        0–100. Grades: S ≥ 95, A ≥ 85, B ≥ 70, C ≥ 50, D &lt; 50.
      </p>
    </Panel>
  );
}
