import * as Tabs from '@radix-ui/react-tabs';
import { PageHeader } from '../../components/ui/PageHeader';
import { CircularityAnalyzer } from './CircularityAnalyzer';
import { PollingAnalyzer } from './PollingAnalyzer';

const triggerClass =
  'rounded-lg border border-transparent px-3 py-1.5 text-sm font-medium text-muted transition-colors duration-150 hover:text-ink data-[state=active]:border-brand/30 data-[state=active]:bg-brand/15 data-[state=active]:text-brand';

export function DiagnosticsPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Analysis / Gamepad API"
        title="Diagnostics"
        description="Measure stick circularity and Gamepad API polling rate on live input."
      />
      <Tabs.Root defaultValue="circularity">
        <Tabs.List
          aria-label="Diagnostics analyzers"
          className="inline-flex gap-1 rounded-xl border border-line/70 bg-surface/50 p-1"
        >
          <Tabs.Trigger value="circularity" className={triggerClass}>
            Stick circularity
          </Tabs.Trigger>
          <Tabs.Trigger value="polling" className={triggerClass}>
            Polling rate
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="circularity" className="pt-4">
          <CircularityAnalyzer />
        </Tabs.Content>
        <Tabs.Content value="polling" className="pt-4">
          <PollingAnalyzer />
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}
