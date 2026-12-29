import { PageHeader } from './PageHeader';
import { Panel } from './Panel';

interface PhasePlaceholderProps {
  title: string;
  description: string;
  phase: string;
  items: string[];
}

export function PhasePlaceholder({ title, description, phase, items }: PhasePlaceholderProps) {
  return (
    <div>
      <PageHeader title={title} description={description} phase={phase} />
      <Panel title="Planned in this phase">
        <ul className="list-disc space-y-2 pl-5 marker:text-teal-400">
          {items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
