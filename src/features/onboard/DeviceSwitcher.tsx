import { LoaderCircle, PlugZap, RadioReceiver } from 'lucide-react';
import { Panel } from '../../components/ui/Panel';
import { cx } from '../../lib/utils';
import { useConnectionStore } from '../../stores/connectionStore';

const secondaryButtonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-line bg-surface/40 px-4 py-2 text-sm font-medium text-ink transition duration-150 ease-out hover:border-line-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';

export function DeviceSwitcher() {
  const devices = useConnectionStore((state) => state.connectedDevices);
  const activeKey = useConnectionStore((state) => state.activeDeviceKey);
  const status = useConnectionStore((state) => state.status);
  const selectDevice = useConnectionStore((state) => state.selectDevice);
  const requestAndConnect = useConnectionStore((state) => state.requestAndConnect);
  const busy = status === 'requesting' || status === 'connecting';

  return (
    <Panel title="Connected devices">
      {devices.length === 0 ? (
        <p className="text-sm text-muted">
          No controllers are tracked in this session. Connect a controller to start the readiness
          pipeline.
        </p>
      ) : (
        <ul className="grid gap-2" aria-label="Connected controllers">
          {devices.map((device) => {
            const active = device.key === activeKey;
            return (
              <li key={device.key}>
                <button
                  type="button"
                  aria-pressed={active}
                  data-device-key={device.key}
                  data-driver-id={device.driverId}
                  onClick={() => void selectDevice(device.key)}
                  disabled={busy}
                  className={cx(
                    'flex w-full items-start justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed',
                    active
                      ? 'border-brand/40 bg-brand/10 text-ink'
                      : 'border-line bg-canvas/50 text-ink hover:border-line-strong',
                  )}
                >
                  <span className="min-w-0">
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      <RadioReceiver
                        aria-hidden="true"
                        className={cx('h-3.5 w-3.5 shrink-0', active ? 'text-brand' : 'text-muted')}
                      />
                      <span className="truncate">{device.driverLabel ?? device.productName}</span>
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[11px] text-muted tabular-nums">
                      {device.vendorId.toString(16).toUpperCase().padStart(4, '0')}:
                      {device.productId.toString(16).toUpperCase().padStart(4, '0')} ·{' '}
                      {device.driverId ?? 'universal-gamepad'}
                    </span>
                  </span>
                  <span className="shrink-0 text-[11px] font-semibold text-muted">
                    {active ? 'Selected' : 'Switch'}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        className={cx(secondaryButtonClass, 'mt-3 w-full')}
        disabled={busy}
        onClick={() => void requestAndConnect()}
      >
        {busy ? (
          <LoaderCircle aria-hidden="true" className="h-4 w-4 animate-spin" />
        ) : (
          <PlugZap aria-hidden="true" className="h-4 w-4" />
        )}
        {busy ? 'Connecting...' : 'Connect another controller'}
      </button>
      <p className="mt-2 text-xs text-muted">
        Switching devices starts a new read-only session. Only the selected device can send
        allowlisted commands.
      </p>
    </Panel>
  );
}
