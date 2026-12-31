import { PageHeader } from '../../components/ui/PageHeader';
import { ControllerExplorer } from './ControllerExplorer';

export function ControllersPage() {
  return (
    <div>
      <PageHeader
        eyebrow="Device / Catalog"
        title="Controllers"
        description="Explore registered drivers, VID/PIDs, capability tiers, protocol details, and safety rules without connecting hardware."
      />
      <ControllerExplorer />
    </div>
  );
}
