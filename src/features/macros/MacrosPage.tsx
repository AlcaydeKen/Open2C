import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Download,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { PrepareOnboardLink } from '../onboard/PrepareOnboardLink';
import { Panel } from '../../components/ui/Panel';
import { BUTTON_IDS, BUTTON_LABELS, type ButtonId } from '../../domain/input';
import {
  compileMacroPayload,
  framesToMs,
  LOOP_MODE_LABELS,
  LOOP_MODES,
  macroPassCount,
  macroPassIsReverse,
  macroTotalDurationMs,
  msToFrames,
  STICK_DIRECTION_LABELS,
  STICK_DIRECTIONS,
  stepTargetKey,
  type LoopMode,
  type MacroProfile,
  type MacroStep,
  type StickDirection,
  type StickSide,
} from '../../domain/macros';
import { downloadTextFile } from '../../lib/download';
import { cx } from '../../lib/utils';
import { useMacroStore } from '../../stores/macroStore';
import { MacroTimeline } from './MacroTimeline';
import { MacroTrainer } from './MacroTrainer';

function snappedMsLabel(frames: number): string {
  const value = framesToMs(frames);
  return String(Number(value.toFixed(2)));
}

const fieldClass =
  'w-full rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-sm text-ink transition-colors duration-150 placeholder:text-muted focus:border-brand focus:outline-none disabled:cursor-not-allowed disabled:opacity-60';
const primaryButtonClass =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-brand-strong px-4 py-2 text-sm font-semibold text-accent-contrast shadow-button transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted disabled:active:scale-100';
const secondaryButtonClass =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-line px-3 py-2 text-sm font-medium text-ink transition duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';
const iconButtonClass =
  'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line text-muted transition-colors duration-150 hover:border-line-strong hover:text-ink';
const iconDangerButtonClass =
  'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-danger/40 text-danger transition-colors duration-150 hover:border-danger hover:bg-danger/10';

type StepKind = MacroStep['kind'];

function payloadFilename(macro: MacroProfile): string {
  const slug = macro.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `open2c-macro-payload-${slug || 'macro'}.json`;
}

function previewFrameAt(profile: MacroProfile, elapsedMs: number): number {
  const totalMs = macroTotalDurationMs(profile);
  const passMs = framesToMs(profile.durationFrames);
  if (totalMs <= 0 || passMs <= 0) {
    return 0;
  }
  if (elapsedMs >= totalMs) {
    return profile.durationFrames;
  }
  const passCount = macroPassCount(profile);
  const passIndex = Math.min(passCount - 1, Math.floor(Math.max(0, elapsedMs) / passMs));
  const localMs = Math.max(0, Math.min(passMs, elapsedMs - passIndex * passMs));
  return macroPassIsReverse(profile, passIndex)
    ? profile.durationFrames * (1 - localMs / passMs)
    : profile.durationFrames * (localMs / passMs);
}

function MacroEditor({ macro }: { macro: MacroProfile }) {
  const update = useMacroStore((state) => state.update);
  const validationError = useMacroStore((state) => state.validationError);

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewElapsedMs, setPreviewElapsedMs] = useState(0);
  const previewStartRef = useRef(0);

  const [addKind, setAddKind] = useState<StepKind>('button');
  const [addButton, setAddButton] = useState<ButtonId>('a');
  const [addStick, setAddStick] = useState<StickSide>('left');
  const [addDirection, setAddDirection] = useState<StickDirection>('up');
  const [addTrigger, setAddTrigger] = useState<StickSide>('right');
  const [addTriggerValue, setAddTriggerValue] = useState(1);
  const [addStartFrames, setAddStartFrames] = useState(0);
  const [addDurationFrames, setAddDurationFrames] = useState(30);

  const errorMessage = editError ?? validationError;
  const totalMs = macroTotalDurationMs(macro);
  const passCount = macroPassCount(macro);

  async function commit(candidate: MacroProfile): Promise<boolean> {
    const ok = await update(candidate);
    if (ok) {
      setEditError(null);
    }
    return ok;
  }

  useEffect(() => {
    if (!previewPlaying) {
      return;
    }
    let frame = 0;
    let stopped = false;
    const tick = () => {
      if (stopped) {
        return;
      }
      const elapsed = performance.now() - previewStartRef.current;
      if (elapsed >= totalMs) {
        stopped = true;
        setPreviewElapsedMs(totalMs);
        setPreviewPlaying(false);
        return;
      }
      setPreviewElapsedMs(elapsed);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
    };
  }, [previewPlaying, totalMs]);

  function startPreview() {
    previewStartRef.current = performance.now();
    setPreviewElapsedMs(0);
    setPreviewPlaying(true);
  }

  function stopPreview() {
    setPreviewPlaying(false);
  }

  function resetPreview() {
    setPreviewPlaying(false);
    setPreviewElapsedMs(0);
  }

  function updateStep(index: number, step: MacroStep) {
    const steps = macro.steps.map((item, itemIndex) => (itemIndex === index ? step : item));
    void commit({ ...macro, steps });
  }

  function deleteStep(index: number) {
    const steps = macro.steps.filter((_, itemIndex) => itemIndex !== index);
    setSelectedIndex(null);
    void commit({ ...macro, steps });
  }

  function duplicateStep(index: number) {
    const step = macro.steps[index];
    if (!step) {
      return;
    }
    const key = stepTargetKey(step);
    const overlaps = (start: number) =>
      macro.steps.some(
        (item) =>
          stepTargetKey(item) === key &&
          start < item.startFrame + item.durationFrames &&
          item.startFrame < start + step.durationFrames,
      );
    let slot: number | null = null;
    const preferred = step.startFrame + step.durationFrames;
    if (preferred + step.durationFrames <= macro.durationFrames && !overlaps(preferred)) {
      slot = preferred;
    } else {
      for (
        let start = 0;
        start + step.durationFrames <= macro.durationFrames;
        start += 1
      ) {
        if (!overlaps(start)) {
          slot = start;
          break;
        }
      }
    }
    if (slot === null) {
      setEditError('No free space to duplicate this step. Increase the macro duration first.');
      return;
    }
    const copy = { ...step, startFrame: slot };
    const steps = [...macro.steps, copy];
    const newIndex = steps.length - 1;
    void commit({ ...macro, steps }).then((ok) => {
      if (ok) {
        setSelectedIndex(newIndex);
      }
    });
  }

  function addStep() {
    const base = {
      startFrame: addStartFrames,
      durationFrames: addDurationFrames,
    };
    const step: MacroStep =
      addKind === 'button'
        ? { kind: 'button', button: addButton, ...base }
        : addKind === 'stick'
          ? { kind: 'stick', stick: addStick, direction: addDirection, ...base }
          : {
              kind: 'trigger',
              trigger: addTrigger,
              value: Number.isFinite(addTriggerValue) ? addTriggerValue : 1,
              ...base,
            };
    const steps = [...macro.steps, step];
    void commit({ ...macro, steps });
  }

  const playheadFrame =
    previewPlaying || previewElapsedMs > 0
      ? previewFrameAt(macro, previewElapsedMs)
      : null;

  const payloadJson = useMemo(() => {
    try {
      return JSON.stringify(compileMacroPayload(macro), null, 2);
    } catch {
      return null;
    }
  }, [macro]);

  const previewPassIndex =
    totalMs > 0 && (previewPlaying || previewElapsedMs > 0)
      ? Math.min(
          passCount - 1,
          Math.floor(
            Math.min(previewElapsedMs, Math.max(0, totalMs - 0.0001)) /
              framesToMs(macro.durationFrames),
          ),
        )
      : 0;

  return (
    <div className="space-y-4">
      {errorMessage ? (
        <p
          role="alert"
          data-macro-error
          className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-2.5 text-sm text-danger"
        >
          {errorMessage}
        </p>
      ) : null}

      <Panel title="Macro timeline">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs text-muted">
            Duration frames (1–3600)
            <input
              type="number"
              min={1}
              max={3600}
              step={1}
              className={cx(fieldClass, 'mt-1')}
              value={macro.durationFrames}
              onChange={(event) => {
                const value = event.target.valueAsNumber;
                if (!Number.isFinite(value)) return;
                void commit({ ...macro, durationFrames: Math.round(value) });
              }}
            />
          </label>
          <label className="text-xs text-muted">
            Duration ms (snapped)
            <input
              type="number"
              min={1}
              step={1}
              className={cx(fieldClass, 'mt-1')}
              value={snappedMsLabel(macro.durationFrames)}
              onChange={(event) => {
                const value = event.target.valueAsNumber;
                if (!Number.isFinite(value)) return;
                void commit({ ...macro, durationFrames: Math.max(1, msToFrames(value)) });
              }}
            />
          </label>
          <label className="text-xs text-muted">
            Loop mode
            <select
              className={cx(fieldClass, 'mt-1')}
              value={macro.loopMode}
              onChange={(event) => {
                const loopMode = event.target.value as LoopMode;
                void commit({
                  ...macro,
                  loopMode,
                  loopCount: loopMode === 'once' ? 1 : macro.loopCount,
                });
              }}
            >
              {LOOP_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {LOOP_MODE_LABELS[mode]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-muted">
            Loop count (1–99)
            <input
              type="number"
              min={1}
              max={99}
              step={1}
              className={cx(fieldClass, 'mt-1')}
              value={macro.loopCount}
              disabled={macro.loopMode === 'once'}
              onChange={(event) => {
                const value = event.target.valueAsNumber;
                if (!Number.isFinite(value)) return;
                void commit({ ...macro, loopCount: Math.round(value) });
              }}
            />
          </label>
        </div>
        <p className="mt-2 font-mono text-[11px] text-muted tabular-nums">
          {macro.durationFrames}f · {snappedMsLabel(macro.durationFrames)} ms · {passCount}{' '}
          {passCount === 1 ? 'pass' : 'passes'} · total {Math.round(totalMs)} ms · 60 fps
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={primaryButtonClass}
            disabled={previewPlaying}
            onClick={startPreview}
          >
            <Play aria-hidden="true" className="h-3.5 w-3.5" />
            Play preview
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={!previewPlaying}
            onClick={stopPreview}
          >
            <Square aria-hidden="true" className="h-3.5 w-3.5" />
            Stop
          </button>
          <button type="button" className={secondaryButtonClass} onClick={resetPreview}>
            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
            Reset playhead
          </button>
          <span className="text-xs text-muted" role="status" aria-live="polite">
            {previewPlaying || previewElapsedMs > 0
              ? `Preview pass ${previewPassIndex + 1} of ${passCount}.`
              : 'Preview is visual only. It never sends to the controller.'}
          </span>
        </div>

        <div className="mt-4">
          <MacroTimeline
            profile={macro}
            selectedIndex={selectedIndex}
            onSelect={setSelectedIndex}
            onUpdateStep={updateStep}
            onDuplicateStep={duplicateStep}
            onDeleteStep={deleteStep}
            playheadFrame={playheadFrame}
          />
        </div>
      </Panel>

      <Panel title="Add step">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-xs text-muted">
            Step kind
            <select
              className={cx(fieldClass, 'mt-1')}
              value={addKind}
              onChange={(event) => setAddKind(event.target.value as StepKind)}
            >
              <option value="button">Button</option>
              <option value="stick">Stick</option>
              <option value="trigger">Trigger</option>
            </select>
          </label>

          {addKind === 'button' ? (
            <label className="text-xs text-muted">
              Button
              <select
                className={cx(fieldClass, 'mt-1')}
                value={addButton}
                onChange={(event) => setAddButton(event.target.value as ButtonId)}
              >
                {BUTTON_IDS.map((button) => (
                  <option key={button} value={button}>
                    {BUTTON_LABELS[button]}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {addKind === 'stick' ? (
            <>
              <label className="text-xs text-muted">
                Stick
                <select
                  className={cx(fieldClass, 'mt-1')}
                  value={addStick}
                  onChange={(event) => setAddStick(event.target.value as StickSide)}
                >
                  <option value="left">Left stick</option>
                  <option value="right">Right stick</option>
                </select>
              </label>
              <label className="text-xs text-muted">
                Direction
                <select
                  className={cx(fieldClass, 'mt-1')}
                  value={addDirection}
                  onChange={(event) => setAddDirection(event.target.value as StickDirection)}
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

          {addKind === 'trigger' ? (
            <>
              <label className="text-xs text-muted">
                Trigger
                <select
                  className={cx(fieldClass, 'mt-1')}
                  value={addTrigger}
                  onChange={(event) => setAddTrigger(event.target.value as StickSide)}
                >
                  <option value="left">L2</option>
                  <option value="right">R2</option>
                </select>
              </label>
              <label className="text-xs text-muted">
                Trigger value (0–1)
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  className={cx(fieldClass, 'mt-1')}
                  value={addTriggerValue}
                  onChange={(event) => {
                    const value = event.target.valueAsNumber;
                    if (Number.isFinite(value)) {
                      setAddTriggerValue(value);
                    }
                  }}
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
              className={cx(fieldClass, 'mt-1')}
              value={addStartFrames}
              onChange={(event) => {
                const value = event.target.valueAsNumber;
                if (Number.isFinite(value)) {
                  setAddStartFrames(Math.max(0, Math.round(value)));
                }
              }}
            />
          </label>
          <label className="text-xs text-muted">
            Start ms (snapped)
            <input
              type="number"
              min={0}
              step={1}
              className={cx(fieldClass, 'mt-1')}
              value={snappedMsLabel(addStartFrames)}
              onChange={(event) => {
                const value = event.target.valueAsNumber;
                if (Number.isFinite(value)) {
                  setAddStartFrames(msToFrames(value));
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
              className={cx(fieldClass, 'mt-1')}
              value={addDurationFrames}
              onChange={(event) => {
                const value = event.target.valueAsNumber;
                if (Number.isFinite(value)) {
                  setAddDurationFrames(Math.max(1, Math.round(value)));
                }
              }}
            />
          </label>
          <label className="text-xs text-muted">
            Duration ms (snapped)
            <input
              type="number"
              min={1}
              step={1}
              className={cx(fieldClass, 'mt-1')}
              value={snappedMsLabel(addDurationFrames)}
              onChange={(event) => {
                const value = event.target.valueAsNumber;
                if (Number.isFinite(value)) {
                  setAddDurationFrames(Math.max(1, msToFrames(value)));
                }
              }}
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" className={primaryButtonClass} onClick={addStep}>
            <Plus aria-hidden="true" className="h-3.5 w-3.5" />
            Add step
          </button>
          <p className="text-xs text-muted">
            {macro.steps.length} / 128 steps. Steps for different targets may overlap to make combos.
          </p>
        </div>
      </Panel>

      <MacroTrainer profile={macro} />

      <Panel title="V2 payload preview">
        <p className="text-sm font-medium text-warn">
          Preview only. Not written to your controller. Onboard writes are planned for v2.0.0.
        </p>
        {payloadJson ? (
          <>
            <pre
              data-payload-preview
              className="mt-3 max-h-80 overflow-auto rounded-xl border border-line bg-canvas/60 p-3 font-mono text-[11px] leading-relaxed text-ink tabular-nums"
            >
              {payloadJson}
            </pre>
            <div className="mt-3">
              <button
                type="button"
                className={secondaryButtonClass}
                onClick={() => downloadTextFile(payloadFilename(macro), payloadJson)}
              >
                <Download aria-hidden="true" className="h-3.5 w-3.5" />
                Download payload JSON
              </button>
            </div>
          </>
        ) : (
          <p className="mt-2 text-xs text-muted">Payload preview is not available for this macro.</p>
        )}
      </Panel>
    </div>
  );
}

export function MacrosPage() {
  const macros = useMacroStore((state) => state.macros);
  const activeMacroId = useMacroStore((state) => state.activeMacroId);
  const loading = useMacroStore((state) => state.loading);
  const error = useMacroStore((state) => state.error);
  const warning = useMacroStore((state) => state.warning);
  const load = useMacroStore((state) => state.load);
  const create = useMacroStore((state) => state.create);
  const rename = useMacroStore((state) => state.rename);
  const remove = useMacroStore((state) => state.remove);
  const setActive = useMacroStore((state) => state.setActive);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  useEffect(() => {
    void load();
  }, [load]);

  const activeMacro = macros.find((macro) => macro.id === activeMacroId) ?? null;

  async function handleRename(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const ok = await rename(id, renameValue);
    if (ok) {
      setRenamingId(null);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Studio / App-only"
        title="Macros"
        description="Build a 60 fps visual macro timeline, test your timing with live input, and preview a read-only v2 payload. Macros stay app-only in v1.2."
      />

      <p className="mb-4 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
        App-only macro timeline. Open2C does not write macros to your controller by default.
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <PrepareOnboardLink label="Prepare onboard write" />
      </div>

      {error ? (
        <p
          role="status"
          className="mb-4 rounded-xl border border-danger/30 bg-danger/10 px-4 py-2.5 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}
      {warning ? (
        <p
          role="status"
          className="mb-4 rounded-xl border border-warn/30 bg-warn/10 px-4 py-2.5 text-sm text-warn"
        >
          {warning}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Panel title="Saved macros">
          {loading ? (
            <p role="status" className="text-sm text-muted">
              Loading local macros...
            </p>
          ) : macros.length === 0 ? (
            <div>
              <p className="text-sm text-muted">
                No macros yet. Create a macro to start a timeline.
              </p>
              <button
                type="button"
                className={cx(primaryButtonClass, 'mt-3')}
                onClick={() => void create()}
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                New macro
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                className={cx(primaryButtonClass, 'w-full')}
                onClick={() => void create()}
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                New macro
              </button>
              <ul className="mt-3 space-y-2">
                {macros.map((macro) => {
                  const active = macro.id === activeMacroId;
                  return (
                    <li key={macro.id} data-macro-name={macro.name}>
                      {renamingId === macro.id ? (
                        <form onSubmit={(event) => void handleRename(event, macro.id)}>
                          <label className="text-[11px] text-muted">
                            Macro name
                            <input
                              className={cx(fieldClass, 'mt-1 text-xs')}
                              value={renameValue}
                              maxLength={60}
                              autoFocus
                              onChange={(event) => setRenameValue(event.target.value)}
                            />
                          </label>
                          <div className="mt-1.5 flex gap-1.5">
                            <button type="submit" className={iconButtonClass} aria-label="Save name">
                              <Save aria-hidden="true" className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              className={iconButtonClass}
                              aria-label="Cancel rename"
                              onClick={() => setRenamingId(null)}
                            >
                              <X aria-hidden="true" className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </form>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            aria-label={`Select ${macro.name}`}
                            aria-current={active ? 'true' : undefined}
                            onClick={() => setActive(macro.id)}
                            className={cx(
                              'min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-left transition-colors duration-150',
                              active
                                ? 'border-brand/40 bg-brand/10 text-brand'
                                : 'border-line bg-canvas/50 text-ink hover:border-line-strong',
                            )}
                          >
                            <span className="block truncate text-xs font-semibold">
                              {macro.name}
                            </span>
                            <span className="block font-mono text-[10px] text-muted tabular-nums">
                              {macro.steps.length} steps · {macro.durationFrames}f ·{' '}
                              {LOOP_MODE_LABELS[macro.loopMode]}
                            </span>
                          </button>
                          <button
                            type="button"
                            className={iconButtonClass}
                            aria-label={`Rename ${macro.name}`}
                            onClick={() => {
                              setRenamingId(macro.id);
                              setRenameValue(macro.name);
                            }}
                          >
                            <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            className={iconDangerButtonClass}
                            aria-label={`Delete ${macro.name}`}
                            onClick={() => void remove(macro.id)}
                          >
                            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </Panel>

        {activeMacro ? (
          <MacroEditor key={activeMacro.id} macro={activeMacro} />
        ) : (
          <Panel title="Macro timeline">
            <p className="text-sm text-muted">
              Create or select a saved macro to edit its timeline. Saved macros stay in local
              IndexedDB on this device.
            </p>
          </Panel>
        )}
      </div>
    </div>
  );
}
