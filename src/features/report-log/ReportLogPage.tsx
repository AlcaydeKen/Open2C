import type { CSSProperties } from 'react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import { BUTTON_LABELS } from '../../domain/input';
import {
  buildReportLogExportFile,
  REPORT_LOG_CAP,
  type ReportLogEntry,
} from '../../domain/reportLog';
import { downloadTextFile } from '../../lib/download';
import { useLogStore } from '../../stores/logStore';

const secondaryButtonClass =
  'rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-slate-50 disabled:cursor-not-allowed disabled:border-slate-800 disabled:text-slate-500';

const VISIBLE_ENTRY_LIMIT = 50;
const listStyle: CSSProperties = { maxHeight: '24rem' };

function describeEntry(entry: ReportLogEntry): string {
  if (entry.source === 'hid') {
    const reportId = `0x${entry.reportId.toString(16).padStart(2, '0')}`;
    const byteCount = entry.hex.length === 0 ? 0 : entry.hex.split(' ').length;
    return `HID ${entry.direction} report ${reportId}, ${byteCount} bytes`;
  }
  const buttons = entry.buttons.map((id) => BUTTON_LABELS[id]).join(', ') || 'none';
  return `Gamepad in, buttons: ${buttons}, left stick (${entry.leftStick.x.toFixed(2)}, ${entry.leftStick.y.toFixed(2)}), right stick (${entry.rightStick.x.toFixed(2)}, ${entry.rightStick.y.toFixed(2)}), L2 ${entry.leftTrigger.toFixed(2)}, R2 ${entry.rightTrigger.toFixed(2)}`;
}

export function ReportLogPage() {
  const enabled = useLogStore((state) => state.enabled);
  const entries = useLogStore((state) => state.entries);
  const dropped = useLogStore((state) => state.dropped);
  const setEnabled = useLogStore((state) => state.setEnabled);
  const clear = useLogStore((state) => state.clear);

  const visibleEntries = entries.slice(-VISIBLE_ENTRY_LIMIT).reverse();

  function handleExport() {
    const file = buildReportLogExportFile({ entries, dropped });
    const stamp = file.exportedAt.replace(/[:.]/g, '-');
    downloadTextFile(`open2c-report-log-${stamp}.json`, JSON.stringify(file, null, 2));
  }

  return (
    <div>
      <PageHeader
        title="Report log"
        description="Record HID probe traffic and Gamepad state changes in memory for troubleshooting. The log is off by default and stays on this device."
      />

      <p className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
        The report log can contain controller input and HID reports. Check the log before you share
        it. Nothing is saved to browser storage or sent over the network.
      </p>

      <Panel title="Log controls">
        <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm text-slate-100">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => setEnabled(event.target.checked)}
            className="h-4 w-4 accent-teal-400"
          />
          Enable report log
        </label>
        <p className="mt-2 text-xs text-slate-400">
          Logging stays on while you move between pages in this tab. Reload clears the log and turns
          logging off. The controller still only receives the two read-only probes.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={entries.length === 0 && dropped === 0}
            onClick={clear}
          >
            Clear
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={entries.length === 0}
            onClick={handleExport}
          >
            Export log
          </button>
        </div>

        <p role="status" className="mt-3 text-sm text-slate-300">
          <span data-log-count={entries.length}>
            Entries: {entries.length} / {REPORT_LOG_CAP}
          </span>
          {dropped > 0 ? (
            <>
              {' '}
              <span data-log-dropped={dropped} className="text-amber-200">
                Dropped oldest entries: {dropped}
              </span>
            </>
          ) : (
            <span data-log-dropped={0} className="sr-only">
              Dropped oldest entries: 0
            </span>
          )}
        </p>
      </Panel>

      <Panel title="Recent entries" className="mt-4">
        {entries.length === 0 ? (
          <p className="text-sm text-slate-400">
            {enabled
              ? 'Logging is on. Open the Connection page to run the probes, or press buttons and move sticks on the controller.'
              : 'No entries yet. Enable the report log, then connect the device or press a button.'}
          </p>
        ) : (
          <>
            <p className="mb-2 text-xs text-slate-500">
              Showing the newest {visibleEntries.length} of {entries.length} entries. Export gets
              all entries.
            </p>
            <ol
              style={listStyle}
              className="divide-y divide-slate-800 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/40"
            >
              {visibleEntries.map((entry) => (
                <li
                  key={entry.seq}
                  data-log-entry={entry.source}
                  data-log-seq={entry.seq}
                  className="p-2 font-mono text-xs text-slate-300"
                >
                  <span className="text-slate-500">#{entry.seq}</span>{' '}
                  <span className="text-slate-500">{entry.at}</span>{' '}
                  <span>{describeEntry(entry)}</span>
                  {entry.source === 'hid' ? (
                    <p className="mt-1 break-all text-slate-500">{entry.hex}</p>
                  ) : null}
                </li>
              ))}
            </ol>
          </>
        )}
      </Panel>
    </div>
  );
}
