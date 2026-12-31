import { LifeBuoy } from 'lucide-react';
import { buildRecoveryState } from '../../device/onboard/8bitdo-u2c-unlock';
import { useConnectionStore } from '../../stores/connectionStore';
import { useOnboardStore } from '../../stores/onboardStore';

export function RecoveryGuide() {
  const device = useConnectionStore((state) => state.device);
  const backupFilename = useOnboardStore((state) => state.backupFilename);
  const backup = useOnboardStore((state) => state.backup);

  const isBootloader =
    device?.productId === 0x3208 && Boolean(device.usagePages.includes(0x008c));
  const state = buildRecoveryState({
    detected: isBootloader ? 'bootloader' : device ? 'normal' : 'none',
    backupFilename,
    backupSha256: backup?.sha256 ?? null,
    // The bootloader read/write paths stay disabled until G1 and G2 pass.
    bootloaderWriteVerified: false,
    bootloaderReadVerified: false,
  });

  return (
    <div className="space-y-3">
      <p className="flex items-start gap-2 text-sm text-muted">
        <LifeBuoy aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
        Bootloader recovery is always available here and on the Support page. Normal writes are
        blocked in bootloader mode.
      </p>
      <p className="text-sm text-ink">
        Backup:{' '}
        <span className="font-mono text-xs break-all text-muted">{state.backupLabel}</span>
      </p>
      <ol className="space-y-2 rounded-xl border border-line/80 bg-canvas/50 p-3 text-sm text-ink">
        {state.steps.map((step) => (
          <li key={step} className="flex items-start gap-2">
            <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted">
        Restore stock firmware action is {state.restoreAvailable ? 'available' : 'unavailable'} until
        the bootloader write path is verified. Open2C never sends unknown bootloader commands, erase,
        or program commands outside a verified restore path.
      </p>
    </div>
  );
}
