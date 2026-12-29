import { PhasePlaceholder } from '../../components/ui/PhasePlaceholder';

export function TriggerCurvesPage() {
  return (
    <PhasePlaceholder
      title="Trigger curves"
      description="Compare raw stock trigger input with custom response curves in the app."
      phase="Phase 3"
      items={[
        'Raw stock trigger input from the Gamepad API.',
        'Custom response curves that apply in the app only.',
        'Clear labels that curves do not change the controller.',
      ]}
    />
  );
}
