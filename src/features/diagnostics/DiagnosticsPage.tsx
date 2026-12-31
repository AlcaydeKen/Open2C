import * as Tabs from '@radix-ui/react-tabs';
import { CircleDot, HeartPulse, Timer } from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { CircularityAnalyzer } from './CircularityAnalyzer';
import { HealthScorecard } from './HealthScorecard';
import { PollingAnalyzer } from './PollingAnalyzer';

const triggerClass =
  'inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-muted transition-colors duration-150 hover:text-ink data-[state=active]:bg-brand-strong data-[state=active]:text-accent-contrast';

export function DiagnosticsPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Analysis / Gamepad API"
        title="Diagnostics"
        description="Measure stick circularity, Gamepad API polling rate, and controller health on live input."
      />
      <Tabs.Root defaultValue="circularity">
        <Tabs.List
          aria-label="Diagnostics analyzers"
          className="inline-flex gap-0.5 rounded-xl border border-line bg-canvas/60 p-0.5"
        >
          <Tabs.Trigger value="circularity" className={triggerClass}>
            <CircleDot aria-hidden="true" className="h-3.5 w-3.5" />
            Stick circularity
          </Tabs.Trigger>
          <Tabs.Trigger value="polling" className={triggerClass}>
            <Timer aria-hidden="true" className="h-3.5 w-3.5" />
            Polling rate
          </Tabs.Trigger>
          <Tabs.Trigger value="health" className={triggerClass}>
            <HeartPulse aria-hidden="true" className="h-3.5 w-3.5" />
            Health scorecard
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="circularity" className="pt-4">
          <CircularityAnalyzer />
        </Tabs.Content>
        <Tabs.Content value="polling" className="pt-4">
          <PollingAnalyzer />
        </Tabs.Content>
        <Tabs.Content value="health" className="pt-4">
          <HealthScorecard />
        </Tabs.Content>
      </Tabs.Root>
    </div>
  );
}
