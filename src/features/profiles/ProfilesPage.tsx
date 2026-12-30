import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import {
  CURVE_KIND_LABELS,
  CURVE_KINDS,
  curveForKind,
  LINEAR_CURVE,
  type CurveKind,
} from '../../domain/curves';
import {
  buildProfileExportJson,
  MAX_IMPORT_BYTES,
} from '../../domain/profileTransfer';
import { downloadTextFile } from '../../lib/download';
import { useProfileStore } from '../../stores/profileStore';

const primaryButtonClass =
  'rounded-lg bg-teal-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-teal-400 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400';
const secondaryButtonClass =
  'rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-slate-50 disabled:cursor-not-allowed disabled:border-slate-800 disabled:text-slate-500';
const dangerButtonClass =
  'rounded-lg border border-rose-500/40 px-4 py-2.5 text-sm font-medium text-rose-200 transition-colors hover:border-rose-400 hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:border-slate-800 disabled:text-slate-500';
const rowButtonClass =
  'rounded-md border border-slate-700 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-slate-50 disabled:cursor-not-allowed disabled:border-slate-800 disabled:text-slate-500';
const rowDangerButtonClass =
  'rounded-md border border-rose-500/40 px-3 py-2 text-xs font-medium text-rose-200 transition-colors hover:border-rose-400 hover:bg-rose-500/10 disabled:cursor-not-allowed disabled:border-slate-800 disabled:text-slate-500';
const fieldClass =
  'mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-teal-400 focus:outline-none';

export function ProfilesPage() {
  const profiles = useProfileStore((state) => state.profiles);
  const activeProfileId = useProfileStore((state) => state.activeProfileId);
  const loaded = useProfileStore((state) => state.loaded);
  const loading = useProfileStore((state) => state.loading);
  const error = useProfileStore((state) => state.error);
  const warning = useProfileStore((state) => state.warning);
  const create = useProfileStore((state) => state.create);
  const rename = useProfileStore((state) => state.rename);
  const apply = useProfileStore((state) => state.apply);
  const remove = useProfileStore((state) => state.remove);
  const resetDefaults = useProfileStore((state) => state.resetDefaults);
  const importProfiles = useProfileStore((state) => state.importProfiles);

  const [name, setName] = useState('');
  const [baseKind, setBaseKind] = useState<CurveKind>('linear');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [transferMessage, setTransferMessage] = useState<string | null>(null);
  const [transferError, setTransferError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleExport() {
    setTransferError(null);
    setTransferMessage(null);
    downloadTextFile('open2c-profiles.json', buildProfileExportJson(profiles));
    setTransferMessage(
      `Exported ${profiles.length} ${profiles.length === 1 ? 'profile' : 'profiles'}.`,
    );
  }

  async function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    setTransferMessage(null);
    setTransferError(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setTransferError('File is too large. The maximum size is 256 KB.');
      return;
    }
    setImporting(true);
    try {
      const text = await file.text();
      const outcome = await importProfiles(text);
      if (outcome.ok) {
        setTransferMessage(
          `Imported ${outcome.imported} ${outcome.imported === 1 ? 'profile' : 'profiles'}.`,
        );
      } else {
        setTransferError(outcome.error);
      }
    } catch {
      setTransferError('Could not read the selected file.');
    } finally {
      setImporting(false);
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const baseCurve = curveForKind(baseKind, LINEAR_CURVE);
    const ok = await create(name, baseCurve);
    if (ok) {
      setName('');
    }
  }

  async function handleRename(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault();
    const ok = await rename(id, renameValue);
    if (ok) {
      setRenamingId(null);
    }
  }

  async function handleConfirmReset() {
    const ok = await resetDefaults();
    if (ok) {
      setConfirmingReset(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Profiles"
        description="Save app-only trigger curves in this browser. Profiles stay in local IndexedDB and are never sent to the controller."
      />

      {error ? (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          {error}
        </p>
      ) : null}
      {warning ? (
        <p
          role="status"
          className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100"
        >
          {warning}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Panel title="New profile">
          <form onSubmit={(event) => void handleCreate(event)} className="space-y-4">
            <div>
              <label htmlFor="profile-name" className="text-xs font-medium text-slate-300">
                Profile name
              </label>
              <input
                id="profile-name"
                type="text"
                required
                autoComplete="off"
                maxLength={60}
                placeholder="e.g. Short pull"
                className={fieldClass}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div>
              <label htmlFor="profile-curve" className="text-xs font-medium text-slate-300">
                Base curve
              </label>
              <select
                id="profile-curve"
                className={fieldClass}
                value={baseKind}
                onChange={(event) => setBaseKind(event.target.value as CurveKind)}
              >
                {CURVE_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {CURVE_KIND_LABELS[kind]}
                  </option>
                ))}
              </select>
            </div>
            <button type="submit" className={primaryButtonClass}>
              Create profile
            </button>
            <p className="text-xs text-slate-500">
              Custom profiles start with three points. Apply the profile, then edit its points on
              the Trigger curves page. Valid edits save to the profile.
            </p>
          </form>
        </Panel>

        <Panel title="Local profiles">
          {!loaded ? (
            <p role="status">Loading profiles...</p>
          ) : profiles.length === 0 ? (
            <p className="text-sm text-slate-400">
              No local profiles. Create one, or reset to the three seeded defaults.
            </p>
          ) : (
            <ul className="space-y-3">
              {profiles.map((profile) => {
                const isActive = profile.id === activeProfileId;
                const isRenaming = renamingId === profile.id;
                return (
                  <li
                    key={profile.id}
                    data-profile-name={profile.name}
                    className="rounded-lg border border-slate-800 bg-slate-950/40 p-3"
                  >
                    {isRenaming ? (
                      <form
                        className="flex flex-wrap items-center gap-2"
                        onSubmit={(event) => void handleRename(event, profile.id)}
                      >
                        <input
                          type="text"
                          autoFocus
                          maxLength={60}
                          aria-label={`New name for ${profile.name}`}
                          className="min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-teal-400 focus:outline-none"
                          value={renameValue}
                          onChange={(event) => setRenameValue(event.target.value)}
                        />
                        <button type="submit" className={rowButtonClass}>
                          Save
                        </button>
                        <button
                          type="button"
                          className={rowButtonClass}
                          onClick={() => setRenamingId(null)}
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="break-words font-medium text-slate-100">{profile.name}</p>
                          <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
                            <span>{CURVE_KIND_LABELS[profile.curve.kind]}</span>
                            {isActive ? (
                              <span className="rounded-full border border-teal-500/40 bg-teal-500/10 px-2 py-0.5 text-teal-300">
                                Active
                              </span>
                            ) : null}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            aria-label={`Apply profile ${profile.name}`}
                            className={rowButtonClass}
                            disabled={isActive}
                            onClick={() => apply(profile.id)}
                          >
                            Apply
                          </button>
                          <button
                            type="button"
                            aria-label={`Rename profile ${profile.name}`}
                            className={rowButtonClass}
                            onClick={() => {
                              setRenamingId(profile.id);
                              setRenameValue(profile.name);
                            }}
                          >
                            Rename
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete profile ${profile.name}`}
                            className={rowDangerButtonClass}
                            onClick={() => {
                              void remove(profile.id);
                            }}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-4 border-t border-slate-800 pt-4">
            {confirmingReset ? (
              <div className="space-y-3">
                <p className="text-sm text-slate-300">
                  Replace all local profiles with the 3 defaults?
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={dangerButtonClass}
                    onClick={() => void handleConfirmReset()}
                  >
                    Confirm reset
                  </button>
                  <button
                    type="button"
                    className={secondaryButtonClass}
                    onClick={() => setConfirmingReset(false)}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className={secondaryButtonClass}
                disabled={loading}
                onClick={() => setConfirmingReset(true)}
              >
                Reset to defaults
              </button>
            )}
          </div>
        </Panel>
      </div>

      <Panel title="Export and import" className="mt-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={profiles.length === 0}
            onClick={handleExport}
          >
            Export profiles
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={importing || !loaded}
            onClick={() => fileInputRef.current?.click()}
          >
            {importing ? 'Importing...' : 'Import profiles'}
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            tabIndex={-1}
            aria-label="Import profiles file"
            onChange={(event) => void handleImportFile(event)}
          />
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Export downloads a local JSON file with all profiles. Import checks the whole file first
          and never overwrites existing profiles: an imported profile with an existing ID gets a
          new ID. No network call is made. Maximum file size is 256 KB and the limit is 100
          profiles per file.
        </p>
        {transferError ? (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-200"
          >
            {transferError}
          </p>
        ) : null}
        {transferMessage ? (
          <p
            role="status"
            className="mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200"
          >
            {transferMessage}
          </p>
        ) : null}
      </Panel>
    </div>
  );
}
