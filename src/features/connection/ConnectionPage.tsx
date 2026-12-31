import {
  Check,
  CheckCircle2,
  Circle,
  CircleAlert,
  Clock,
  LoaderCircle,
  PlugZap,
  RefreshCw,
  ShieldCheck,
  Unplug,
} from 'lucide-react';
import { ControllerDiagram } from '../../components/ui/ControllerDiagram';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import { detectControllerCapabilities } from '../../device/drivers/registry';
import { getLatestGamepadIdentity } from '../../device/gamepad/poller';
import { PROBE_TIMEOUT_MS } from '../../device/hid/probes';
import { createEmptyButtons } from '../../domain/input';
import { cx } from '../../lib/utils';
import { useConnectionStore, type ConnectionStatus } from '../../stores/connectionStore';
import { useInputStore } from '../../stores/inputStore';
import { DualSensePanel } from './DualSensePanel';
import { Ultimate2StatusCard } from './Ultimate2StatusCard';

const primaryButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl bg-brand-strong px-6 py-3 text-base font-semibold text-accent-contrast shadow-cta transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted disabled:shadow-none disabled:active:scale-100';
const secondaryButtonClass =
  'inline-flex items-center justify-center gap-2 rounded-xl border border-line bg-surface/40 px-5 py-3 text-base font-medium text-ink transition duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';

function StatusIcon({ status }: { status: ConnectionStatus }) {
  if (status === 'connected') {
    return <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />;
  }
  if (status === 'error' || status === 'unsupported') {
    return <CircleAlert aria-hidden="true" className="h-3.5 w-3.5" />;
  }
  if (status === 'requesting' || status === 'connecting') {
    return <LoaderCircle aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />;
  }
  return <Circle aria-hidden="true" className="h-3.5 w-3.5" />;
}

const DEFAULT_HARDWARE_SPECS = ['WebHID', 'Multiple drivers', 'Guarded opt-in writes'] as const;

const EMPTY_BUTTONS = createEmptyButtons();

function formatHex(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(4, '0')}`;
}

function gamepadDisplayName(id: string): string {
  const trimmed = id.trim();
  if (!trimmed) {
    return 'Universal Gamepad';
  }
  const head = trimmed.split(' (')[0]?.trim();
  return head || trimmed;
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

function statusSummary(status: ConnectionStatus, hasDevice: boolean): string {
  switch (status) {
    case 'unsupported':
      return 'This browser does not expose WebHID. Try desktop Chrome or Edge on HTTPS or localhost.';
    case 'connected':
      return 'The controller session is open. Open2C reads input and probe replies only.';
    case 'disconnected':
    case 'error':
      return hasDevice
        ? 'A known controller is remembered. Reconnect without a new browser permission prompt.'
        : 'Connect to choose a controller and start a read-only session.';
    case 'requesting':
    case 'connecting':
      return 'Keep the controller connected while the browser opens the session.';
    case 'idle':
      return 'No controller selected yet. Connect to run the two approved read-only probes.';
  }
}

function statusBadgeClass(status: ConnectionStatus): string {
  if (status === 'connected') {
    return 'border border-ok/30 bg-ok/15 text-ok';
  }
  if (status === 'error' || status === 'unsupported') {
    return 'border border-danger/30 bg-danger/15 text-danger';
  }
  if (status === 'requesting' || status === 'connecting') {
    return 'border border-warn/30 bg-warn/15 text-warn';
  }
  return 'border border-line-strong/60 bg-muted/15 text-ink';
}

function ProbeTrigger({
  label,
  hint,
  replyHex,
  started,
}: {
  label: string;
  hint: string;
  replyHex: string | null;
  started: boolean;
}) {
  const ok = Boolean(replyHex);
  return (
    <div className="flex items-center justify-between gap-2 rounded-xl border border-line/80 bg-canvas/60 px-3 py-2">
      <div className="min-w-0">
        <p className="text-xs font-semibold text-ink">{label}</p>
        <p className="truncate text-[10px] text-muted">{hint}</p>
      </div>
      <span
        className={cx(
          'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase',
          !started ? 'bg-elevated/80 text-muted' : ok ? 'bg-ok/15 text-ok' : 'bg-warn/15 text-warn',
        )}
      >
        {!started ? (
          <Circle aria-hidden="true" className="h-3 w-3" />
        ) : ok ? (
          <Check aria-hidden="true" className="h-3 w-3" />
        ) : (
          <Clock aria-hidden="true" className="h-3 w-3" />
        )}
        {!started ? 'Standby' : ok ? 'OK' : 'Timeout'}
      </span>
    </div>
  );
}

function ProbeRow({
  label,
  requestHex,
  replyHex,
  detail,
}: {
  label: string;
  requestHex: string;
  replyHex: string | null;
  detail: string;
}) {
  return (
    <li className="px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium text-ink">{label}</p>
        <span
          className={cx(
            'rounded-full px-2.5 py-1 text-xs font-medium',
            replyHex ? 'bg-ok/15 text-ok' : 'bg-warn/15 text-warn',
          )}
        >
          {replyHex ? 'Reply received' : `No reply within ${PROBE_TIMEOUT_MS} ms`}
        </span>
      </div>
      <dl className="mt-2 space-y-1 font-mono text-xs text-ink tabular-nums">
        <div className="flex flex-wrap gap-2">
          <dt className="text-muted">Request</dt>
          <dd>{requestHex}</dd>
        </div>
        <div className="flex flex-wrap gap-2">
          <dt className="text-muted">Reply</dt>
          <dd>{replyHex ?? 'None'}</dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-muted">{detail}</p>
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
  const gamepadConnected = useInputStore((state) => state.snapshot.connected);
  const gamepadId = useInputStore((state) => state.snapshot.id);

  const busy = status === 'requesting' || status === 'connecting';
  const connected = status === 'connected';
  const hasKnownDevice = Boolean(device) && (status === 'disconnected' || status === 'error');

  const gamepadIdentity = gamepadConnected ? getLatestGamepadIdentity() : null;
  const gamepadCapabilities =
    gamepadConnected && !device
      ? detectControllerCapabilities({
          gamepad: gamepadIdentity ?? { id: gamepadId, connected: true },
        })
      : null;
  const driverLabel = device?.driverLabel ?? gamepadCapabilities?.label ?? null;
  const capabilityLabel = device?.capabilityLabel ?? gamepadCapabilities?.tierLabel ?? null;
  const driverId = device?.driverId ?? gamepadCapabilities?.driverId;
  const capabilityTier = device?.capabilityTier ?? gamepadCapabilities?.tier;
  const inputHint = device?.inputHint ?? gamepadCapabilities?.inputHint;
  const resolvedName = device
    ? device.driverId === '8bitdo-u2c'
      ? '8BitDo Ultimate 2C'
      : device.productName
    : gamepadConnected
      ? gamepadDisplayName(gamepadId)
      : null;
  const hardwareSpecs = device
    ? [
        `VID:PID ${formatHex(device.vendorId)}:${formatHex(device.productId)}`,
        device.usagePages.length > 0
          ? `Interface ${device.usagePages.map((page) => formatHex(page)).join(', ')}`
          : 'WebHID device',
        device.driverId ?? 'Driver',
      ]
    : gamepadCapabilities
      ? ['Gamepad API', gamepadCapabilities.label, gamepadCapabilities.tierLabel]
      : DEFAULT_HARDWARE_SPECS;

  return (
    <div>
      <PageHeader
        eyebrow="Device / WebHID"
        title="Connection"
        description="Inspect any supported controller over WebHID: device identity, usage pages, read-only probe replies, and guarded onboard status."
      />

      <section className="overflow-hidden rounded-3xl border border-line/80 bg-gradient-to-br from-surface/90 via-surface/60 to-canvas/80 shadow-hero">
        <div className="grid gap-8 p-6 sm:p-8 lg:grid-cols-[1fr_1.05fr] lg:items-center lg:gap-10 lg:p-10">
          <div className="min-w-0">
            <h2 className="text-3xl leading-[1.08] font-bold tracking-tight text-ink sm:text-4xl">
              <span className="mb-2 block font-mono text-xs font-semibold tracking-[0.2em] text-brand uppercase">
                Universal driver · WebHID
              </span>
              Controller diagnostics <span className="text-muted">&amp;</span> guarded studio
            </h2>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <span
                className={cx(
                  'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
                  statusBadgeClass(status),
                )}
              >
                <StatusIcon status={status} />
                {statusLabel(status, Boolean(device))}
              </span>
              {status === 'connected' ? (
                <span className="text-xs text-muted">Session open. Read-only.</span>
              ) : null}
            </div>

            <p className="mt-3 max-w-md text-base leading-relaxed text-ink">
              {statusSummary(status, Boolean(device))}
            </p>

            {capabilityLabel && resolvedName ? (
              <div className="mt-4 flex flex-wrap items-center gap-2 text-xs">
                {resolvedName !== '8BitDo Ultimate 2C' ? (
                  <span className="font-semibold text-ink">{resolvedName}</span>
                ) : null}
                <span
                  data-connection-driver={driverId}
                  className="rounded-full border border-line bg-canvas/70 px-2.5 py-1 font-semibold text-ink"
                >
                  {driverLabel === '8BitDo Ultimate 2C' ? driverId : driverLabel}
                </span>
                <span
                  data-connection-tier={capabilityTier}
                  className="rounded-full border border-brand/25 bg-brand/10 px-2.5 py-1 font-semibold text-brand"
                >
                  {capabilityLabel}
                </span>
                {inputHint ? (
                  <span className="rounded-full border border-warn/30 bg-warn/10 px-2.5 py-1 text-warn">
                    {inputHint}
                  </span>
                ) : null}
              </div>
            ) : null}

            <p className="mt-3 text-xs text-muted">
              Read-only in v1.2. Onboard writes are planned for v2.0.0.
            </p>

            {error ? (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-sm text-danger"
              >
                {error}
              </p>
            ) : null}

            {status === 'unsupported' ? (
              <p className="mt-4 text-sm text-muted">
                Open2C uses WebHID to inspect the controller. Use desktop Chrome or Edge on HTTPS or
                localhost. The Input tester still works through the Gamepad API.
              </p>
            ) : (
              <div className="mt-6 flex flex-wrap gap-3">
                {connected ? (
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    onClick={() => void disconnect()}
                  >
                    <Unplug aria-hidden="true" className="h-4 w-4" />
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
                      <PlugZap aria-hidden="true" className="h-4 w-4" />
                      {status === 'error' ? 'Reconnect' : 'Connect'}
                    </button>
                    <button
                      type="button"
                      className={secondaryButtonClass}
                      disabled={busy}
                      onClick={() => void requestAndConnect()}
                    >
                      <RefreshCw aria-hidden="true" className="h-4 w-4" />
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
                    <PlugZap aria-hidden="true" className="h-4 w-4" />
                    Connect
                  </button>
                )}
              </div>
            )}

            <div className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <ProbeTrigger
                label="Identify"
                hint="Firmware read"
                replyHex={probes?.identify.replyHex ?? null}
                started={Boolean(probes)}
              />
              <ProbeTrigger
                label="Probe C1"
                hint="Echo check"
                replyHex={probes?.c1.replyHex ?? null}
                started={Boolean(probes)}
              />
            </div>

            <p className="mt-4 text-xs leading-relaxed text-muted">
              Connect requests access to registered controller drivers and generic gamepad HID
              collections. Known devices reconnect without a new permission prompt. WebHID cannot
              filter every vendor page; other controllers still work through the Gamepad API.
            </p>
          </div>

          <div className="relative min-w-0">
            <div className="relative overflow-hidden rounded-2xl border border-line/70 bg-canvas/60 p-3 shadow-inset sm:p-6">
              <ControllerDiagram
                buttons={EMPTY_BUTTONS}
                mode="physical"
                connected={connected}
                showFinishSwitcher={false}
                className="drop-shadow-[0_18px_30px_var(--shadow-drop)]"
              />
            </div>
            <ul className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {hardwareSpecs.map((spec) => (
                <li
                  key={spec}
                  className="rounded-xl border border-line/80 bg-canvas/60 px-3 py-2 text-center font-mono text-[11px] tracking-tight text-ink tabular-nums"
                >
                  {spec}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Panel title="Device info">
          {device ? (
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2.5 shadow-inset">
                <dt className="text-[11px] font-medium tracking-wider text-muted uppercase">
                  Vendor ID
                </dt>
                <dd className="mt-1.5 font-mono text-base text-ink tabular-nums">
                  {formatHex(device.vendorId)}
                </dd>
              </div>
              <div className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2.5 shadow-inset">
                <dt className="text-[11px] font-medium tracking-wider text-muted uppercase">
                  Product ID
                </dt>
                <dd className="mt-1.5 font-mono text-base text-ink tabular-nums">
                  {formatHex(device.productId)}
                </dd>
              </div>
              <div className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2.5 shadow-inset">
                <dt className="text-[11px] font-medium tracking-wider text-muted uppercase">
                  Usage pages
                </dt>
                <dd className="mt-1.5 font-mono text-base text-ink tabular-nums">
                  {device.usagePages.length > 0
                    ? device.usagePages.map((page) => formatHex(page)).join(', ')
                    : 'None reported'}
                </dd>
              </div>
              <div className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2.5 shadow-inset">
                <dt className="text-[11px] font-medium tracking-wider text-muted uppercase">
                  Driver
                </dt>
                <dd
                  data-device-driver={device.driverId}
                  className="mt-1.5 text-sm font-semibold text-ink"
                >
                  {device.driverLabel && device.driverLabel !== '8BitDo Ultimate 2C'
                    ? device.driverLabel
                    : (device.driverId ?? 'Universal Gamepad')}
                </dd>
              </div>
              <div className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2.5 shadow-inset sm:col-span-2">
                <dt className="text-[11px] font-medium tracking-wider text-muted uppercase">
                  Capability
                </dt>
                <dd
                  data-device-tier={device.capabilityTier}
                  className="mt-1.5 text-sm font-semibold text-brand"
                >
                  {device.capabilityLabel ?? 'Universal Gamepad Fallback'}
                </dd>
              </div>
            </dl>
          ) : gamepadCapabilities ? (
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2.5 shadow-inset">
                <dt className="text-[11px] font-medium tracking-wider text-muted uppercase">
                  Controller
                </dt>
                <dd className="mt-1.5 truncate text-sm font-semibold text-ink" title={gamepadId}>
                  {resolvedName}
                </dd>
              </div>
              <div className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2.5 shadow-inset">
                <dt className="text-[11px] font-medium tracking-wider text-muted uppercase">
                  Driver
                </dt>
                <dd
                  data-device-driver={gamepadCapabilities.driverId}
                  className="mt-1.5 text-sm font-semibold text-ink"
                >
                  {gamepadCapabilities.label}
                </dd>
              </div>
              <div className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2.5 shadow-inset">
                <dt className="text-[11px] font-medium tracking-wider text-muted uppercase">
                  Capability
                </dt>
                <dd
                  data-device-tier={gamepadCapabilities.tier}
                  className="mt-1.5 text-sm font-semibold text-brand"
                >
                  {gamepadCapabilities.tierLabel}
                </dd>
              </div>
              {gamepadCapabilities.inputHint ? (
                <p className="text-xs text-warn sm:col-span-3">
                  {gamepadCapabilities.inputHint}. The controller uses the standard button and axis
                  order as a best effort.
                </p>
              ) : null}
              <p className="text-xs text-muted sm:col-span-3">
                Live input comes from the Gamepad API. Connect over WebHID to inspect a registered
                driver.
              </p>
            </dl>
          ) : (
            <p className="flex items-start gap-2 text-base text-muted">
              <ShieldCheck aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-brand" />
              No device info yet. Click Connect to choose your controller.
            </p>
          )}
        </Panel>

        <Panel
          title={
            device?.driverId === 'sony-dualsense'
              ? 'DualSense telemetry & preview'
              : 'Read-only probes'
          }
          flush
        >
          {device?.driverId === 'sony-dualsense' ? (
            <div className="p-4">
              {status === 'connected' ? (
                <DualSensePanel />
              ) : (
                <p className="flex items-start gap-2 text-base text-muted">
                  <ShieldCheck aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-brand" />
                  Connect the DualSense over USB to start read-only battery, touchpad, and trigger
                  telemetry, plus the opt-in volatile preview.
                </p>
              )}
            </div>
          ) : device?.driverId === '8bitdo-u2-wireless' ? (
            <div className="p-4">
              <Ultimate2StatusCard />
            </div>
          ) : probes ? (
            <ul className="divide-y divide-line">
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
          ) : device?.driverId && device.driverId !== '8bitdo-u2c' ? (
            <div className="flex items-start gap-2 px-4 py-3 text-base text-muted">
              <ShieldCheck aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-brand" />
              <p>
                This controller uses the {device.driverLabel ?? 'Universal Gamepad'} driver. Open2C
                opens no HID session and sends no probes to it. Live input comes from the Gamepad
                API.
              </p>
            </div>
          ) : (
            <div className="flex items-start gap-2 px-4 py-3 text-base text-muted">
              <ShieldCheck aria-hidden="true" className="mt-1 h-4 w-4 shrink-0 text-brand" />
              <p>
                Connect to run the two approved read-only probes. Open2C sends only the identify and
                c1 commands and never writes controller settings.
              </p>
            </div>
          )}
          {probes?.identify.firmwareLabel ? (
            <p className="border-t border-line px-4 py-3 text-sm text-ink">
              Firmware:{' '}
              <span className="font-semibold text-brand">{probes.identify.firmwareLabel}</span>
            </p>
          ) : null}
        </Panel>
      </div>
    </div>
  );
}
