import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeftRight,
  Crosshair,
  Film,
  FolderOpen,
  Gamepad2,
  HardDriveDownload,
  LifeBuoy,
  type LucideIcon,
  PlugZap,
  ScrollText,
  SlidersHorizontal,
  Spline,
} from 'lucide-react';
import { HardwareStage } from '../components/ui/HardwareStage';
import { Open2CLogo } from '../components/ui/Open2CLogo';
import { StockLimitNotice } from '../components/ui/StockLimitNotice';
import { ThemeToggle } from '../components/ui/ThemeToggle';
import { getLatestGamepadIdentity } from '../device/gamepad/poller';
import { detectControllerCapabilities } from '../device/drivers/registry';
import { CalibrationPage } from '../features/calibration/CalibrationPage';
import { ConnectionPage } from '../features/connection/ConnectionPage';
import { ControllersPage } from '../features/controllers/ControllersPage';
import { OnboardWriterPage } from '../features/onboard/OnboardWriterPage';
import { SupportPage } from '../features/connection/SupportPage';
import { DiagnosticsPage } from '../features/diagnostics/DiagnosticsPage';
import { InputTesterPage } from '../features/input-tester/InputTesterPage';
import { LandingPage } from '../features/landing/LandingPage';
import { MacrosPage } from '../features/macros/MacrosPage';
import { ProfilesPage } from '../features/profiles/ProfilesPage';
import { RemapPage } from '../features/remap/RemapPage';
import { ReportLogPage } from '../features/report-log/ReportLogPage';
import { TriggerCurvesPage } from '../features/trigger-curves/TriggerCurvesPage';
import { createEmptyButtons } from '../domain/input';
import { applyTheme, getInitialTheme, storeTheme, type Theme } from '../lib/theme';
import { cx } from '../lib/utils';
import { useConnectionStore } from '../stores/connectionStore';
import { useInputStore } from '../stores/inputStore';
import { Providers } from './providers';
import { ROUTES, useHashRoute, type WorkspaceRouteId } from './routes';

const EMPTY_BUTTONS = createEmptyButtons();

const NAV_ICONS: Record<WorkspaceRouteId, LucideIcon> = {
  connection: PlugZap,
  controllers: Gamepad2,
  tester: SlidersHorizontal,
  diagnostics: Activity,
  curves: Spline,
  profiles: FolderOpen,
  macros: Film,
  onboard: HardDriveDownload,
  remap: ArrowLeftRight,
  calibration: Crosshair,
  'report-log': ScrollText,
  support: LifeBuoy,
};

function renderPage(route: WorkspaceRouteId) {
  switch (route) {
    case 'connection':
      return <ConnectionPage />;
    case 'controllers':
      return <ControllersPage />;
    case 'tester':
      return <InputTesterPage />;
    case 'diagnostics':
      return <DiagnosticsPage />;
    case 'curves':
      return <TriggerCurvesPage />;
    case 'profiles':
      return <ProfilesPage />;
    case 'macros':
      return <MacrosPage />;
    case 'onboard':
      return <OnboardWriterPage />;
    case 'remap':
      return <RemapPage />;
    case 'calibration':
      return <CalibrationPage />;
    case 'report-log':
      return <ReportLogPage />;
    case 'support':
      return <SupportPage />;
  }
}

const NAV_GROUPS: { label: string; ids: WorkspaceRouteId[] }[] = [
  { label: 'Device', ids: ['connection', 'controllers', 'tester', 'diagnostics'] },
  { label: 'Studio', ids: ['curves', 'profiles', 'macros', 'onboard', 'remap', 'calibration'] },
  { label: 'System', ids: ['report-log', 'support'] },
];

const NAV_SECTIONS = NAV_GROUPS.map((group) => ({
  label: group.label,
  routes: group.ids.map((id) => ROUTES.find((route) => route.id === id)!),
}));

function gamepadDisplayName(id: string): string {
  const trimmed = id.trim();
  if (!trimmed) {
    return 'Universal Gamepad';
  }
  const head = trimmed.split(' (')[0]?.trim();
  return head || trimmed;
}

function formatHex(value: number): string {
  return value.toString(16).toUpperCase().padStart(4, '0');
}

function SidebarHardwareStage({ connected }: { connected: boolean }) {
  const snapshot = useInputStore((state) => state.snapshot);
  const device = useConnectionStore((state) => state.device);

  const gamepadIdentity = snapshot.connected ? getLatestGamepadIdentity() : null;
  const gamepadCapabilities =
    snapshot.connected && !device
      ? detectControllerCapabilities({
          gamepad: gamepadIdentity ?? { id: snapshot.id, connected: true },
        })
      : null;

  const stageProps = device?.driverId
    ? {
        deviceName:
          device.driverId === '8bitdo-u2c' ? '8BitDo Ultimate 2C' : device.productName,
        driverId: device.driverId,
        driverLabel: device.driverLabel,
        capabilityTier: device.capabilityTier,
        capabilityLabel: device.capabilityLabel,
        inputHint: device.inputHint,
        deviceCode:
          device.driverId === '8bitdo-u2c'
            ? undefined
            : `VID:PID ${formatHex(device.vendorId)}:${formatHex(device.productId)}`,
        interfaceLabel:
          device.driverId === '8bitdo-u2c'
            ? undefined
            : device.usagePages.length > 0
              ? `WebHID · ${device.usagePages.map((page) => `0x${formatHex(page)}`).join(', ')}`
              : 'WebHID device',
      }
    : gamepadCapabilities
      ? {
          deviceName: gamepadDisplayName(snapshot.id),
          driverId: gamepadCapabilities.driverId,
          driverLabel: gamepadCapabilities.label,
          capabilityTier: gamepadCapabilities.tier,
          capabilityLabel: gamepadCapabilities.tierLabel,
          inputHint: gamepadCapabilities.inputHint,
          deviceCode: 'Gamepad API',
          interfaceLabel: gamepadCapabilities.inputHint ? 'Generic mapping' : 'Standard mapping',
        }
      : {};

  return (
    <HardwareStage
      buttons={snapshot.connected ? snapshot.buttons : EMPTY_BUTTONS}
      sticks={
        snapshot.connected ? { left: snapshot.leftStick, right: snapshot.rightStick } : undefined
      }
      triggers={
        snapshot.connected
          ? { left: snapshot.leftTrigger, right: snapshot.rightTrigger }
          : { left: 0, right: 0 }
      }
      connected={connected}
      {...stageProps}
    />
  );
}

export function App() {
  const route = useHashRoute();
  const [theme, setTheme] = useState<Theme>(() => getInitialTheme());
  const hidStatus = useConnectionStore((state) => state.status);
  const gamepadConnected = useInputStore((state) => state.snapshot.connected);
  const live = hidStatus === 'connected' || gamepadConnected;
  const statusText =
    hidStatus === 'connected' ? 'WebHID live' : gamepadConnected ? 'Gamepad live' : 'No controller';

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  function toggleTheme() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    storeTheme(next);
    setTheme(next);
  }

  return (
    <Providers>
      {route === 'landing' ? (
        <LandingPage theme={theme} onToggleTheme={toggleTheme} />
      ) : (
        <div className="flex min-h-screen flex-col text-ink lg:flex-row">
          <aside className="relative z-20 flex w-full shrink-0 flex-col border-b border-line bg-surface/85 backdrop-blur-xl lg:sticky lg:top-0 lg:h-screen lg:w-80 lg:overflow-y-auto lg:border-r lg:border-b-0">
            <div className="flex items-center gap-3 px-5 py-4 lg:px-5 lg:py-5">
              <a
                href="#/"
                className="flex items-center rounded-xl text-ink"
                aria-label="Open2C home"
              >
                <Open2CLogo tagline="Universal Controller Studio" />
              </a>
            </div>

            <nav aria-label="Primary" className="flex-1 px-3 pb-3 lg:px-4">
              <div className="flex gap-2 overflow-x-auto pb-1 lg:block lg:overflow-visible lg:pb-0">
                {NAV_SECTIONS.map((section) => (
                  <div key={section.label} className="shrink-0 lg:mb-4">
                    <p className="hidden px-3 pb-1.5 text-[10px] font-semibold tracking-[0.24em] text-muted uppercase lg:block">
                      {section.label}
                    </p>
                    <ul className="flex gap-1 lg:flex-col lg:gap-0.5">
                      {section.routes.map((item) => {
                        const active = item.id === route;
                        const Icon = NAV_ICONS[item.id];
                        return (
                          <li key={item.id}>
                            <a
                              href={item.hash}
                              aria-current={active ? 'page' : undefined}
                              className={cx(
                                'relative flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium whitespace-nowrap transition-colors duration-150',
                                active
                                  ? 'bg-brand/10 text-brand ring-1 ring-brand/20 ring-inset'
                                  : 'text-muted hover:bg-elevated/60 hover:text-ink',
                              )}
                            >
                              {active ? (
                                <span
                                  aria-hidden="true"
                                  className="absolute top-1/2 left-0 h-5 w-[2px] -translate-y-1/2 rounded-full bg-brand-bright shadow-glow"
                                />
                              ) : null}
                              <Icon
                                aria-hidden="true"
                                className={cx(
                                  'h-4 w-4 shrink-0',
                                  active ? 'text-brand' : 'text-muted',
                                )}
                              />
                              {item.label}
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </nav>

            <div className="mx-4 mb-3 rounded-2xl border border-line bg-gradient-to-b from-surface/90 to-canvas/70 p-3 shadow-inset">
              <SidebarHardwareStage connected={live} />
            </div>

            <div className="mx-4 mb-4 space-y-2 lg:mb-5">
              <div className="rounded-2xl border border-line bg-gradient-to-b from-surface/90 to-canvas/70 p-3.5 shadow-inset">
                <div className="flex items-center gap-2.5">
                  <span aria-hidden="true" className="relative flex h-2.5 w-2.5">
                    {live ? (
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-ok opacity-60" />
                    ) : null}
                    <span
                      className={cx(
                        'relative inline-flex h-2.5 w-2.5 rounded-full',
                        live ? 'bg-ok' : 'bg-muted',
                      )}
                    />
                  </span>
                  <span className="text-sm font-semibold text-ink">{statusText}</span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">
                  Local session. No account, no server, no telemetry.
                </p>
                <p className="mt-2.5 inline-flex rounded-full border border-line bg-surface/60 px-2.5 py-1 font-mono text-[10px] tracking-tight text-muted tabular-nums">
                  v2 multi-controller studio · guarded writes
                </p>
              </div>
              <ThemeToggle theme={theme} onToggle={toggleTheme} />
            </div>
          </aside>

          <div className="studio-canvas relative flex min-w-0 flex-1 flex-col">
            <main className="relative mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
              <StockLimitNotice />
              <div key={route} className="page-enter">
                {renderPage(route)}
              </div>
            </main>

            <footer className="relative mx-auto w-full max-w-6xl px-4 pb-8 sm:px-6 lg:px-8">
              <p className="border-t border-line pt-4 text-xs text-muted">
                Open2C — Universal Controller Studio. Local-first, no account, no server, no
                telemetry. Stock v1.09 firmware stays read-only; guarded onboard writes need a
                verified driver, a saved and re-verified backup, and explicit opt-in.
              </p>
            </footer>
          </div>
        </div>
      )}
    </Providers>
  );
}
