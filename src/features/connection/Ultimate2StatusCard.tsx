import { HardDriveDownload, ShieldCheck } from 'lucide-react';
import { useConnectionStore } from '../../stores/connectionStore';

export function Ultimate2StatusCard() {
  const device = useConnectionStore((state) => state.device);
  const writeReason =
    device?.writeReason ??
    'Onboard writes are disabled until hardware verification gates G1 and G2 pass for this firmware and descriptor.';

  return (
    <div className="space-y-3">
      <p className="flex items-start gap-2 text-sm text-muted">
        <HardDriveDownload aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
        Ultimate 2 slot status: 3 profile slots and trigger ranges are documented on the config
        channel. Open2C does not read or write the config record until the endpoint is verified.
      </p>
      <div className="grid gap-2 sm:grid-cols-3">
        {[1, 2, 3].map((slot) => (
          <div
            key={slot}
            className="rounded-xl border border-line/80 bg-canvas/50 px-3 py-2 text-xs"
          >
            <p className="font-semibold text-ink">Slot {slot}</p>
            <p className="mt-1 text-muted">Locked · no verified read</p>
          </div>
        ))}
      </div>
      <p className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 px-3 py-2.5 text-sm text-warn">
        <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        {writeReason}
      </p>
      <a
        href="#/onboard"
        className="inline-flex text-xs font-semibold text-brand underline-offset-2 hover:underline"
      >
        Open Onboard writer
      </a>
    </div>
  );
}
