import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Check,
  Download,
  FolderOpen,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import { SettingRow } from '../../components/ui/SettingRow';
import {
  CURVE_KIND_LABELS,
  CURVE_KINDS,
  curveForKind,
  LINEAR_CURVE,
  type CurveKind,
} from '../../domain/curves';
import { buildProfileExportJson, MAX_IMPORT_BYTES } from '../../domain/profileTransfer';
import { downloadTextFile } from '../../lib/download';
import { useProfileStore } from '../../stores/profileStore';

const pressClass = 'transition duration-150 ease-out active:scale-[0.98] disabled:active:scale-100';
const primaryButtonClass = `inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand-strong px-4 py-2 text-sm font-semibold text-accent-contrast shadow-button hover:bg-brand-hover disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted ${pressClass}`;
const secondaryButtonClass = `inline-flex items-center justify-center gap-1.5 rounded-lg border border-line px-4 py-2 text-sm font-medium text-ink hover:border-line-strong hover:text-ink disabled:cursor-not-allowed disabled:border-line disabled:text-muted ${pressClass}`;
const dangerButtonClass = `inline-flex items-center justify-center gap-1.5 rounded-lg border border-danger/40 px-4 py-2 text-sm font-medium text-danger hover:border-danger hover:bg-danger/10 disabled:cursor-not-allowed disabled:border-line disabled:text-muted ${pressClass}`;
const rowButtonClass = `inline-flex items-center justify-center gap-1 rounded-md border border-line px-2.5 py-1.5 text-xs font-medium text-ink hover:border-line-strong hover:text-ink disabled:cursor-not-allowed disabled:border-line disabled:text-muted ${pressClass}`;
const rowDangerButtonClass = `inline-flex items-center justify-center gap-1 rounded-md border border-danger/40 px-2.5 py-1.5 text-xs font-medium text-danger hover:border-danger hover:bg-danger/10 disabled:cursor-not-allowed disabled:border-line disabled:text-muted ${pressClass}`;
const fieldClass =
  'w-48 rounded-lg border border-line bg-canvas px-3 py-1.5 text-sm text-ink transition-colors duration-150 placeholder:text-muted focus:border-brand focus:outline-none sm:w-52';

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
        eyebrow="Local / IndexedDB"
        title="Profiles"
        description="Save app-only trigger curves in this browser. Profiles stay in local IndexedDB and are never sent to the controller."
      />

      {error ? (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}
      {warning ? (
        <p
          role="status"
          className="mb-4 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn"
        >
          {warning}
        </p>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <Panel title="New profile" flush>
          <form onSubmit={(event) => void handleCreate(event)}>
            <SettingRow
              label={
                <label htmlFor="profile-name">Profile name</label>
              }
              icon={FolderOpen}
            >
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
            </SettingRow>
            <SettingRow
              label={
                <label htmlFor="profile-curve">Base curve</label>
              }
              description="Start from a preset or from the default custom points."
            >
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
            </SettingRow>
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <p className="max-w-xs text-xs leading-relaxed text-muted">
                Custom profiles start with three points. Apply the profile, then edit its points on
                the Trigger curves page. Valid edits save to the profile.
              </p>
              <button type="submit" className={primaryButtonClass}>
                <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                Create profile
              </button>
            </div>
          </form>
        </Panel>

        <Panel title="Local profiles" flush>
          {!loaded ? (
            <p role="status" className="px-4 py-3">
              Loading profiles...
            </p>
          ) : profiles.length === 0 ? (
            <p className="px-4 py-3 text-sm text-muted">
              No local profiles. Create one, or reset to the three seeded defaults.
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {profiles.map((profile) => {
                const isActive = profile.id === activeProfileId;
                const isRenaming = renamingId === profile.id;
                return (
                  <li
                    key={profile.id}
                    data-profile-name={profile.name}
                    className="px-4 py-2.5"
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
                          className="min-w-0 flex-1 rounded-md border border-line bg-canvas px-3 py-1.5 text-sm text-ink focus:border-brand focus:outline-none"
                          value={renameValue}
                          onChange={(event) => setRenameValue(event.target.value)}
                        />
                        <button type="submit" className={rowButtonClass}>
                          <Save aria-hidden="true" className="h-3.5 w-3.5" />
                          Save
                        </button>
                        <button
                          type="button"
                          className={rowButtonClass}
                          onClick={() => setRenamingId(null)}
                        >
                          <X aria-hidden="true" className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="break-words font-medium text-ink">{profile.name}</p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                            <span>{CURVE_KIND_LABELS[profile.curve.kind]}</span>
                            {isActive ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-brand/40 bg-brand/10 px-2 py-0.5 text-brand">
                                <Check aria-hidden="true" className="h-3 w-3" />
                                Active
                              </span>
                            ) : null}
                          </p>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            aria-label={`Apply profile ${profile.name}`}
                            className={rowButtonClass}
                            disabled={isActive}
                            onClick={() => apply(profile.id)}
                          >
                            <Check aria-hidden="true" className="h-3.5 w-3.5" />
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
                            <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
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
                            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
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

          <div className="border-t border-line px-4 py-3">
            {confirmingReset ? (
              <div className="space-y-3">
                <p className="text-sm text-ink">Replace all local profiles with the 3 defaults?</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className={dangerButtonClass}
                    onClick={() => void handleConfirmReset()}
                  >
                    <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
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
                <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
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
            <Download aria-hidden="true" className="h-3.5 w-3.5" />
            Export profiles
          </button>
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={importing || !loaded}
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload aria-hidden="true" className="h-3.5 w-3.5" />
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
        <p className="mt-3 text-xs text-muted">
          Export downloads a local JSON file with all profiles. Import checks the whole file first
          and never overwrites existing profiles: an imported profile with an existing ID gets a new
          ID. No network call is made. Maximum file size is 256 KB and the limit is 100 profiles per
          file.
        </p>
        {transferError ? (
          <p
            role="alert"
            className="mt-3 rounded-lg border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger"
          >
            {transferError}
          </p>
        ) : null}
        {transferMessage ? (
          <p
            role="status"
            className="mt-3 rounded-lg border border-ok/30 bg-ok/10 px-3 py-2 text-sm text-ok"
          >
            {transferMessage}
          </p>
        ) : null}
      </Panel>
    </div>
  );
}
