import * as Tabs from '@radix-ui/react-tabs';
import { CheckCircle2, FlaskConical, ShieldCheck, TriangleAlert, XCircle } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import { BootloaderRecoveryPanel } from '../onboard/BootloaderRecoveryPanel';
import { cx } from '../../lib/utils';
import { detectBrowserSupport, readEnvironment } from './browserSupport';

const tabTriggerClass =
  'inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-muted transition-colors duration-150 hover:text-ink data-[state=active]:bg-brand-strong data-[state=active]:text-accent-contrast';

export function SupportPage() {
  const checks = detectBrowserSupport(readEnvironment());

  return (
    <div>
      <PageHeader
        eyebrow="Help / Compatibility"
        title="Support"
        description="Check what this browser can do, and read controller driver limits, guarded writes, and recovery rules."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Browser checks">
          <ul className="space-y-3">
            {checks.map((check) => (
              <li
                key={check.id}
                className="flex items-start justify-between gap-4 rounded-xl border border-line/80 bg-canvas/50 p-3 shadow-inset"
              >
                <div>
                  <p className="font-medium text-ink">{check.label}</p>
                  <p className="mt-1 text-xs text-muted">{check.detail}</p>
                </div>
                <span
                  className={cx(
                    'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium',
                    check.ok ? 'bg-ok/15 text-ok' : 'bg-danger/15 text-danger',
                  )}
                >
                  {check.ok ? (
                    <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                  ) : (
                    <XCircle aria-hidden="true" className="h-3.5 w-3.5" />
                  )}
                  {check.ok ? 'Available' : 'Not available'}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-muted">
            This check runs in your browser. Nothing is sent to a server.
          </p>
        </Panel>

        <Panel title="Device and driver limits">
          <Tabs.Root defaultValue="readonly">
            <Tabs.List
              aria-label="Support topics"
              className="inline-flex flex-wrap gap-0.5 rounded-xl border border-line bg-canvas/60 p-0.5"
            >
              <Tabs.Trigger value="readonly" className={tabTriggerClass}>
                <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
                v1 read-only
              </Tabs.Trigger>
              <Tabs.Trigger value="stock" className={tabTriggerClass}>
                <TriangleAlert aria-hidden="true" className="h-3.5 w-3.5" />
                Stock v1.09 limit
              </Tabs.Trigger>
              <Tabs.Trigger value="v2" className={tabTriggerClass}>
                <FlaskConical aria-hidden="true" className="h-3.5 w-3.5" />
                v2 plans
              </Tabs.Trigger>
              <Tabs.Trigger value="onboard" className={tabTriggerClass}>
                <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
                Onboard &amp; recovery
              </Tabs.Trigger>
            </Tabs.List>

            <Tabs.Content value="readonly" className="space-y-3 pt-4">
              <p>
                Open2C v1 is a diagnostics tool. It reads controller identity and input. It does not
                change stick, trigger, or button settings on the controller, and it does not update
                firmware.
              </p>
              <p className="text-sm text-muted">
                WebHID device inspection works in desktop Chromium browsers (Chrome, Edge, Brave,
                Opera) on HTTPS or localhost. Firefox, Safari, and mobile browsers have no WebHID
                support. The input tester, diagnostics, macros, and trigger curves use the Gamepad
                API in other modern browsers where it is available.
              </p>
              <p className="text-sm text-muted">
                Any Gamepad API controller works for live input, analyzers, macros, and health
                checks. WebHID vendor telemetry and previews are limited to registered drivers.
                Curves, remap, calibration, and macros stay app-only. Stock v1.09 firmware stays
                read-only; guarded onboard writes need a verified driver, a saved and re-verified
                backup, and explicit opt-in.
              </p>
            </Tabs.Content>
            <Tabs.Content value="stock" className="space-y-3 pt-4">
              <p>
                Our wired capture of stock firmware v1.09 (<code>2dc8:310a</code>, usage page{' '}
                <code>0xFF7A</code>) answers the identify and c1 probes. No stick or trigger setting
                was readable. Custom trigger and stick curves in this app apply only in the app.
              </p>
              <p className="text-sm text-muted">
                Tested connection mode: wired USB only. The 2.4 GHz dongle and Bluetooth are
                untested in v1. On the dongle, some <code>0x81</code> commands stop at the receiver.
              </p>
            </Tabs.Content>
            <Tabs.Content value="v2" className="pt-4">
              <p>
                Open2C v2.0.0 adds the guarded onboard write engine and an opt-in Ultimate 2C unlock
                workflow. Persistent writes stay disabled until hardware verification gates G1 and
                G2 pass for an exact driver, firmware, and descriptor set.
              </p>
              <p className="mt-3 text-sm text-muted">
                Mocks and unit tests never count as hardware verification. No firmware image is
                bundled, downloaded, or flashed in the app.
              </p>
            </Tabs.Content>
            <Tabs.Content value="onboard" className="space-y-3 pt-4">
              <p>
                Guarded writes require a full backup, SHA-256 re-verification, byte diff, explicit
                confirmation, read-back, commit, and verification. Restore uses the same engine.
              </p>
              <p className="text-sm text-muted">
                Bootloader recovery is always available on the{' '}
                <a href="#/onboard" className="font-semibold text-brand underline-offset-2 hover:underline">
                  Onboard writer
                </a>{' '}
                page. Bootloader mode (2dc8:3208, usage page 0x008C) blocks normal writes. Restore
                is offered only when the bootloader write path is verified; otherwise follow the
                documented external recovery steps. Open2C never sends unknown bootloader commands,
                erase, or program commands outside a verified restore path.
              </p>
              <p className="text-sm text-muted">
                The 8BitDo Ultimate 2C custom firmware unlock flow is opt-in and separate from normal
                use. It needs a verified stock backup and shows warranty, brick, and online-game
                warnings before any step.
              </p>
            </Tabs.Content>
          </Tabs.Root>
        </Panel>
      </div>

      <div className="mt-4">
        <Panel title="Bootloader recovery">
          <BootloaderRecoveryPanel />
        </Panel>
      </div>
    </div>
  );
}
