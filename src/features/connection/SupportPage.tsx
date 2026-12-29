import * as Tabs from '@radix-ui/react-tabs';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import { cx } from '../../lib/utils';
import { detectBrowserSupport, readEnvironment } from './browserSupport';

const tabTriggerClass =
  'border-b-2 border-transparent px-1 pb-2 text-sm font-medium text-slate-400 transition-colors hover:text-slate-200 data-[state=active]:border-teal-400 data-[state=active]:text-teal-300';

export function SupportPage() {
  const checks = detectBrowserSupport(readEnvironment());

  return (
    <div>
      <PageHeader
        title="Support"
        description="Check what this browser can do, and read the limits of stock Ultimate 2C firmware."
      />

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Browser checks">
          <ul className="space-y-3">
            {checks.map((check) => (
              <li
                key={check.id}
                className="flex items-start justify-between gap-4 rounded-lg border border-slate-800 bg-slate-950/40 p-3"
              >
                <div>
                  <p className="font-medium text-slate-100">{check.label}</p>
                  <p className="mt-1 text-xs text-slate-400">{check.detail}</p>
                </div>
                <span
                  className={cx(
                    'shrink-0 rounded-full px-2.5 py-1 text-xs font-medium',
                    check.ok
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-rose-500/15 text-rose-300',
                  )}
                >
                  {check.ok ? 'Available' : 'Not available'}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-slate-500">
            This check runs in your browser. Nothing is sent to a server.
          </p>
        </Panel>

        <Panel title="Device and driver limits">
          <Tabs.Root defaultValue="readonly">
            <Tabs.List
              aria-label="Support topics"
              className="flex gap-4 border-b border-slate-800"
            >
              <Tabs.Trigger value="readonly" className={tabTriggerClass}>
                v1 read-only
              </Tabs.Trigger>
              <Tabs.Trigger value="stock" className={tabTriggerClass}>
                Stock v1.09 limit
              </Tabs.Trigger>
              <Tabs.Trigger value="v2" className={tabTriggerClass}>
                v2 plans
              </Tabs.Trigger>
            </Tabs.List>

            <Tabs.Content value="readonly" className="pt-4">
              <p>
                Open2C v1 is a diagnostics tool. It reads controller identity and input. It does
                not change stick, trigger, or button settings on the controller.
              </p>
            </Tabs.Content>
            <Tabs.Content value="stock" className="pt-4">
              <p>
                Our wired capture of stock firmware v1.09 (<code>2dc8:310a</code>, usage page{' '}
                <code>0xFF7A</code>) answers the identify and c1 probes. No stick or trigger setting
                was readable. Custom trigger and stick curves in this app apply only in the app.
              </p>
            </Tabs.Content>
            <Tabs.Content value="v2" className="pt-4">
              <p>
                A later v2 milestone may offer an opt-in firmware tweak workflow. It needs flash
                backups, SHA-256 verification, and bootloader recovery. It is not part of v1.
              </p>
            </Tabs.Content>
          </Tabs.Root>
        </Panel>
      </div>
    </div>
  );
}
