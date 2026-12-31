import { Check, ChevronDown, Cpu, Gamepad2 } from 'lucide-react';
import type { ButtonState, StickPosition } from '../../domain/input';
import { cx } from '../../lib/utils';
import { ControllerDiagram } from './ControllerDiagram';

interface HardwareStageProps {
  buttons: ButtonState;
  sticks?: { left: StickPosition; right: StickPosition };
  triggers?: { left: number; right: number };
  connected?: boolean;
  className?: string;
  deviceName?: string;
  driverId?: string;
  driverLabel?: string;
  capabilityTier?: string;
  capabilityLabel?: string;
  inputHint?: string;
  deviceCode?: string;
  interfaceLabel?: string;
}

/**
 * Pinned hardware stage: device switcher badge, layered Ultimate 2C illustration, and finish switcher.
 * Future controller models plug in as additional device options.
 */
export function HardwareStage({
  buttons,
  sticks,
  triggers,
  connected = false,
  className,
  deviceName = '8BitDo Ultimate 2C',
  driverId,
  driverLabel,
  capabilityTier,
  capabilityLabel,
  inputHint,
  deviceCode = 'VID:PID 2DC8:310A',
  interfaceLabel = 'USB · 0xFF7A',
}: HardwareStageProps) {
  return (
    <div className={cx('min-w-0', className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.2em] text-muted uppercase">
          <Cpu aria-hidden="true" className="h-3.5 w-3.5 text-brand" />
          Hardware stage
        </p>
        <span
          className={cx(
            'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase',
            connected ? 'border-ok/30 bg-ok/10 text-ok' : 'border-line bg-canvas/60 text-muted',
          )}
        >
          <span
            aria-hidden="true"
            className={cx('h-1.5 w-1.5 rounded-full', connected ? 'bg-ok' : 'bg-muted/60')}
          />
          {connected ? 'Live' : 'Standby'}
        </span>
      </div>

      <details className="group relative mt-2">
        <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-xl border border-line bg-canvas/70 px-3 text-[13px] font-semibold text-ink transition-colors duration-150 hover:border-line-strong [&::-webkit-details-marker]:hidden">
          <Gamepad2 aria-hidden="true" className="h-4 w-4 shrink-0 text-brand" />
          <span className="truncate">{deviceName}</span>
          <span className="ml-auto shrink-0 rounded-full border border-brand/25 bg-brand/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wide text-brand uppercase">
            v1
          </span>
          <ChevronDown
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-muted transition-transform duration-150 group-open:rotate-180"
          />
        </summary>
        <div className="absolute inset-x-0 z-30 mt-1 rounded-xl border border-line bg-surface p-1 shadow-panel">
          <p className="px-2.5 py-1 font-mono text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
            Device slot
          </p>
          <button
            type="button"
            aria-current="true"
            className="flex w-full items-center justify-between gap-2 rounded-lg bg-brand/10 px-2.5 py-1.5 text-left text-xs font-semibold text-brand"
          >
            <span>
              Ultimate 2C{' '}
              <span className="font-mono font-normal text-muted tabular-nums">2DC8:310A</span>
            </span>
            <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          </button>
          <button
            type="button"
            disabled
            className="flex w-full cursor-not-allowed items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-muted opacity-60"
          >
            <span>Ultimate 2 Wireless</span>
            <span className="font-mono text-[10px] tracking-wide uppercase">Planned</span>
          </button>
          <button
            type="button"
            disabled
            className="flex w-full cursor-not-allowed items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-muted opacity-60"
          >
            <span>Future controllers</span>
            <span className="font-mono text-[10px] tracking-wide uppercase">Planned</span>
          </button>
        </div>
      </details>

      {capabilityLabel ? (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
          {driverLabel && driverLabel !== deviceName ? (
            <span
              data-driver-id={driverId}
              className="rounded-full border border-line bg-canvas/70 px-2 py-0.5 font-semibold text-ink"
            >
              {driverLabel}
            </span>
          ) : null}
          <span
            data-capability-tier={capabilityTier}
            className="rounded-full border border-brand/25 bg-brand/10 px-2 py-0.5 font-semibold text-brand"
          >
            {capabilityLabel}
          </span>
          {inputHint ? (
            <span className="rounded-full border border-warn/30 bg-warn/10 px-2 py-0.5 text-warn">
              {inputHint}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="mt-2.5">
        <ControllerDiagram
          buttons={buttons}
          mode="physical"
          sticks={sticks}
          triggers={triggers}
          connected={connected}
          stage
        />
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted tabular-nums">
        <span>{deviceCode}</span>
        <span>{interfaceLabel}</span>
      </div>
    </div>
  );
}
