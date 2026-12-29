import { useState } from 'react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import {
  addCustomPoint,
  CURVE_KIND_LABELS,
  CURVE_KINDS,
  curveForKind,
  evaluateCurve,
  MAX_CUSTOM_POINTS,
  removeCustomPoint,
  validateCustomPoints,
  type CurveKind,
  type CurvePoint,
} from '../../domain/curves';
import { cx } from '../../lib/utils';
import { useInputStore } from '../../stores/inputStore';
import { useProfileStore } from '../../stores/profileStore';
import { CurveChart } from './CurveChart';

const secondaryButtonClass =
  'rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-slate-50 disabled:cursor-not-allowed disabled:border-slate-800 disabled:text-slate-500';
const smallButtonClass =
  'rounded-md border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-slate-50 disabled:cursor-not-allowed disabled:border-slate-800 disabled:text-slate-500';
const numberInputClass =
  'w-20 rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono text-sm text-slate-100 disabled:border-slate-800 disabled:text-slate-400';

interface TriggerReadoutProps {
  label: string;
  trigger: 'l2' | 'r2';
  raw: number;
  output: number;
}

function TriggerReadout({ label, trigger, raw, output }: TriggerReadoutProps) {
  return (
    <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-4">
      <p className="font-medium text-slate-100">{label}</p>
      <dl className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <dt className="text-xs text-slate-400">Raw input</dt>
          <dd data-readout={`${trigger}-raw`} className="mt-1 font-mono text-lg text-slate-100">
            {Math.round(raw * 100)}%
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-400">Mapped output</dt>
          <dd data-readout={`${trigger}-output`} className="mt-1 font-mono text-lg text-teal-300">
            {Math.round(output * 100)}%
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function TriggerCurvesPage() {
  const snapshot = useInputStore((state) => state.snapshot);
  const curve = useProfileStore((state) => state.curve);
  const profiles = useProfileStore((state) => state.profiles);
  const activeProfileId = useProfileStore((state) => state.activeProfileId);
  const setCurve = useProfileStore((state) => state.setCurve);
  const resetCurve = useProfileStore((state) => state.resetCurve);
  const [editError, setEditError] = useState<string | null>(null);

  const activeProfile = activeProfileId
    ? profiles.find((profile) => profile.id === activeProfileId)
    : undefined;
  const leftRaw = snapshot.leftTrigger;
  const rightRaw = snapshot.rightTrigger;
  const leftOutput = evaluateCurve(curve, leftRaw);
  const rightOutput = evaluateCurve(curve, rightRaw);

  function selectKind(kind: CurveKind) {
    setEditError(null);
    setCurve(curveForKind(kind, curve));
  }

  function updatePoint(index: number, patch: Partial<CurvePoint>) {
    if (curve.kind !== 'custom') {
      return;
    }
    const candidate = curve.points.map((point, pointIndex) =>
      pointIndex === index ? { ...point, ...patch } : point,
    );
    const issue = validateCustomPoints(candidate);
    if (issue) {
      setEditError(issue.message);
      return;
    }
    setEditError(null);
    setCurve({ kind: 'custom', points: candidate });
  }

  function addPoint() {
    if (curve.kind !== 'custom') {
      return;
    }
    const next = addCustomPoint(curve.points);
    if (next.length === curve.points.length) {
      return;
    }
    const issue = validateCustomPoints(next);
    if (issue) {
      setEditError(issue.message);
      return;
    }
    setEditError(null);
    setCurve({ kind: 'custom', points: next });
  }

  function removePoint(index: number) {
    if (curve.kind !== 'custom') {
      return;
    }
    const next = removeCustomPoint(curve.points, index);
    if (next.length === curve.points.length) {
      return;
    }
    setEditError(null);
    setCurve({ kind: 'custom', points: next });
  }

  return (
    <div>
      <PageHeader
        title="Trigger curves"
        description="Compare live raw L2/R2 input with app-only response curves. Curves change the app preview only."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Curve preview">
          <CurveChart curve={curve} leftTrigger={leftRaw} rightTrigger={rightRaw} />
          <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-xs text-slate-400">
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded bg-teal-400" aria-hidden="true" />
              Curve
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-300" aria-hidden="true" />
              L2
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-300" aria-hidden="true" />
              R2
            </span>
          </div>
          <p className="mt-3 text-center text-sm text-slate-400">
            Active profile:{' '}
            <span
              data-active-profile={activeProfile?.name ?? ''}
              className="font-medium text-slate-100"
            >
              {activeProfile?.name ?? 'None'}
            </span>
          </p>
        </Panel>

        <Panel title="Curve settings">
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
            App-only curve. Does not change the controller.
          </p>

          <fieldset className="mt-4">
            <legend className="text-xs font-medium uppercase tracking-wide text-slate-500">
              Curve
            </legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {CURVE_KINDS.map((kind) => (
                <label
                  key={kind}
                  className={cx(
                    'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm',
                    curve.kind === kind
                      ? 'border-teal-400 bg-teal-500/10 text-teal-200'
                      : 'border-slate-800 bg-slate-950/40 text-slate-300',
                  )}
                >
                  <input
                    type="radio"
                    name="trigger-curve"
                    value={kind}
                    checked={curve.kind === kind}
                    onChange={() => selectKind(kind)}
                    className="accent-teal-400"
                  />
                  {CURVE_KIND_LABELS[kind]}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="mt-4">
            <button
              type="button"
              className={secondaryButtonClass}
              onClick={() => {
                setEditError(null);
                resetCurve();
              }}
            >
              Reset curve to Linear
            </button>
          </div>

          {curve.kind === 'custom' ? (
            <div className="mt-5 border-t border-slate-800 pt-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">
                  Custom points
                </h3>
                <button
                  type="button"
                  className={smallButtonClass}
                  disabled={curve.points.length >= MAX_CUSTOM_POINTS}
                  onClick={addPoint}
                >
                  Add point
                </button>
              </div>
              <ol className="mt-3 space-y-2">
                {curve.points.map((point, index) => {
                  const isEndpoint = index === 0 || index === curve.points.length - 1;
                  return (
                    <li key={index} className="flex flex-wrap items-center gap-2">
                      <span className="w-14 text-xs text-slate-500">Point {index + 1}</span>
                      <label className="flex items-center gap-1 text-xs text-slate-400">
                        X
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step={0.05}
                          inputMode="decimal"
                          aria-label={`Point ${index + 1} X`}
                          className={numberInputClass}
                          value={point.x}
                          disabled={isEndpoint}
                          onChange={(event) => updatePoint(index, { x: event.target.valueAsNumber })}
                        />
                      </label>
                      <label className="flex items-center gap-1 text-xs text-slate-400">
                        Y
                        <input
                          type="number"
                          min={0}
                          max={1}
                          step={0.05}
                          inputMode="decimal"
                          aria-label={`Point ${index + 1} Y`}
                          className={numberInputClass}
                          value={point.y}
                          disabled={isEndpoint}
                          onChange={(event) => updatePoint(index, { y: event.target.valueAsNumber })}
                        />
                      </label>
                      {isEndpoint ? (
                        <span className="text-xs text-slate-500">Fixed</span>
                      ) : (
                        <button
                          type="button"
                          className={smallButtonClass}
                          aria-label={`Remove point ${index + 1}`}
                          onClick={() => removePoint(index)}
                        >
                          Remove
                        </button>
                      )}
                    </li>
                  );
                })}
              </ol>
              <p className="mt-3 text-xs text-slate-500">
                2–8 points. First point fixed at (0, 0), last point fixed at (1, 1). X must
                increase from left to right.
              </p>
              {editError ? (
                <p role="alert" className="mt-2 text-sm text-rose-300">
                  {editError}
                </p>
              ) : null}
            </div>
          ) : null}
        </Panel>
      </div>

      <Panel title="Live trigger mapping" className="mt-4">
        {!snapshot.connected ? (
          <p role="status" className="mb-3 text-sm text-slate-400">
            No gamepad detected. Connect the controller and press L2 or R2 to see live mapping.
            Curve controls still work.
          </p>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <TriggerReadout label="L2" trigger="l2" raw={leftRaw} output={leftOutput} />
          <TriggerReadout label="R2" trigger="r2" raw={rightRaw} output={rightOutput} />
        </div>
      </Panel>
    </div>
  );
}
