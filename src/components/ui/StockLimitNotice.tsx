import { ShieldAlert } from 'lucide-react';

export function StockLimitNotice() {
  return (
    <div
      role="note"
      className="mb-5 flex items-start gap-3 rounded-2xl border border-warn/30 bg-gradient-to-r from-warn/12 via-warn/8 to-transparent px-4 py-2.5 text-sm leading-relaxed text-warn shadow-notice"
    >
      <ShieldAlert aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
      <p>
        <span className="font-semibold">Read-only diagnostics.</span> Stock v1.09 firmware has no
        host settings channel and stays read-only. Guarded onboard writes require a verified driver,
        a saved and re-verified backup, and explicit opt-in. Custom curves apply only inside the app.
      </p>
    </div>
  );
}
