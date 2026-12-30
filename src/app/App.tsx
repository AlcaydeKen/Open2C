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
import { cx } from '../lib/utils';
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

export function App() {
  const route = useHashRoute();

  return (
    <Providers>
      <div className="min-h-screen bg-slate-950 text-slate-100">
        <header className="border-b border-slate-800 bg-slate-950/90">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-4">
            <a
              href="#/connection"
              className="flex items-center gap-2.5 rounded-md text-slate-50"
              aria-label="Open2C home"
            >
              <span
                aria-hidden="true"
                className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-500/15 text-sm font-bold text-teal-300 ring-1 ring-teal-400/30"
              >
                O2
              </span>
              <span className="text-lg font-semibold tracking-tight">Open2C</span>
            </a>
            <span className="rounded-full border border-slate-700 px-2.5 py-1 text-xs text-slate-300">
              v1 read-only diagnostics
            </span>
          </div>
          <nav aria-label="Primary" className="mx-auto max-w-5xl px-4">
            <ul className="-mb-px flex flex-wrap gap-x-1 gap-y-1">
              {ROUTES.map((item) => {
                const active = item.id === route;
                return (
                  <li key={item.id}>
                    <a
                      href={item.hash}
                      aria-current={active ? 'page' : undefined}
                      className={cx(
                        'inline-block rounded-t-md border-b-2 px-3 py-2 text-sm font-medium transition-colors',
                        active
                          ? 'border-teal-400 text-teal-300'
                          : 'border-transparent text-slate-400 hover:text-slate-200',
                      )}
                    >
                      {item.label}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
        </header>

        <main className="mx-auto max-w-5xl px-4 py-6">
          <StockLimitNotice />
          {renderPage(route)}
        </main>

        <footer className="mx-auto max-w-5xl px-4 pb-8 text-xs text-slate-500">
          Local-first. No account, no server, no telemetry. Stock v1.09 firmware cannot receive
          settings from the browser.
        </footer>
      </div>
    </Providers>
  );
}
