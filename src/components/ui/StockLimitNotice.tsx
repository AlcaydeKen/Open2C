export function StockLimitNotice() {
  return (
    <div
      role="note"
      className="mb-6 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm leading-relaxed text-amber-100"
    >
      <span className="font-semibold">Read-only diagnostics.</span> Stock v1.09 firmware has no
      host settings channel. Open2C v1 never writes to the controller, and custom curves apply only
      inside the app.
    </div>
  );
}
