import { Copy, Trash2 } from 'lucide-react';
import { BUTTON_IDS, BUTTON_LABELS, type ButtonId } from '../../domain/input';
import {
  framesToMs,
  macroStepLabel,
  msToFrames,
  STICK_DIRECTION_LABELS,
  STICK_DIRECTIONS,
  STICK_SIDES,
  type MacroProfile,
  type MacroStep,
  type StickDirection,
  type StickSide,
} from '../../domain/macros';
import { cx } from '../../lib/utils';

const inputClass =
  'w-full rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink transition-colors duration-150 placeholder:text-muted focus:border-brand focus:outline-none disabled:cursor-not-allowed disabled:opacity-60';
const smallButtonClass =
  'inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-line px-2.5 py-1.5 text-xs font-medium text-ink transition duration-150 ease-out hover:border-line-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted';
const dangerButtonClass =
  'inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg border border-danger/40 px-2.5 py-1.5 text-xs font-medium text-danger transition duration-150 ease-out hover:border-danger hover:bg-danger/10 active:scale-[0.98]';

function snappedMsLabel(frames: number): string {
  const value = framesToMs(frames);
  return String(Number(value.toFixed(2)));
}

function tickStepFor(durationFrames: number): number {
  const candidates = [1, 5, 10, 15, 30, 60, 120, 300, 600, 1200];
  for (const step of candidates) {
    if (durationFrames / step <= 12) {
      return step;
    }
  }
  return 1800;
}

function buildTicks(durationFrames: number): number[] {
  const step = tickStepFor(durationFrames);
  const ticks: number[] = [];
  for (let frame = 0; frame <= durationFrames; frame += step) {
    ticks.push(frame);
  }
  if (ticks[ticks.length - 1] !== durationFrames) {
    ticks.push(durationFrames);
  }
  return ticks;
}

interface TrackRow {
  key: string;
  label: string;
  stepIndices: number[];
}

interface TrackGroup {
  key: string;
  label: string;
  emptyLabel: string;
  rows: TrackRow[];
}

function buildGroups(profile: MacroProfile): TrackGroup[] {
  const buttonRows: TrackRow[] = [];
  for (const button of BUTTON_IDS) {
    const indices: number[] = [];
    profile.steps.forEach((step, index) => {
      if (step.kind === 'button' && step.button === button) {
        indices.push(index);
      }
    });
    if (indices.length > 0) {
      buttonRows.push({ key: `button:${button}`, label: BUTTON_LABELS[button], stepIndices: indices });
    }
  }

  const stickRow = (side: StickSide): TrackRow[] => {
    const indices: number[] = [];
    profile.steps.forEach((step, index) => {
      if (step.kind === 'stick' && step.stick === side) {
        indices.push(index);
      }
    });
    return indices.length > 0
      ? [
          {
            key: `stick:${side}`,
            label: side === 'left' ? 'Left stick' : 'Right stick',
            stepIndices: indices,
          },
        ]
      : [];
  };

  const triggerRow = (side: StickSide): TrackRow[] => {
    const indices: number[] = [];
    profile.steps.forEach((step, index) => {
      if (step.kind === 'trigger' && step.trigger === side) {
        indices.push(index);
      }
    });
    return indices.length > 0
      ? [
          {
            key: `trigger:${side}`,
            label: side === 'left' ? 'L2' : 'R2',
            stepIndices: indices,
          },
        ]
      : [];
  };

  return [
    { key: 'buttons', label: 'Buttons', emptyLabel: 'No button steps', rows: buttonRows },
    {
      key: 'left-stick',
      label: 'Left stick',
      emptyLabel: 'No left stick steps',
      rows: stickRow('left'),
    },
    {
      key: 'right-stick',
      label: 'Right stick',
      emptyLabel: 'No right stick steps',
      rows: stickRow('right'),
    },
    {
      key: 'triggers',
      label: 'Triggers',
      emptyLabel: 'No trigger steps',
      rows: [...triggerRow('left'), ...triggerRow('right')],
    },
  ];
}

interface MacroTimelineProps {
  profile: MacroProfile;
  selectedIndex: number | null;
  onSelect: (index: number | null) => void;
  onUpdateStep: (index: number, step: MacroStep) => void;
  onDuplicateStep: (index: number) => void;
  onDeleteStep: (index: number) => void;
  playheadFrame?: number | null;
  error?: string | null;
}

function StepInspector({
  profile,
  index,
  onUpdateStep,
  onDuplicateStep,
  onDeleteStep,
  error,
}: {
  profile: MacroProfile;
  index: number | null;
  onUpdateStep: (index: number, step: MacroStep) => void;
  onDuplicateStep: (index: number) => void;
  onDeleteStep: (index: number) => void;
  error?: string | null;
}) {
  const step = index !== null ? profile.steps[index] : undefined;

  if (index === null || !step) {
    return (
      <div data-step-inspector className="border-t border-line px-4 py-3">
        <h3 className="text-sm font-semibold text-ink">Step inspector</h3>
        <p className="mt-1 text-xs text-muted">Select a block on the timeline to edit it.</p>
      </div>
    );
  }

  const setStartFrame = (value: number) => {
    if (!Number.isFinite(value)) return;
    onUpdateStep(index, { ...step, startFrame: Math.round(value) });
  };
  const setDurationFrame = (value: number) => {
    if (!Number.isFinite(value)) return;
    onUpdateStep(index, { ...step, durationFrames: Math.round(value) });
  };

  return (
    <div data-step-inspector className="border-t border-line px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-ink">Step inspector</h3>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={smallButtonClass} onClick={() => onDuplicateStep(index)}>
            <Copy aria-hidden="true" className="h-3.5 w-3.5" />
            Duplicate step
          </button>
          <button type="button" className={dangerButtonClass} onClick={() => onDeleteStep(index)}>
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
            Delete step
          </button>
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {step.kind === 'button' ? (
          <label className="text-xs text-muted">
            Button
            <select
              className={cx(inputClass, 'mt-1')}
              value={step.button}
              onChange={(event) =>
                onUpdateStep(index, {
                  ...step,
                  button: event.target.value as ButtonId,
                })
              }
            >
              {BUTTON_IDS.map((button) => (
                <option key={button} value={button}>
                  {BUTTON_LABELS[button]}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {step.kind === 'stick' ? (
          <>
            <label className="text-xs text-muted">
              Stick
              <select
                className={cx(inputClass, 'mt-1')}
                value={step.stick}
                onChange={(event) =>
                  onUpdateStep(index, {
                    ...step,
                    stick: event.target.value as StickSide,
                  })
                }
              >
                {STICK_SIDES.map((side) => (
                  <option key={side} value={side}>
                    {side === 'left' ? 'Left stick' : 'Right stick'}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-muted">
              Direction
              <select
                className={cx(inputClass, 'mt-1')}
                value={step.direction}
                onChange={(event) =>
                  onUpdateStep(index, {
                    ...step,
                    direction: event.target.value as StickDirection,
                  })
                }
              >
                {STICK_DIRECTIONS.map((direction) => (
                  <option key={direction} value={direction}>
                    {STICK_DIRECTION_LABELS[direction]}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}

        {step.kind === 'trigger' ? (
          <>
            <label className="text-xs text-muted">
              Trigger
              <select
                className={cx(inputClass, 'mt-1')}
                value={step.trigger}
                onChange={(event) =>
                  onUpdateStep(index, {
                    ...step,
                    trigger: event.target.value as StickSide,
                  })
                }
              >
                {STICK_SIDES.map((side) => (
                  <option key={side} value={side}>
                    {side === 'left' ? 'L2' : 'R2'}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-muted">
              Trigger value (0–1)
              <input
                type="number"
                min={0}
                max={1}
                step={0.05}
                className={cx(inputClass, 'mt-1')}
                value={step.value}
                onChange={(event) =>
                  onUpdateStep(index, {
                    ...step,
                    value: event.target.valueAsNumber,
                  })
                }
              />
            </label>
          </>
        ) : null}

        <label className="text-xs text-muted">
          Start frame
          <input
            type="number"
            min={0}
            step={1}
            className={cx(inputClass, 'mt-1')}
            value={step.startFrame}
            onChange={(event) => setStartFrame(event.target.valueAsNumber)}
          />
        </label>
        <label className="text-xs text-muted">
          Start ms (snapped)
          <input
            type="number"
            min={0}
            step={1}
            className={cx(inputClass, 'mt-1')}
            value={snappedMsLabel(step.startFrame)}
            onChange={(event) => {
              const ms = event.target.valueAsNumber;
              if (Number.isFinite(ms)) {
                setStartFrame(msToFrames(ms));
              }
            }}
          />
        </label>
        <label className="text-xs text-muted">
          Duration frames
          <input
            type="number"
            min={1}
            step={1}
            className={cx(inputClass, 'mt-1')}
            value={step.durationFrames}
            onChange={(event) => setDurationFrame(event.target.valueAsNumber)}
          />
        </label>
        <label className="text-xs text-muted">
          Duration ms (snapped)
          <input
            type="number"
            min={0}
            step={1}
            className={cx(inputClass, 'mt-1')}
            value={snappedMsLabel(step.durationFrames)}
            onChange={(event) => {
              const ms = event.target.valueAsNumber;
              if (Number.isFinite(ms)) {
                setDurationFrame(Math.max(1, msToFrames(ms)));
              }
            }}
          />
        </label>
      </div>

      <p className="mt-2 font-mono text-[11px] text-muted tabular-nums">
        {macroStepLabel(step)} · {step.startFrame}f ({snappedMsLabel(step.startFrame)} ms) ·{' '}
        {step.durationFrames}f ({snappedMsLabel(step.durationFrames)} ms)
      </p>
      {error ? (
        <p
          role="alert"
          className="mt-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Frame/ms ruler, grouped tracks, blocks, and selected-step inspector. Visual only. */
export function MacroTimeline({
  profile,
  selectedIndex,
  onSelect,
  onUpdateStep,
  onDuplicateStep,
  onDeleteStep,
  playheadFrame = null,
  error,
}: MacroTimelineProps) {
  const duration = profile.durationFrames;
  const ticks = buildTicks(duration);
  const groups = buildGroups(profile);
  const playheadPercent =
    playheadFrame !== null
      ? Math.max(0, Math.min(100, (playheadFrame / duration) * 100))
      : null;

  return (
    <div>
      <div className="overflow-x-auto">
        <div className="min-w-[720px]">
          <div className="flex">
            <div className="w-24 shrink-0 pr-2 text-right text-[10px] font-semibold tracking-wider text-muted uppercase">
              Timeline
            </div>
            <div className="relative h-11 flex-1 border-b border-line">
              {ticks.map((frame) => (
                <div
                  key={frame}
                  className="absolute top-0 bottom-0 border-l border-line/70 pl-1"
                  style={{ left: `${(frame / duration) * 100}%` }}
                >
                  <span className="block font-mono text-[10px] leading-tight text-ink tabular-nums">
                    {frame}f
                  </span>
                  <span className="block font-mono text-[9px] leading-tight text-muted tabular-nums">
                    {Math.round(framesToMs(frame))} ms
                  </span>
                </div>
              ))}
              {playheadPercent !== null ? (
                <div
                  data-testid="timeline-playhead"
                  aria-hidden="true"
                  className="pointer-events-none absolute top-0 bottom-0 z-20 w-0.5 -translate-x-1/2 bg-brand-bright shadow-glow"
                  style={{ left: `${playheadPercent}%` }}
                />
              ) : null}
            </div>
          </div>

          {groups.map((group) => (
            <div key={group.key} data-track-group={group.key} className="mt-2">
              <div className="flex items-center gap-2 py-1">
                <span className="w-24 shrink-0 pr-2 text-right text-[10px] font-semibold tracking-wider text-muted uppercase">
                  {group.label}
                </span>
                <span className="h-px flex-1 bg-line/70" />
              </div>
              {group.rows.length === 0 ? (
                <div className="flex items-center">
                  <span className="w-24 shrink-0" />
                  <span className="flex-1 rounded-lg border border-dashed border-line px-2 py-1.5 text-[10px] text-muted">
                    {group.emptyLabel}
                  </span>
                </div>
              ) : (
                group.rows.map((row) => (
                  <div key={row.key} className="mb-1 flex items-center">
                    <span className="w-24 shrink-0 truncate pr-2 text-right text-[11px] text-muted">
                      {row.label}
                    </span>
                    <div className="relative h-9 flex-1 rounded-lg border border-line bg-canvas/60">
                      {ticks.map((frame) => (
                        <span
                          key={frame}
                          aria-hidden="true"
                          className="absolute top-0 bottom-0 border-l border-line/40"
                          style={{ left: `${(frame / duration) * 100}%` }}
                        />
                      ))}
                      {row.stepIndices.map((stepIndex) => {
                        const step = profile.steps[stepIndex];
                        const left = (step.startFrame / duration) * 100;
                        const width = (step.durationFrames / duration) * 100;
                        const selected = selectedIndex === stepIndex;
                        return (
                          <button
                            key={stepIndex}
                            type="button"
                            data-step-index={stepIndex}
                            data-step-target={row.key}
                            aria-label={`${macroStepLabel(step)}, frames ${step.startFrame} to ${step.startFrame + step.durationFrames}`}
                            aria-pressed={selected}
                            title={`${macroStepLabel(step)} · ${step.startFrame}f–${step.startFrame + step.durationFrames}f`}
                            onClick={() => onSelect(stepIndex)}
                            className={cx(
                              'absolute top-1 bottom-1 z-10 flex items-center overflow-hidden rounded-md border px-1 text-left text-[10px] font-semibold whitespace-nowrap transition-colors duration-150',
                              selected
                                ? 'border-brand-bright bg-brand/25 text-ink shadow-glow'
                                : 'border-brand/40 bg-brand/15 text-brand hover:border-brand hover:bg-brand/20',
                            )}
                            style={{
                              left: `${left}%`,
                              width: `${Math.max(width, 2)}%`,
                            }}
                          >
                            <span className="truncate">
                              {macroStepLabel(step)} · {step.durationFrames}f
                            </span>
                          </button>
                        );
                      })}
                      {playheadPercent !== null ? (
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute top-0 bottom-0 z-20 w-0.5 -translate-x-1/2 bg-brand-bright"
                          style={{ left: `${playheadPercent}%` }}
                        />
                      ) : null}
                    </div>
                  </div>
                ))
              )}
            </div>
          ))}
        </div>
      </div>

      <StepInspector
        profile={profile}
        index={selectedIndex}
        onUpdateStep={onUpdateStep}
        onDuplicateStep={onDuplicateStep}
        onDeleteStep={onDeleteStep}
        error={error}
      />
    </div>
  );
}
