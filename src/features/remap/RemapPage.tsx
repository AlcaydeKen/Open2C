import type { ReactNode } from 'react';
import { PageHeader } from '../../components/ui/PageHeader';
import { Panel } from '../../components/ui/Panel';
import {
  BUTTON_IDS,
  BUTTON_LABELS,
  type ButtonId,
  type ButtonState,
} from '../../domain/input';
import {
  applyRemapChoice,
  getRemapTarget,
  isIdentityRemap,
  remapPressedButtons,
  resetRemap,
} from '../../domain/remap';
import type { RemapEntry } from '../../domain/schemas';
import { cx } from '../../lib/utils';
import { useInputStore } from '../../stores/inputStore';
import { useProfileStore } from '../../stores/profileStore';

const secondaryButtonClass =
  'rounded-lg border border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-200 transition-colors hover:border-slate-500 hover:text-slate-50 disabled:cursor-not-allowed disabled:border-slate-800 disabled:text-slate-500';
const selectClass =
  'w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-sm text-slate-100 focus:border-teal-400 focus:outline-none disabled:cursor-not-allowed disabled:border-slate-800 disabled:text-slate-500';

interface LayoutChipProps {
  id: ButtonId;
  active: boolean;
  mode: 'physical' | 'mapped';
}

function LayoutChip({ id, active, mode }: LayoutChipProps) {
  const label = BUTTON_LABELS[id];
  const activeWord = mode === 'physical' ? 'pressed' : 'mapped output active';
  return (
    <span
      role="img"
      aria-label={`${label}: ${active ? activeWord : 'inactive'}`}
      data-physical-button={mode === 'physical' ? id : undefined}
      data-output-button={mode === 'mapped' ? id : undefined}
      data-active={active ? 'true' : 'false'}
      className={cx(
        'flex min-h-11 min-w-0 flex-col items-center justify-center rounded-lg border px-2 py-1.5 text-center transition-colors',
        active
          ? mode === 'physical'
            ? 'border-teal-400 bg-teal-500/20 text-teal-200'
            : 'border-sky-400 bg-sky-500/20 text-sky-200'
          : 'border-slate-800 bg-slate-950/40 text-slate-400',
      )}
    >
      <span className="text-sm font-medium">{label}</span>
      <span className="text-[11px] leading-tight">
        {active ? (mode === 'physical' ? 'Pressed' : 'Mapped') : 'Idle'}
      </span>
    </span>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section>
      <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">
        {title}
      </h3>
      {children}
    </section>
  );
}

function ButtonLayout({
  buttons,
  mode,
}: {
  buttons: ButtonState;
  mode: 'physical' | 'mapped';
}) {
  const chip = (id: ButtonId, extraClass?: string) => (
    <div className={extraClass}>
      <LayoutChip id={id} active={buttons[id]} mode={mode} />
    </div>
  );
  return (
    <div className="space-y-4">
      <Section title="Shoulders">
        <div className="grid grid-cols-2 gap-2">
          {chip('lb')}
          {chip('rb')}
        </div>
      </Section>
      <div className="grid gap-4 sm:grid-cols-2">
        <Section title="Face buttons">
          <div className="mx-auto grid w-fit grid-cols-3 grid-rows-3 gap-1.5">
            {chip('y', 'col-start-2 row-start-1 w-16')}
            {chip('x', 'col-start-1 row-start-2 w-16')}
            <div aria-hidden="true" />
            {chip('b', 'col-start-3 row-start-2 w-16')}
            {chip('a', 'col-start-2 row-start-3 w-16')}
          </div>
        </Section>
        <Section title="D-pad">
          <div className="mx-auto grid w-fit grid-cols-3 grid-rows-3 gap-1.5">
            {chip('up', 'col-start-2 row-start-1 w-16')}
            {chip('left', 'col-start-1 row-start-2 w-16')}
            <div aria-hidden="true" />
            {chip('right', 'col-start-3 row-start-2 w-16')}
            {chip('down', 'col-start-2 row-start-3 w-16')}
          </div>
        </Section>
      </div>
      <Section title="Center">
        <div className="grid grid-cols-3 gap-2">
          {chip('view')}
          {chip('guide')}
          {chip('start')}
        </div>
      </Section>
      <Section title="Stick clicks">
        <div className="grid grid-cols-2 gap-2">
          {chip('l3')}
          {chip('r3')}
        </div>
      </Section>
    </div>
  );
}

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
        title="Button remap"
        description="Preview how a button remap changes pressed buttons in this app. The controller and other pages keep physical input."
      />

      <p className="mb-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
        App-only remap preview. Stock v1.09 firmware cannot be remapped from the browser.
      </p>

      {error ? (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          {error}
        </p>
      ) : null}

      <Panel title="Live preview">
        <p className="text-sm text-slate-400">
          Active profile:{' '}
          <span data-active-profile={activeProfile?.name ?? ''} className="font-medium text-slate-100">
            {activeProfile?.name ?? 'None'}
          </span>
        </p>
        {!snapshot.connected ? (
          <p role="status" className="mt-2 text-sm text-slate-400">
            No gamepad detected. Connect the controller and press a button to see the mapped
            output.
          </p>
        ) : null}

        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <div>
            <h3 className="mb-3 text-sm font-semibold text-slate-100">Physical buttons</h3>
            <ButtonLayout buttons={snapshot.buttons} mode="physical" />
          </div>
          <div>
            <h3 className="mb-3 text-sm font-semibold text-slate-100">Mapped output</h3>
            <ButtonLayout buttons={mappedButtons} mode="mapped" />
          </div>
        </div>

        <div className="mt-5 border-t border-slate-800 pt-4">
          <h3 className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Active mappings
          </h3>
          {pressedPhysical.length === 0 ? (
            <p data-remap-readout className="mt-2 text-sm text-slate-400">
              No buttons pressed.
            </p>
          ) : (
            <ul data-remap-readout className="mt-2 space-y-1 text-sm text-slate-200">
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
          <p className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
            Apply a profile on the Profiles page first to edit a remap. The preview uses identity
            mapping until then.
          </p>
        ) : null}
        <ul className="grid gap-2 sm:grid-cols-2">
          {BUTTON_IDS.map((id) => (
            <li key={id} className="flex items-center gap-2">
              <label
                htmlFor={`remap-${id}`}
                className="w-24 shrink-0 text-xs font-medium text-slate-300"
              >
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
        <p className="mt-3 text-xs text-slate-500">
          Choosing a target button that another source uses swaps the two mappings. Choosing the
          same button removes the mapping. Changes save to the active profile and stay app-only.
        </p>
      </Panel>
    </div>
  );
}
