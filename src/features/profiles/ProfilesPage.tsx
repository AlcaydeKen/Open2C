import { PhasePlaceholder } from '../../components/ui/PhasePlaceholder';

export function ProfilesPage() {
  return (
    <PhasePlaceholder
      title="Profiles"
      description="Save analyzer and curve settings locally in this browser."
      phase="Phase 3–4"
      items={[
        'Create, rename, apply, and delete local profiles in IndexedDB.',
        'Export and import profiles as JSON with schema validation.',
        'No account, server, or cloud sync.',
      ]}
    />
  );
}
