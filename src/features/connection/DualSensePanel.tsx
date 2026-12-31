import { useEffect, useState } from 'react';
import { BatteryCharging, RotateCcw, Send, Touchpad } from 'lucide-react';
import {
  CHARGING_STATE_LABELS,
  DUAL_SENSE_TRIGGER_PRESETS,
  TRIGGER_PRESET_LABELS,
  TOUCHPAD_HEIGHT,
  TOUCHPAD_WIDTH,
  type DualSensePreview,
  type DualSenseTriggerPreset,
} from '../../device/protocol/dualsense';
import { cx } from '../../lib/utils';
import { useConnectionStore } from '../../stores/connectionStore';

const primaryButtonClass =
  'inline-flex min-h-9 items-center justify-center gap-2 rounded-xl bg-brand-strong px-4 py-2 text-sm font-semibold text-accent-contrast shadow-button transition duration-150 hover:bg-brand-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted disabled:shadow-none disabled:active:scale-100';
const secondaryButtonClass =
  'inline-flex min-h-9 items-center justify-center gap-2 rounded-xl border border-line bg-surface/40 px-4 py-2 text-sm font-medium text-ink transition duration-150 hover:border-line-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';

const DEFAULT_PREVIEW: DualSensePreview = {
  lightbar: { r: 13, g: 148, b: 136 },
  playerLeds: true,
  rumble: { weak: 0, strong: 0 },
  leftTrigger: 'off',
  rightTrigger: 'off',
};

export function DualSensePanel() {
  const telemetry = useConnectionStore((state) => state.dualsenseTelemetry);
  const firmware = useConnectionStore((state) => state.dualsenseFirmware);
  const previewActive = useConnectionStore((state) => state.dualsensePreviewActive);
  const sendPreview = useConnectionStore((state) => state.sendDualSensePreview);
  const resetPreview = useConnectionStore((state) => state.resetDualSensePreview);
  const [optIn, setOptIn] = useState(false);
  const [preview, setPreview] = useState<DualSensePreview>(DEFAULT_PREVIEW);

  useEffect(() => {
    return () => {
      void useConnectionStore.getState().resetDualSensePreview();
    };
  }, []);

  async function handleStop() {
    await resetPreview();
  }

  function updatePreview(patch: Partial<DualSensePreview>) {
    setPreview((current) => ({ ...current, ...patch }));
  }

  const touchText = telemetry
    ? telemetry.touchPoints
        .map((point) =>
          point.contact
            ? `Point ${point.index + 1}: contact ${point.id} at ${point.x}, ${point.y}`
            : `Point ${point.index + 1}: no contact`,
        )
        .join('. ')
    : 'Waiting for input report 0x01. Move or tap the touchpad.';

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-line/80 bg-canvas/50 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <BatteryCharging aria-hidden="true" className="h-4 w-4 text-brand" />
            Battery
          </p>
          {telemetry ? (
            <dl className="mt-2 space-y-1 text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-muted">Percent</dt>
                <dd className="font-mono text-lg font-semibold text-ink tabular-nums">
                  {telemetry.battery.percent}%
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-muted">State</dt>
                <dd className="font-medium text-ink">
                  {CHARGING_STATE_LABELS[telemetry.battery.charging]}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-muted">Power</dt>
                <dd className="font-medium text-ink">{telemetry.battery.powerSource}</dd>
              </div>
            </dl>
          ) : (
            <p className="mt-2 text-sm text-muted">{touchText}</p>
          )}
          {firmware ? (
            <p className="mt-2 font-mono text-[11px] break-all text-muted">
              Firmware (feature 0x20): {firmware}
            </p>
          ) : (
            <p className="mt-2 text-[11px] text-muted">Firmware feature 0x20 not reported.</p>
          )}
        </div>

        <div className="rounded-xl border border-line/80 bg-canvas/50 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-ink">
            <Touchpad aria-hidden="true" className="h-4 w-4 text-brand" />
            Touchpad
          </p>
          <svg
            role="img"
            aria-label={`Touchpad trace. ${touchText}`}
            viewBox={`0 0 ${TOUCHPAD_WIDTH / 10} ${TOUCHPAD_HEIGHT / 10}`}
            className="mt-2 h-24 w-full rounded-lg border border-line bg-canvas"
          >
            <rect
              x="0"
              y="0"
              width={TOUCHPAD_WIDTH / 10}
              height={TOUCHPAD_HEIGHT / 10}
              fill="transparent"
              stroke="currentColor"
              strokeOpacity="0.15"
            />
            {telemetry?.touchPoints.map((point) =>
              point.contact ? (
                <circle
                  key={point.index}
                  cx={point.x / 10}
                  cy={point.y / 10}
                  r="2.4"
                  fill="var(--accent-primary)"
                />
              ) : null,
            )}
          </svg>
          <p className="mt-2 text-xs text-muted">{touchText}</p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-line/80 bg-canvas/50 p-3">
          <p className="text-xs font-semibold text-ink">Hardware trigger status</p>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <div>
              <dt className="text-muted">Left (byte 43)</dt>
              <dd className="mt-0.5 font-mono text-ink tabular-nums">
                {telemetry
                  ? `state ${telemetry.triggerStatus.left.effectState} · stop ${telemetry.triggerStatus.left.stopPosition}`
                  : 'No report'}
              </dd>
            </div>
            <div>
              <dt className="text-muted">Right (byte 42)</dt>
              <dd className="mt-0.5 font-mono text-ink tabular-nums">
                {telemetry
                  ? `state ${telemetry.triggerStatus.right.effectState} · stop ${telemetry.triggerStatus.right.stopPosition}`
                  : 'No report'}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-[11px] text-muted">
            Read from the hardware input report. This is not a preview readback.
          </p>
        </div>

        <div className="rounded-xl border border-line/80 bg-canvas/50 p-3">
          <p className="text-xs font-semibold text-ink">Preview state</p>
          <p className="mt-2 text-xs text-muted">
            {previewActive
              ? `Active · lightbar ${preview.lightbar.r}/${preview.lightbar.g}/${preview.lightbar.b}, rumble ${preview.rumble.weak}%/${preview.rumble.strong}%, triggers ${TRIGGER_PRESET_LABELS[preview.leftTrigger]}/${TRIGGER_PRESET_LABELS[preview.rightTrigger]}`
              : 'Inactive · neutral report is sent on stop, disconnect, tab close, or unmount.'}
          </p>
          <p className="mt-2 text-[11px] text-muted">
            App preview only. It is volatile, never stored, and never counted as an onboard write.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-line/80 bg-canvas/50 p-3">
        <label className="flex items-start gap-2.5 text-sm text-ink">
          <input
            type="checkbox"
            checked={optIn}
            onChange={(event) => {
              const next = event.target.checked;
              setOptIn(next);
              if (!next) {
                void handleStop();
              }
            }}
            className="mt-0.5 h-4 w-4 rounded border-line"
          />
          Opt in to volatile LED, rumble, and trigger preview (no persistent writes)
        </label>

        <fieldset disabled={!optIn} className="mt-3 space-y-3 disabled:opacity-55">
          <div className="grid gap-3 sm:grid-cols-3">
            {(['r', 'g', 'b'] as const).map((channel) => (
              <label key={channel} className="block">
                <span className="mb-1 block text-xs text-muted">
                  Lightbar {channel.toUpperCase()}
                </span>
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={preview.lightbar[channel]}
                  aria-label={`Lightbar ${channel.toUpperCase()}`}
                  onChange={(event) =>
                    updatePreview({
                      lightbar: {
                        ...preview.lightbar,
                        [channel]: Math.max(0, Math.min(255, Number(event.target.value) || 0)),
                      },
                    })
                  }
                  className="h-9 w-full rounded-md border border-line bg-canvas px-2.5 font-mono text-sm text-ink focus:border-brand focus:outline-none"
                />
              </label>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs text-muted">Weak rumble ({preview.rumble.weak}%)</span>
              <input
                type="range"
                min={0}
                max={100}
                value={preview.rumble.weak}
                aria-label="Weak rumble percent"
                onChange={(event) =>
                  updatePreview({
                    rumble: { ...preview.rumble, weak: Number(event.target.value) },
                  })
                }
                className="w-full"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-muted">Strong rumble ({preview.rumble.strong}%)</span>
              <input
                type="range"
                min={0}
                max={100}
                value={preview.rumble.strong}
                aria-label="Strong rumble percent"
                onChange={(event) =>
                  updatePreview({
                    rumble: { ...preview.rumble, strong: Number(event.target.value) },
                  })
                }
                className="w-full"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {(['leftTrigger', 'rightTrigger'] as const).map((side) => (
              <label key={side} className="block">
                <span className="mb-1 block text-xs text-muted">
                  {side === 'leftTrigger' ? 'Left trigger effect' : 'Right trigger effect'}
                </span>
                <select
                  value={preview[side]}
                  aria-label={side === 'leftTrigger' ? 'Left trigger effect' : 'Right trigger effect'}
                  onChange={(event) =>
                    updatePreview({
                      [side]: event.target.value as DualSenseTriggerPreset,
                    } as Partial<DualSensePreview>)
                  }
                  className="h-9 w-full rounded-md border border-line bg-canvas px-2.5 text-sm text-ink focus:border-brand focus:outline-none"
                >
                  {DUAL_SENSE_TRIGGER_PRESETS.map((preset) => (
                    <option key={preset} value={preset}>
                      {TRIGGER_PRESET_LABELS[preset]}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>

          <label className="flex items-center gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={preview.playerLeds}
              onChange={(event) => updatePreview({ playerLeds: event.target.checked })}
              className="h-4 w-4 rounded border-line"
            />
            Player LEDs on
          </label>
        </fieldset>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className={primaryButtonClass}
            disabled={!optIn || previewActive}
            onClick={() => void sendPreview(preview)}
          >
            <Send aria-hidden="true" className="h-4 w-4" />
            Send preview
          </button>
          <button
            type="button"
            className={cx(secondaryButtonClass)}
            disabled={!previewActive}
            onClick={() => void handleStop()}
          >
            <RotateCcw aria-hidden="true" className="h-4 w-4" />
            Stop preview (neutral reset)
          </button>
        </div>
      </div>
    </div>
  );
}
