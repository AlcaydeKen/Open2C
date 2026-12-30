export function StockLimitNotice() {
  return (
    <div
      role="note"
      className="mb-6 flex items-start gap-3 rounded-2xl border border-warn/30 bg-gradient-to-r from-warn/12 via-warn/8 to-transparent px-4 py-3 text-sm leading-relaxed text-warn shadow-notice"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 20 20"
        fill="none"
        className="mt-0.5 h-4 w-4 shrink-0 text-warn"
      >
        <path
          d="M10 2.5 17.5 16h-15L10 2.5Z"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path d="M10 7.5v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="10" cy="13.6" r="0.9" fill="currentColor" />
      </svg>
      <p>
        <span className="font-semibold">Read-only diagnostics.</span> Stock v1.09 firmware has no
        host settings channel. Open2C v1 never writes to the controller, and custom curves apply
        only inside the app.
      </p>
    </div>
  );
}
