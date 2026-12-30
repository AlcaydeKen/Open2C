import { useEffect, useState } from 'react';
import { StockLimitNotice } from '../components/ui/StockLimitNotice';
import { CalibrationPage } from '../features/calibration/CalibrationPage';
import { ConnectionPage } from '../features/connection/ConnectionPage';
import { SupportPage } from '../features/connection/SupportPage';
import { DiagnosticsPage } from '../features/diagnostics/DiagnosticsPage';
import { InputTesterPage } from '../features/input-tester/InputTesterPage';
import { ProfilesPage } from '../features/profiles/ProfilesPage';
import { RemapPage } from '../features/remap/RemapPage';
import { ReportLogPage } from '../features/report-log/ReportLogPage';
import { TriggerCurvesPage } from '../features/trigger-curves/TriggerCurvesPage';
import { applyTheme, getInitialTheme, storeTheme, type Theme } from '../lib/theme';
import { cx } from '../lib/utils';
import { useConnectionStore } from '../stores/connectionStore';
import { useInputStore } from '../stores/inputStore';
import { Providers } from './providers';
import { ROUTES, useHashRoute, type RouteId } from './routes';

function renderPage(route: RouteId) {
  switch (route) {
    case 'connection':
      return <ConnectionPage />;
    case 'tester':
      return <InputTesterPage />;
    case 'diagnostics':
      return <DiagnosticsPage />;
    case 'curves':
      return <TriggerCurvesPage />;
    case 'profiles':
      return <ProfilesPage />;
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

const NAV_GROUPS: { label: string; ids: RouteId[] }[] = [
  { label: 'Device', ids: ['connection', 'tester', 'diagnostics'] },
  { label: 'Studio', ids: ['curves', 'profiles', 'remap', 'calibration'] },
  { label: 'System', ids: ['report-log', 'support'] },
];

const NAV_SECTIONS = NAV_GROUPS.map((group) => ({
  label: group.label,
  routes: group.ids.map((id) => ROUTES.find((route) => route.id === id)!),
}));

function ThemeIcon({ theme }: { theme: Theme }) {
  if (theme === 'dark') {
    return (
      <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0">
        <path
          d="M16.5 11.6A6.8 6.8 0 0 1 8.4 3.5a6.8 6.8 0 1 0 8.1 8.1Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4 shrink-0">
      <circle cx="10" cy="10" r="3.5" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7l1.3 1.3M14 14l1.3 1.3M15.3 4.7 14 6M6 14l-1.3 1.3"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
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
      <div className="flex min-h-screen flex-col text-ink lg:flex-row">
        <aside className="relative z-20 flex w-full shrink-0 flex-col border-b border-line/70 bg-surface/85 backdrop-blur-xl lg:sticky lg:top-0 lg:h-screen lg:w-72 lg:border-r lg:border-b-0">
          <div className="flex items-center gap-3 px-5 py-4 lg:px-6 lg:py-6">
            <a
              href="#/connection"
              className="flex items-center gap-3 rounded-xl text-ink"
              aria-label="Open2C home"
            >
              <span
                aria-hidden="true"
                className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-strong/30 via-brand/10 to-transparent text-sm font-bold tracking-tight text-brand ring-1 ring-brand/40 shadow-brand"
              >
                O2
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-xl font-bold tracking-tight">Open2C</span>
                <span className="text-[10px] font-semibold tracking-[0.22em] text-muted uppercase">
                  Controller Studio
                </span>
              </span>
            </a>
          </div>

          <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3 pb-4 lg:px-4">
            <div className="flex gap-2 overflow-x-auto lg:block lg:overflow-visible">
              {NAV_SECTIONS.map((section) => (
                <div key={section.label} className="shrink-0 lg:mb-5">
                  <p className="hidden px-3 pb-1.5 text-[10px] font-semibold tracking-[0.24em] text-muted uppercase lg:block">
                    {section.label}
                  </p>
                  <ul className="flex gap-1 lg:flex-col lg:gap-0.5">
                    {section.routes.map((item) => {
                      const active = item.id === route;
                      return (
                        <li key={item.id}>
                          <a
                            href={item.hash}
                            aria-current={active ? 'page' : undefined}
                            className={cx(
                              'relative flex items-center rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150',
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

          <div className="mx-4 mb-4 space-y-2 lg:mb-5">
            <div className="rounded-2xl border border-line/80 bg-gradient-to-b from-surface/90 to-canvas/70 p-4 shadow-inset">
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
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Local session. No account, no server, no telemetry.
              </p>
              <p className="mt-3 inline-flex rounded-full border border-line/80 bg-surface/60 px-2.5 py-1 font-mono text-[10px] tracking-tight text-muted tabular-nums">
                v1 read-only diagnostics
              </p>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-line/80 bg-surface/60 px-3 py-2 text-xs font-medium text-muted transition-colors duration-150 hover:border-line-strong hover:text-ink"
            >
              <span className="flex items-center gap-2">
                <ThemeIcon theme={theme} />
                {theme === 'dark' ? 'Dark mode' : 'Light mode'}
              </span>
              <span className="font-mono text-[10px] tracking-wide uppercase">
                {theme === 'dark' ? 'Use light' : 'Use dark'}
              </span>
            </button>
          </div>
        </aside>

        <div className="studio-canvas relative flex min-w-0 flex-1 flex-col">
          <main className="relative mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
            <StockLimitNotice />
            <div key={route} className="page-enter">
              {renderPage(route)}
            </div>
          </main>

          <footer className="relative mx-auto w-full max-w-6xl px-4 pb-8 sm:px-6 lg:px-10">
            <p className="border-t border-line/70 pt-4 text-xs text-muted">
              Local-first. No account, no server, no telemetry. Stock v1.09 firmware cannot receive
              settings from the browser.
            </p>
          </footer>
        </div>
      </div>
    </Providers>
  );
}
