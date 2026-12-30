import { Activity, Gamepad2, Gauge } from 'lucide-react';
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
        <span className="inline-flex items-center gap-1.5 font-medium text-ink">
          <Gauge aria-hidden="true" className="h-3.5 w-3.5 text-brand" />
          {label}
        </span>
        <span className="font-mono tabular-nums text-ink">{percent(value)}</span>
      </div>
      <div
        role="progressbar"
        aria-label={`${label} trigger`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
        className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-elevated/80 ring-1 ring-line/50 ring-inset"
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
    <div className="px-4 py-2.5">
      <p className="text-[11px] font-medium tracking-wider text-muted uppercase">{name}</p>
      <dl className="mt-1 flex gap-4 font-mono text-base text-ink tabular-nums">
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
          <p role="status" className="flex items-start gap-2 text-ink">
            <Gamepad2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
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
              triggers={{ left: snapshot.leftTrigger, right: snapshot.rightTrigger }}
              connected
              className="mx-auto max-w-2xl"
            />
            <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-xs text-muted">
              <Activity aria-hidden="true" className="h-3.5 w-3.5 text-brand" />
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
            <Panel title="Triggers" flush>
              <div className="divide-y divide-line">
                <div className="px-4 py-3">
                  <TriggerBar label="L2" value={snapshot.leftTrigger} />
                </div>
                <div className="px-4 py-3">
                  <TriggerBar label="R2" value={snapshot.rightTrigger} />
                </div>
              </div>
            </Panel>
            <Panel title="Stick values" flush>
              <div className="grid grid-cols-2 divide-x divide-line">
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
