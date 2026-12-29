import { PhasePlaceholder } from '../../components/ui/PhasePlaceholder';

export function InputTesterPage() {
  return (
    <PhasePlaceholder
      title="Input tester"
      description="See live buttons, triggers, and stick axes from the Gamepad API."
      phase="Phase 2"
      items={[
        'Live buttons, triggers, and stick axes from the Gamepad API.',
        'Clear connected and disconnected states.',
        'Works without sending reports to the controller.',
      ]}
    />
  );
}
