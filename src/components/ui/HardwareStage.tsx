import { useState } from 'react';
import { Check, ChevronDown, Cpu, Gamepad2 } from 'lucide-react';
import type { ButtonState, StickPosition } from '../../domain/input';
import { cx } from '../../lib/utils';
import { getCatalogEntries } from '../../device/drivers/catalog';
import { useManifestsStore } from '../../stores/manifestsStore';
import { useStageStore } from '../../stores/stageStore';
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
 * Pinned hardware stage: catalog-driven device switcher, layered controller
 * illustration, and finish switcher. A catalog selection only previews; it
 * never fakes a connection.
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
  const [menuOpen, setMenuOpen] = useState(false);
  const previewDriverId = useStageStore((state) => state.previewDriverId);
  const setPreviewDriverId = useStageStore((state) => state.setPreviewDriverId);
  const customManifests = useManifestsStore((state) => state.custom);
  const catalog = getCatalogEntries(customManifests);
  const previewEntry = previewDriverId
    ? (catalog.find((entry) => entry.driverId === previewDriverId) ?? null)
    : null;
  const activeDriverId = connected ? driverId : previewDriverId;
  const displayName = connected ? deviceName : (previewEntry?.name ?? deviceName);
  const displayCode = connected
    ? deviceCode
    : (previewEntry?.vidPids.join(' · ') ?? deviceCode);
  const displayInterface = connected
    ? interfaceLabel
    : previewEntry
      ? previewEntry.connectionModes.join(' · ')
      : interfaceLabel;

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

      <details
        className="group relative mt-2"
        open={menuOpen}
        onToggle={(event) => setMenuOpen(event.currentTarget.open)}
      >
        <summary className="flex h-10 cursor-pointer list-none items-center gap-2 rounded-xl border border-line bg-canvas/70 px-3 text-[13px] font-semibold text-ink transition-colors duration-150 hover:border-line-strong [&::-webkit-details-marker]:hidden">
          <Gamepad2 aria-hidden="true" className="h-4 w-4 shrink-0 text-brand" />
          <span className="truncate">{displayName}</span>
          {!connected && previewEntry ? (
            <span className="ml-auto shrink-0 rounded-full border border-line bg-canvas/70 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wide text-muted uppercase">
              Preview
            </span>
          ) : null}
          <span
            className={cx(
              'ml-auto shrink-0 rounded-full border border-brand/25 bg-brand/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold tracking-wide text-brand uppercase',
              !connected && previewEntry ? 'ml-0' : '',
            )}
          >
            v2
          </span>
          <ChevronDown
            aria-hidden="true"
            className="h-4 w-4 shrink-0 text-muted transition-transform duration-150 group-open:rotate-180"
          />
        </summary>
        {menuOpen ? (
        <div className="absolute inset-x-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-panel">
          <p className="px-2.5 py-1 font-mono text-[10px] font-semibold tracking-[0.14em] text-muted uppercase">
            Device slots · catalog
          </p>
          {catalog.map((entry) => {
            const isActive = entry.driverId === activeDriverId;
            return (
              <button
                key={entry.driverId}
                type="button"
                aria-current={isActive ? 'true' : undefined}
                data-catalog-driver={entry.driverId}
                onClick={() => {
                  setPreviewDriverId(entry.driverId);
                  setMenuOpen(false);
                }}
                className={cx(
                  'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors duration-150',
                  isActive
                    ? 'bg-brand/10 font-semibold text-brand'
                    : 'font-medium text-muted hover:bg-elevated/60 hover:text-ink',
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate">{entry.name}</span>
                  <span className="block truncate font-mono text-[10px] font-normal text-muted tabular-nums">
                    {entry.vidPids.join(' · ')}
                  </span>
                </span>
                {isActive ? (
                  <Check aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                ) : null}
              </button>
            );
          })}
          <a
            href="#/controllers"
            className="mt-1 block rounded-lg border-t border-line px-2.5 py-1.5 text-[11px] font-semibold text-brand hover:bg-elevated/60"
          >
            Open Controllers explorer
          </a>
        </div>
        ) : null}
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
        <span>{displayCode}</span>
        <span>{displayInterface}</span>
      </div>
    </div>
  );
}
