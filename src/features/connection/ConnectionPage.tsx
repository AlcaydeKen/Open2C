import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';

export function ConnectionPage() {
  return (
    <div>
      <PageHeader
        title="Connection"
        description="Inspect the controller over WebHID: device identity, usage pages, reports, and read-only probe replies."
        phase="Phase 2"
      />
      <Panel title="WebHID device inspection arrives in Phase 2">
        <p>
          This page will request device access, show VID/PID and usage pages, and send only the two
          approved read-only probes. No settings are written in v1.
        </p>
      </Panel>
    </div>
  );
}
