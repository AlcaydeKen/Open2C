import { ControllerDiagram } from '../../components/ui/ControllerDiagram';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import { BUTTON_IDS, BUTTON_LABELS, type ButtonId } from '../../domain/input';
import {
  applyRemapChoice,
  getRemapTarget,
  isIdentityRemap,
  remapPressedButtons,
  resetRemap,
} from '../../domain/remap';
import type { RemapEntry } from '../../domain/schemas';
import { useInputStore } from '../../stores/inputStore';
import { useProfileStore } from '../../stores/profileStore';

const secondaryButtonClass =
  'rounded-lg border border-line px-4 py-2.5 text-sm font-medium text-ink transition duration-150 ease-out hover:border-line-strong hover:text-ink active:scale-[0.98] disabled:cursor-not-allowed disabled:border-line disabled:text-muted disabled:active:scale-100';
const selectClass =
  'w-full rounded-md border border-line bg-canvas px-2 py-1.5 text-sm text-ink transition-colors duration-150 focus:border-brand focus:outline-none disabled:cursor-not-allowed disabled:border-line disabled:text-muted';

export function RemapPage() {
  const snapshot = useInputStore((state) => state.snapshot);
  const profiles = useProfileStore((state) => state.profiles);
  const activeProfileId = useProfileStore((state) => state.activeProfileId);
  const setRemap = useProfileStore((state) => state.setRemap);
  const error = useProfileStore((state) => state.error);

  const activeProfile = activeProfileId
    ? profiles.find((profile) => profile.id === activeProfileId)
    : undefined;
  const remap: RemapEntry[] = activeProfile?.remap ?? [];
  const mappedButtons = remapPressedButtons(snapshot.buttons, remap);
  const pressedPhysical = BUTTON_IDS.filter((id) => snapshot.buttons[id]);
  const editorDisabled = !activeProfile;

  function handleChange(from: ButtonId, to: ButtonId) {
    void setRemap(applyRemapChoice(remap, from, to));
  }

  return (
    <div>
      <PageHeader
        eyebrow="App-only / Preview"
        title="Button remap"
        description="Preview how a button remap changes pressed buttons in this app. The controller and other pages keep physical input."
      />

      <p className="mb-4 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm text-warn">
        App-only remap preview. Stock v1.09 firmware cannot be remapped from the browser.
      </p>

      {error ? (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}

      <Panel title="Live preview">
        <p className="text-sm text-muted">
          Active profile:{' '}
          <span data-active-profile={activeProfile?.name ?? ''} className="font-medium text-ink">
            {activeProfile?.name ?? 'None'}
          </span>
        </p>
        {!snapshot.connected ? (
          <p role="status" className="mt-2 text-sm text-muted">
            No gamepad detected. Connect the controller and press a button to see the mapped output.
          </p>
        ) : null}

        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <div>
            <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">
              Physical buttons
            </h3>
            <ControllerDiagram
              buttons={snapshot.buttons}
              mode="physical"
              className="rounded-xl border border-line/70 bg-canvas/30 p-2"
            />
          </div>
          <div>
            <h3 className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">
              Mapped output
            </h3>
            <ControllerDiagram
              buttons={mappedButtons}
              mode="mapped"
              className="rounded-xl border border-line/70 bg-canvas/30 p-2"
            />
          </div>
        </div>

        <div className="mt-5 border-t border-line pt-4">
          <h3 className="text-xs font-medium tracking-wide text-muted uppercase">
            Active mappings
          </h3>
          {pressedPhysical.length === 0 ? (
            <p data-remap-readout className="mt-2 text-sm text-muted">
              No buttons pressed.
            </p>
          ) : (
            <ul data-remap-readout className="mt-2 space-y-1 font-mono text-sm text-ink">
              {pressedPhysical.map((id) => (
                <li key={id}>
                  Physical {BUTTON_LABELS[id]} -&gt; {BUTTON_LABELS[getRemapTarget(remap, id)]}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Panel>

      <Panel title="Remap editor" className="mt-4">
        {editorDisabled ? (
          <p className="mb-3 rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-sm text-warn">
            Apply a profile on the Profiles page first to edit a remap. The preview uses identity
            mapping until then.
          </p>
        ) : null}
        <ul className="grid gap-2 sm:grid-cols-2">
          {BUTTON_IDS.map((id) => (
            <li key={id} className="flex items-center gap-2">
              <label htmlFor={`remap-${id}`} className="w-24 shrink-0 text-xs font-medium text-ink">
                Map {BUTTON_LABELS[id]} to
              </label>
              <select
                id={`remap-${id}`}
                className={selectClass}
                disabled={editorDisabled}
                value={getRemapTarget(remap, id)}
                onChange={(event) => handleChange(id, event.target.value as ButtonId)}
              >
                {BUTTON_IDS.map((target) => (
                  <option key={target} value={target}>
                    {BUTTON_LABELS[target]}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
        <div className="mt-4">
          <button
            type="button"
            className={secondaryButtonClass}
            disabled={editorDisabled || isIdentityRemap(remap)}
            onClick={() => void setRemap(resetRemap())}
          >
            Reset remap
          </button>
        </div>
        <p className="mt-3 text-xs text-muted">
          Choosing a target button that another source uses swaps the two mappings. Choosing the
          same button removes the mapping. Changes save to the active profile and stay app-only.
        </p>
      </Panel>
    </div>
  );
}
