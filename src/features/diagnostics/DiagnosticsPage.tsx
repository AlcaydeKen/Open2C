import * as Tabs from '@radix-ui/react-tabs';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';

const triggerClass =
  'rounded-md px-3 py-1.5 text-sm font-medium text-slate-400 data-[state=active]:bg-slate-800 data-[state=active]:text-slate-100';

export function DiagnosticsPage() {
  return (
    <div>
      <PageHeader
        title="Diagnostics"
        description="Measure stick circularity and Gamepad API polling rate on live input."
        phase="Phase 3"
      />
      <Panel>
        <Tabs.Root defaultValue="circularity">
          <Tabs.List aria-label="Diagnostics analyzers" className="flex gap-1">
            <Tabs.Trigger value="circularity" className={triggerClass}>
              Stick circularity
            </Tabs.Trigger>
            <Tabs.Trigger value="polling" className={triggerClass}>
              Polling rate
            </Tabs.Trigger>
          </Tabs.List>
          <Tabs.Content value="circularity" className="pt-4">
            <p>
              Traces the stick edge, then shows coverage and error shape for the left and right
              sticks. Arrives in Phase 3.
            </p>
          </Tabs.Content>
          <Tabs.Content value="polling" className="pt-4">
            <p>
              Shows Gamepad API sample rate and interval stability. Arrives in Phase 3.
            </p>
          </Tabs.Content>
        </Tabs.Root>
      </Panel>
    </div>
  );
}
