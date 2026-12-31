import { HardDriveDownload } from 'lucide-react';
import { isUltimate2WriteVerified } from '../../device/drivers/8bitdo-u2-wireless';
import { useConnectionStore } from '../../stores/connectionStore';

const enabledClass =
  'inline-flex min-h-9 items-center justify-center gap-2 rounded-xl border border-brand/30 bg-brand/10 px-4 py-2 text-sm font-semibold text-brand transition duration-150 hover:border-brand/50 active:scale-[0.98]';
const disabledClass =
  'inline-flex min-h-9 cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-line bg-canvas/40 px-4 py-2 text-sm font-medium text-muted opacity-70';

/** Opens the onboard writer with the selected app macro or curve only for a write-ready device. */
export function PrepareOnboardLink({ label = 'Prepare onboard write' }: { label?: string }) {
  const status = useConnectionStore((state) => state.status);
  const device = useConnectionStore((state) => state.device);
  const configEndpointOk =
    device?.driverId === '8bitdo-u2-wireless' &&
    ((device.productId === 0x310b && device.usagePages.includes(0xff7a)) ||
      (device.productId === 0x6013 && device.usagePages.includes(0xffa0)));
  const ready = status === 'connected' && configEndpointOk && isUltimate2WriteVerified();
  const reason = !device
    ? 'Connect a write-ready controller first. Stock v1.09 stays read-only.'
    : device.driverId === '8bitdo-u2c'
      ? 'Stock v1.09 stays read-only. The opt-in unlock workflow needs a verified backup.'
      : !configEndpointOk
        ? 'This controller has no verified writable config endpoint.'
        : 'Onboard writes are disabled until hardware verification gates G1 and G2 pass.';

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      {ready ? (
        <a href="#/onboard" className={enabledClass}>
          <HardDriveDownload aria-hidden="true" className="h-4 w-4" />
          {label}
        </a>
      ) : (
        <>
          <button type="button" disabled className={disabledClass} title={reason}>
            <HardDriveDownload aria-hidden="true" className="h-4 w-4" />
            {label}
          </button>
          <span className="text-xs text-muted">{reason}</span>
        </>
      )}
    </span>
  );
}
