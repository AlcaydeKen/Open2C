import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import {
  BUTTON_LABELS,
  type ButtonId,
  type InputSnapshot,
  type StickPosition,
} from '../../domain/input';
import { cx } from '../../lib/utils';
import { useInputStore } from '../../stores/inputStore';

const FACE_BUTTONS: ButtonId[] = ['a', 'b', 'x', 'y', 'lb', 'rb', 'view', 'start', 'l3', 'r3', 'guide'];

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function formatAxis(value: number): string {
  return value.toFixed(2);
}

function ButtonChip({ id, pressed }: { id: ButtonId; pressed: boolean }) {
  const label = BUTTON_LABELS[id];
  return (
    <span
      role="img"
      aria-label={`${label}: ${pressed ? 'pressed' : 'released'}`}
      data-active={pressed ? 'true' : 'false'}
      className={cx(
        'flex min-h-11 items-center justify-center rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
        pressed
          ? 'border-teal-400 bg-teal-500/20 text-teal-200'
          : 'border-slate-800 bg-slate-950/40 text-slate-400',
      )}
    >
      {label}
    </span>
  );
}

function StickPad({ name, position }: { name: string; position: StickPosition }) {
  const left = `${((position.x + 1) / 2) * 100}%`;
  const top = `${((position.y + 1) / 2) * 100}%`;
  return (
    <div>
      <div
        role="img"
        aria-label={`${name} stick: X ${formatAxis(position.x)}, Y ${formatAxis(position.y)}`}
        className="relative mx-auto aspect-square w-full max-w-44 rounded-xl border border-slate-800 bg-slate-950/60"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-px w-full top-1/2 left-0 bg-slate-800"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-full w-px left-1/2 top-0 bg-slate-800"
        />
        <span
          aria-hidden="true"
          className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-400 ring-4 ring-teal-400/25"
          style={{ left, top }}
        />
      </div>
      <dl className="mt-3 flex justify-center gap-4 font-mono text-xs text-slate-300">
        <div className="flex gap-1">
          <dt className="text-slate-500">X</dt>
          <dd>{formatAxis(position.x)}</dd>
        </div>
        <div className="flex gap-1">
          <dt className="text-slate-500">Y</dt>
          <dd>{formatAxis(position.y)}</dd>
        </div>
      </dl>
    </div>
  );
}

function TriggerBar({ label, value }: { label: string; value: number }) {
  const width = `${Math.round(value * 100)}%`;
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-200">{label}</span>
        <span className="font-mono text-slate-400">{percent(value)}</span>
      </div>
      <div
        role="progressbar"
        aria-label={`${label} trigger`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
        className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-slate-800"
      >
        <div className="h-full rounded-full bg-teal-400 transition-colors" style={{ width }} />
      </div>
    </div>
  );
}

function Dpad({ buttons }: { buttons: InputSnapshot['buttons'] }) {
  const cell = (id: ButtonId, extraClass: string) => (
    <div className={extraClass}>
      <ButtonChip id={id} pressed={buttons[id]} />
    </div>
  );
  return (
    <div className="mx-auto grid w-fit grid-cols-3 grid-rows-3 gap-1.5">
      {cell('up', 'col-start-2 row-start-1')}
      {cell('left', 'col-start-1 row-start-2')}
      <div aria-hidden="true" className="col-start-2 row-start-2 rounded-lg bg-slate-950/40" />
      {cell('right', 'col-start-3 row-start-2')}
      {cell('down', 'col-start-2 row-start-3')}
    </div>
  );
}

export function InputTesterPage() {
  const snapshot = useInputStore((state) => state.snapshot);

  return (
    <div>
      <PageHeader
        title="Input tester"
        description="See live buttons, D-pad, stick positions, and trigger bars from the Gamepad API. Open2C does not change controller input."
      />

      {!snapshot.connected ? (
        <Panel title="No gamepad detected">
          <p role="status" className="text-slate-300">
            Connect the controller and press any button. This page keeps checking for a gamepad
            through the Gamepad API. No WebHID permission is needed here.
          </p>
        </Panel>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Panel title="Buttons">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {FACE_BUTTONS.map((id) => (
                  <ButtonChip key={id} id={id} pressed={snapshot.buttons[id]} />
                ))}
              </div>
              <p className="mt-3 truncate font-mono text-xs text-slate-500" title={snapshot.id}>
                {snapshot.id}
              </p>
            </Panel>

            <Panel title="D-pad">
              <Dpad buttons={snapshot.buttons} />
            </Panel>

            <Panel title="Left stick">
              <StickPad name="Left" position={snapshot.leftStick} />
            </Panel>

            <Panel title="Right stick">
              <StickPad name="Right" position={snapshot.rightStick} />
            </Panel>
          </div>

          <Panel title="Triggers" className="mt-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TriggerBar label="L2" value={snapshot.leftTrigger} />
              <TriggerBar label="R2" value={snapshot.rightTrigger} />
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
