import { useRef, useState, type ChangeEvent } from 'react';
import { Download, FileJson, ShieldAlert, Trash2, Upload } from 'lucide-react';
import { Panel } from '../../components/ui/Panel';
import { formatVidPid, type DeviceManifest } from '../../domain/manifests';
import { downloadTextFile } from '../../lib/download';
import { cx } from '../../lib/utils';
import { useManifestsStore } from '../../stores/manifestsStore';

const secondaryButtonClass =
  'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface/40 px-3 py-1.5 text-xs font-semibold text-ink transition duration-150 ease-out hover:border-line-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';

function manifestVidPids(manifest: DeviceManifest): string[] {
  if (manifest.match.fallback) {
    return ['Any Gamepad API controller'];
  }
  if (manifest.match.productIds && manifest.match.productIds.length > 0) {
    return manifest.match.productIds.map((productId) =>
      formatVidPid(manifest.match.vendorId, productId),
    );
  }
  return [`${formatVidPid(manifest.match.vendorId, 0).split(':')[0]}:*`];
}

function evidenceLabel(manifest: DeviceManifest): string {
  switch (manifest.evidence) {
    case 'hardware-verified':
      return 'Hardware verified';
    case 'fallback':
      return 'Fallback only';
    case 'generated-draft':
      return 'Generated draft';
    default:
      return 'Protocol reference';
  }
}

function ManifestRow({
  manifest,
  onDelete,
}: {
  manifest: DeviceManifest;
  onDelete?: (id: string) => void;
}) {
  const custom = manifest.origin === 'custom';
  return (
    <li
      data-manifest-id={manifest.id}
      className="rounded-xl border border-line/80 bg-canvas/50 p-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
            <FileJson aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-brand" />
            <span className="truncate">{manifest.name}</span>
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-muted tabular-nums">
            {manifest.id} · {manifestVidPids(manifest).join(' · ')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={cx(
              'rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase',
              custom
                ? 'border-warn/30 bg-warn/10 text-warn'
                : 'border-line bg-canvas/70 text-muted',
            )}
          >
            {custom ? 'Custom (unverified)' : 'Built-in'}
          </span>
          <span className="rounded-full border border-line bg-canvas/70 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-muted uppercase">
            {evidenceLabel(manifest)}
          </span>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={secondaryButtonClass}
          aria-label={`Export ${manifest.name} manifest`}
          onClick={() =>
            downloadTextFile(
              `${manifest.id}.json`,
              `${JSON.stringify(manifest, null, 2)}\n`,
              'application/json',
            )
          }
        >
          <Download aria-hidden="true" className="h-3.5 w-3.5" />
          Export
        </button>
        {onDelete ? (
          <button
            type="button"
            className={cx(
              secondaryButtonClass,
              'border-danger/30 text-danger hover:border-danger/60',
            )}
            aria-label={`Delete ${manifest.name} manifest`}
            onClick={() => onDelete(manifest.id)}
          >
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
            Delete
          </button>
        ) : null}
        {custom ? (
          <span className="text-[11px] text-warn">Writes stay locked (Ready to Write = false).</span>
        ) : null}
      </div>
    </li>
  );
}

export function ManifestPanel() {
  const builtin = useManifestsStore((state) => state.builtin);
  const custom = useManifestsStore((state) => state.custom);
  const skipped = useManifestsStore((state) => state.skipped);
  const storeError = useManifestsStore((state) => state.error);
  const importManifestText = useManifestsStore((state) => state.importManifestText);
  const removeCustom = useManifestsStore((state) => state.removeCustom);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    setMessage(null);
    setError(null);
    try {
      const text = await file.text();
      const result = await importManifestText(text);
      if (!result.ok || !result.manifest) {
        setError(result.reason ?? 'The manifest could not be imported.');
        return;
      }
      setMessage(
        `Imported ${result.manifest.name} as a custom manifest. Writes stay locked until a hardware-verified built-in manifest exists.`,
      );
    } catch (readError) {
      setError(
        readError instanceof Error ? readError.message : 'The manifest file could not be read.',
      );
    }
  };

  const handleDelete = async (id: string) => {
    setMessage(null);
    setError(null);
    await removeCustom(id);
    setMessage(`Removed custom manifest ${id}.`);
  };

  return (
    <Panel title="Device manifests">
      <p className="text-xs text-muted">
        VID/PID filters, usage pages, read-only probes, capability flags, and onboard slot schemas
        come from validated JSON manifests. Custom manifests never unlock persistent writes.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          ref={fileInputRef}
          id="manifest-file-input"
          type="file"
          accept=".json,application/json"
          onChange={(event) => void handleFile(event)}
          className="sr-only"
        />
        <button
          type="button"
          className={secondaryButtonClass}
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload aria-hidden="true" className="h-3.5 w-3.5" />
          Import device-manifest.json
        </button>
        <span className="text-[11px] text-muted">
          Strict schema, max 64 KiB, max 32 custom manifests.
        </span>
      </div>

      {error ?? storeError ? (
        <p
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
        >
          <ShieldAlert aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error ?? storeError}</span>
        </p>
      ) : null}
      {message ? (
        <p
          role="status"
          className="mt-3 rounded-xl border border-brand/25 bg-brand/10 px-3 py-2 text-xs text-brand"
        >
          {message}
        </p>
      ) : null}
      {skipped > 0 ? (
        <p className="mt-2 text-xs text-warn">
          {skipped} invalid stored manifest record(s) were skipped.
        </p>
      ) : null}

      <div className="mt-4 space-y-3">
        <div>
          <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">Built-in</h3>
          <ul className="mt-2 grid gap-2">
            {builtin.map((manifest) => (
              <ManifestRow key={manifest.id} manifest={manifest} />
            ))}
          </ul>
        </div>
        <div>
          <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">
            Custom ({custom.length})
          </h3>
          {custom.length === 0 ? (
            <p className="mt-2 text-xs text-muted">
              No custom manifests yet. Import a device-manifest.json or export a draft from the
              Probe &amp; Ready New Device wizard.
            </p>
          ) : (
            <ul className="mt-2 grid gap-2">
              {custom.map((manifest) => (
                <ManifestRow
                  key={manifest.id}
                  manifest={manifest}
                  onDelete={(id) => void handleDelete(id)}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    </Panel>
  );
}
