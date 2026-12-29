import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import { PROBE_TIMEOUT_MS } from '../../device/hid/probes';
import { cx } from '../../lib/utils';
import { useConnectionStore, type ConnectionStatus } from '../../stores/connectionStore';

const primaryButtonClass =
  'rounded-lg bg-teal-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-teal-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400';
const secondaryButtonClass =
  'rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-slate-50 disabled:cursor-not-allowed disabled:text-slate-500';

function formatHex(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
}

function statusLabel(status: ConnectionStatus, hasDevice: boolean): string {
  switch (status) {
    case 'unsupported':
      return 'WebHID is not available in this browser.';
    case 'idle':
      return 'No controller selected.';
    case 'requesting':
      return 'Waiting for device selection...';
    case 'connecting':
      return 'Connecting...';
    case 'connected':
      return 'Connected';
    case 'disconnected':
      return hasDevice ? 'Disconnected. Waiting to connect.' : 'Disconnected';
    case 'error':
      return 'Connection error';
  }
}

function statusBadgeClass(status: ConnectionStatus): string {
  if (status === 'connected') {
    return 'bg-emerald-500/15 text-emerald-300';
  }
  if (status === 'error' || status === 'unsupported') {
    return 'bg-rose-500/15 text-rose-300';
  }
  if (status === 'requesting' || status === 'connecting') {
    return 'bg-amber-500/15 text-amber-300';
  }
  return 'bg-slate-500/15 text-slate-300';
}

function ProbeRow({ label, requestHex, replyHex, detail }: {
  label: string;
  requestHex: string;
  replyHex: string | null;
  detail: string;
}) {
  return (
    <li className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-slate-100">{label}</p>
        <span
          className={cx(
            'rounded-full px-2.5 py-1 text-xs font-medium',
            replyHex ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300',
          )}
        >
          {replyHex ? 'Reply received' : `No reply within ${PROBE_TIMEOUT_MS} ms`}
        </span>
      </div>
      <dl className="mt-2 space-y-1 font-mono text-xs text-slate-300">
        <div className="flex flex-wrap gap-2">
          <dt className="text-slate-500">Request</dt>
          <dd>{requestHex}</dd>
        </div>
        <div className="flex flex-wrap gap-2">
          <dt className="text-slate-500">Reply</dt>
          <dd>{replyHex ?? 'None'}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-slate-400">{detail}</p>
    </li>
  );
}

export function ConnectionPage() {
  const status = useConnectionStore((state) => state.status);
  const device = useConnectionStore((state) => state.device);
  const probes = useConnectionStore((state) => state.probes);
  const error = useConnectionStore((state) => state.error);
  const requestAndConnect = useConnectionStore((state) => state.requestAndConnect);
  const connectKnown = useConnectionStore((state) => state.connectKnown);
  const disconnect = useConnectionStore((state) => state.disconnect);

  const busy = status === 'requesting' || status === 'connecting';
  const connected = status === 'connected';
  const hasKnownDevice = Boolean(device) && (status === 'disconnected' || status === 'error');

  return (
    <div>
      <PageHeader
        title="Connection"
        description="Inspect the controller over WebHID: device identity, usage pages, and read-only probe replies."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Device connection">
          <div className="flex flex-wrap items-center gap-3">
            <span
              className={cx(
                'rounded-full px-2.5 py-1 text-xs font-medium',
                statusBadgeClass(status),
              )}
            >
              {statusLabel(status, Boolean(device))}
            </span>
            {status === 'connected' ? (
              <span className="text-xs text-slate-500">Session open. Read-only.</span>
            ) : null}
          </div>

          {error ? (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200"
            >
              {error}
            </p>
          ) : null}

          {status === 'unsupported' ? (
            <p className="mt-3 text-sm text-slate-400">
              Open2C uses WebHID to inspect the controller. Use desktop Chrome or Edge on HTTPS or
              localhost. The Input tester still works through the Gamepad API.
            </p>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2">
              {connected ? (
                <button
                  type="button"
                  className={secondaryButtonClass}
                  onClick={() => void disconnect()}
                >
                  Disconnect
                </button>
              ) : hasKnownDevice ? (
                <>
                  <button
                    type="button"
                    className={primaryButtonClass}
                    disabled={busy}
                    onClick={() => void connectKnown()}
                  >
                    {status === 'error' ? 'Reconnect' : 'Connect'}
                  </button>
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    disabled={busy}
                    onClick={() => void requestAndConnect()}
                  >
                    Choose another device
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  className={primaryButtonClass}
                  disabled={busy}
                  onClick={() => void requestAndConnect()}
                >
                  Connect
                </button>
              )}
            </div>
          )}

          <p className="mt-4 text-xs text-slate-500">
            Connect requests access to 8BitDo devices on usage page 0xFF7A. Known devices reconnect
            without a new permission prompt.
          </p>
        </Panel>

        <Panel title="Device info">
          {device ? (
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Product</dt>
                <dd className="mt-1 font-medium text-slate-100">{device.productName}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Vendor ID</dt>
                <dd className="mt-1 font-mono text-slate-100">{formatHex(device.vendorId)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Product ID</dt>
                <dd className="mt-1 font-mono text-slate-100">{formatHex(device.productId)}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-wide text-slate-500">Usage pages</dt>
                <dd className="mt-1 font-mono text-slate-100">
                  {device.usagePages.length > 0
                    ? device.usagePages.map((page) => formatHex(page)).join(', ')
                    : 'None reported'}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-slate-400">
              No device info yet. Click Connect to choose your controller.
            </p>
          )}
        </Panel>
      </div>

      <Panel title="Read-only probes" className="mt-4">
        {probes ? (
          <ul className="space-y-3">
            <ProbeRow
              label="Identify"
              requestHex={probes.identify.requestHex}
              replyHex={probes.identify.replyHex}
              detail={
                probes.identify.firmwareLabel
                  ? `Firmware ${probes.identify.firmwareLabel} (byte 0x${(probes.identify.firmwareByte ?? 0).toString(16).padStart(2, '0')}).`
                  : 'The reply was missing or too short to read the firmware byte.'
              }
            />
            <ProbeRow
              label="c1 probe"
              requestHex={probes.c1.requestHex}
              replyHex={probes.c1.replyHex}
              detail={
                probes.c1.replyHex
                  ? probes.c1.matched
                    ? 'Reply matches the known echo pattern. It contains no stick or trigger setting.'
                    : 'Reply does not match the known echo pattern for stock firmware.'
                  : 'The controller did not answer the c1 probe.'
              }
            />
          </ul>
        ) : (
          <p className="text-slate-400">
            Connect to run the two approved read-only probes. Open2C sends only the identify and c1
            commands and never writes controller settings.
          </p>
        )}
        {probes?.identify.firmwareLabel ? (
          <p className="mt-4 text-sm text-slate-300">
            Firmware:{' '}
            <span className="font-semibold text-teal-300">{probes.identify.firmwareLabel}</span>
          </p>
        ) : null}
      </Panel>
    </div>
  );
}
