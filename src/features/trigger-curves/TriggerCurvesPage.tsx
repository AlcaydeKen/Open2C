import { useState } from 'react';
import { Plus, RotateCcw, Spline, Trash2 } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { PrepareOnboardLink } from '../onboard/PrepareOnboardLink';
import { Panel } from '../../components/ui/Panel';
import { SegmentedPills, type SegmentedOption } from '../../components/ui/SegmentedPills';
import { SettingRow } from '../../components/ui/SettingRow';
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

const CURVE_OPTIONS: readonly SegmentedOption<CurveKind>[] = CURVE_KINDS.map((kind) => ({
  value: kind,
  label: CURVE_KIND_LABELS[kind],
}));

const secondaryButtonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink transition duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';
const smallButtonClass =
  'inline-flex items-center justify-center gap-1 rounded-md border border-line px-3 py-1.5 text-xs font-medium text-ink transition duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';
const numberInputClass =
  'w-20 rounded-md border border-line bg-canvas px-2 py-1.5 font-mono text-sm text-ink transition-colors duration-150 focus:border-brand focus:outline-none disabled:border-line disabled:text-muted';

interface TriggerReadoutProps {
  label: string;
  trigger: 'l2' | 'r2';
  raw: number;
  output: number;
}

function TriggerReadout({ label, trigger, raw, output }: TriggerReadoutProps) {
  return (
    <div className="rounded-xl border border-line/80 bg-canvas/50 p-4 shadow-inset">
      <p className="font-medium text-ink">{label}</p>
      <dl className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <dt className="text-xs text-muted">Raw input</dt>
          <dd
            data-readout={`${trigger}-raw`}
            className="mt-1 font-mono text-lg text-ink tabular-nums"
          >
            {Math.round(raw * 100)}%
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Mapped output</dt>
          <dd
            data-readout={`${trigger}-output`}
            className="mt-1 font-mono text-lg text-brand tabular-nums"
          >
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
        eyebrow="App-only / Response curves"
        title="Trigger curves"
        description="Compare live raw L2/R2 input with app-only response curves. Curves change the app preview only unless a guarded onboard plan is verified."
      />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <PrepareOnboardLink label="Prepare onboard write" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Curve preview">
          <CurveChart curve={curve} leftTrigger={leftRaw} rightTrigger={rightRaw} />
          <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded bg-brand-strong" aria-hidden="true" />
              Curve
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-warn" aria-hidden="true" />
              L2
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-info" aria-hidden="true" />
              R2
            </span>
          </div>
          <p className="mt-3 text-center text-sm text-muted">
            Active profile:{' '}
            <span data-active-profile={activeProfile?.name ?? ''} className="font-medium text-ink">
              {activeProfile?.name ?? 'None'}
            </span>
          </p>
        </Panel>

        <Panel title="Curve settings" flush>
          <p className="border-b border-line bg-warn/10 px-4 py-2.5 text-sm text-warn">
            App-only curve. Does not change the controller.
          </p>

          <SettingRow
            label="Response curve"
            description="Presets update mapped output instantly. Custom starts with 3 points."
            icon={Spline}
          >
            <SegmentedPills<CurveKind>
              name="trigger-curve"
              ariaLabel="Response curve"
              value={curve.kind}
              options={CURVE_OPTIONS}
              onChange={selectKind}
            />
          </SettingRow>

          <SettingRow
            label="Reset to default"
            description="Return to a straight linear response."
            icon={RotateCcw}
          >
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
          </SettingRow>

          {curve.kind === 'custom' ? (
            <div className="px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">
                  Custom points
                </h3>
                <button
                  type="button"
                  className={smallButtonClass}
                  disabled={curve.points.length >= MAX_CUSTOM_POINTS}
                  onClick={addPoint}
                >
                  <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                  Add point
                </button>
              </div>
              <ol className="mt-2 divide-y divide-line rounded-xl border border-line bg-canvas/40">
                {curve.points.map((point, index) => {
                  const isEndpoint = index === 0 || index === curve.points.length - 1;
                  return (
                    <li
                      key={index}
                      className="flex flex-wrap items-center gap-2 px-3 py-2"
                    >
                      <span className="w-14 font-mono text-xs text-muted tabular-nums">
                        Point {index + 1}
                      </span>
                      <label className="flex items-center gap-1 text-xs text-muted">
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
                          onChange={(event) =>
                            updatePoint(index, { x: event.target.valueAsNumber })
                          }
                        />
                      </label>
                      <label className="flex items-center gap-1 text-xs text-muted">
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
                          onChange={(event) =>
                            updatePoint(index, { y: event.target.valueAsNumber })
                          }
                        />
                      </label>
                      {isEndpoint ? (
                        <span className="ml-auto text-xs text-muted">Fixed</span>
                      ) : (
                        <button
                          type="button"
                          className={cx(smallButtonClass, 'ml-auto')}
                          aria-label={`Remove point ${index + 1}`}
                          onClick={() => removePoint(index)}
                        >
                          <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      )}
                    </li>
                  );
                })}
              </ol>
              <p className="mt-2.5 text-xs text-muted">
                2–8 points. First point fixed at (0, 0), last point fixed at (1, 1). X must increase
                from left to right.
              </p>
              {editError ? (
                <p role="alert" className="mt-2 text-sm text-danger">
                  {editError}
                </p>
              ) : null}
            </div>
          ) : null}
        </Panel>
      </div>

      <Panel title="Live trigger mapping" className="mt-4">
        {!snapshot.connected ? (
          <p role="status" className="mb-3 text-sm text-muted">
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
