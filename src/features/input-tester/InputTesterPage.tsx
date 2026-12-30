import { ControllerDiagram } from '../../components/ui/ControllerDiagram';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import type { StickPosition } from '../../domain/input';
import { useInputStore } from '../../stores/inputStore';

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function formatAxis(value: number): string {
  return value.toFixed(2);
}

function TriggerBar({ label, value }: { label: string; value: number }) {
  const width = `${Math.round(value * 100)}%`;
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-ink">{label}</span>
        <span className="font-mono tabular-nums text-ink">{percent(value)}</span>
      </div>
      <div
        role="progressbar"
        aria-label={`${label} trigger`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
        className="mt-1.5 h-3 w-full overflow-hidden rounded-full bg-elevated/80 ring-1 ring-line/50 ring-inset"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-brand-strong to-brand-bright transition-[width] duration-150 ease-out"
          style={{ width }}
        />
      </div>
    </div>
  );
}

function StickValues({ name, position }: { name: string; position: StickPosition }) {
  return (
    <div className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2.5 shadow-inset">
      <p className="text-[11px] font-medium tracking-wider text-muted uppercase">{name}</p>
      <dl className="mt-1.5 flex gap-4 font-mono text-base text-ink tabular-nums">
        <div className="flex gap-1.5">
          <dt className="text-muted">X</dt>
          <dd>{formatAxis(position.x)}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-muted">Y</dt>
          <dd>{formatAxis(position.y)}</dd>
        </div>
      </dl>
    </div>
  );
}

export function InputTesterPage() {
  const snapshot = useInputStore((state) => state.snapshot);

  return (
    <div>
      <PageHeader
        eyebrow="Live input / Gamepad API"
        title="Input tester"
        description="See live buttons, D-pad, stick positions, and trigger bars from the Gamepad API. Open2C does not change controller input."
      />

      {!snapshot.connected ? (
        <Panel title="No gamepad detected">
          <p role="status" className="text-ink">
            Connect the controller and press any button. This page keeps checking for a gamepad
            through the Gamepad API. No WebHID permission is needed here.
          </p>
        </Panel>
      ) : (
        <>
          <Panel title="Controller">
            <ControllerDiagram
              buttons={snapshot.buttons}
              mode="tester"
              sticks={{ left: snapshot.leftStick, right: snapshot.rightStick }}
              className="mx-auto max-w-2xl"
            />
            <p className="mt-2 text-center text-xs text-muted">
              Press any button or move a stick. The diagram updates live.
            </p>
            <p
              className="mt-1 truncate text-center font-mono text-xs text-muted"
              title={snapshot.id}
            >
              {snapshot.id}
            </p>
          </Panel>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Panel title="Triggers">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
                <TriggerBar label="L2" value={snapshot.leftTrigger} />
                <TriggerBar label="R2" value={snapshot.rightTrigger} />
              </div>
            </Panel>
            <Panel title="Stick values">
              <div className="grid grid-cols-2 gap-3">
                <StickValues name="Left stick" position={snapshot.leftStick} />
                <StickValues name="Right stick" position={snapshot.rightStick} />
              </div>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
