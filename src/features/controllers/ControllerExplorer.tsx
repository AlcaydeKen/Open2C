import { useMemo, useState } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { PlugZap, Search, ShieldCheck } from 'lucide-react';
import { getCatalogEntries, type ControllerCatalogEntry } from '../../device/drivers/catalog';
import type { CapabilityTier } from '../../device/drivers/types';
import { TIER_LABELS } from '../../device/drivers/types';
import { cx } from '../../lib/utils';
import { useConnectionStore } from '../../stores/connectionStore';
import { useManifestsStore } from '../../stores/manifestsStore';
import { ManifestPanel } from '../onboard/ManifestPanel';

const primaryButtonClass =
  'inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand-strong px-4 py-2 text-sm font-semibold text-accent-contrast shadow-button transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-elevated disabled:text-muted disabled:shadow-none disabled:active:scale-100';

const FILTERS: { value: 'all' | CapabilityTier; label: string }[] = [
  { value: 'all', label: 'All drivers' },
  { value: 'onboard-read-write', label: TIER_LABELS['onboard-read-write'] },
  { value: 'vendor-read-only', label: TIER_LABELS['vendor-read-only'] },
  { value: 'universal-gamepad', label: TIER_LABELS['universal-gamepad'] },
];

const tabTriggerClass =
  'inline-flex min-h-8 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-muted transition-colors duration-150 hover:text-ink data-[state=active]:bg-brand-strong data-[state=active]:text-accent-contrast';

function evidenceClass(evidence: ControllerCatalogEntry['evidence']): string {
  if (evidence === 'Hardware verified') {
    return 'border-ok/30 bg-ok/10 text-ok';
  }
  if (evidence === 'Protocol reference — capture pending') {
    return 'border-warn/30 bg-warn/10 text-warn';
  }
  return 'border-line bg-canvas/60 text-muted';
}

function DetailList({ title, items }: { title: string; items: readonly string[] }) {
  return (
    <div>
      <h3 className="text-xs font-semibold tracking-wide text-muted uppercase">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-1.5 text-sm text-muted">None.</p>
      ) : (
        <ul className="mt-1.5 space-y-1.5 text-sm text-ink">
          {items.map((item) => (
            <li key={item} className="flex items-start gap-2">
              <span aria-hidden="true" className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ControllerExplorer() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | CapabilityTier>('all');
  const connectedDriverId = useConnectionStore((state) => state.device?.driverId ?? null);
  const status = useConnectionStore((state) => state.status);
  const requestAndConnect = useConnectionStore((state) => state.requestAndConnect);
  const customManifests = useManifestsStore((state) => state.custom);
  const catalog = useMemo(() => getCatalogEntries(customManifests), [customManifests]);
  const [selectedId, setSelectedId] = useState<string>(catalog[0]?.driverId ?? '');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return catalog.filter((entry) => {
      if (filter !== 'all' && entry.tier !== filter) {
        return false;
      }
      if (!needle) {
        return true;
      }
      const haystack = [
        entry.name,
        entry.driverId,
        ...entry.vidPids,
        ...entry.connectionModes,
        entry.tierLabel,
        entry.evidence,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [catalog, filter, query]);

  const selected =
    filtered.find((entry) => entry.driverId === selectedId) ??
    filtered[0] ??
    catalog.find((entry) => entry.driverId === selectedId) ??
    catalog[0];

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface p-4 shadow-panel">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-[220px] flex-1">
            <span className="mb-1.5 block text-xs font-semibold tracking-wide text-muted uppercase">
              Search controllers
            </span>
            <span className="relative block">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Name, VID:PID, mode, or capability"
                className="h-10 w-full rounded-xl border border-line bg-canvas/70 pr-3 pl-9 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none"
              />
            </span>
          </label>
          <div
            role="radiogroup"
            aria-label="Filter by capability"
            className="inline-flex flex-wrap gap-0.5 rounded-xl border border-line bg-canvas/70 p-0.5"
          >
            {FILTERS.map((option) => (
              <label
                key={option.value}
                className={cx(
                  'relative inline-flex min-h-8 cursor-pointer items-center rounded-[10px] px-2.5 py-1 text-xs font-semibold transition-colors duration-150',
                  filter === option.value
                    ? 'bg-brand-strong text-accent-contrast'
                    : 'text-muted hover:bg-elevated/70 hover:text-ink',
                )}
              >
                <input
                  type="radio"
                  name="controller-tier-filter"
                  value={option.value}
                  checked={filter === option.value}
                  onChange={() => setFilter(option.value)}
                  className="absolute inset-0 cursor-pointer opacity-0"
                />
                {option.label}
              </label>
            ))}
          </div>
        </div>
        <p className="mt-3 text-xs text-muted">
          Catalog data only. No network calls and no hardware required. Live data appears only after a
          controller connects.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.2fr)]">
        <div>
          {filtered.length === 0 ? (
            <p className="rounded-2xl border border-line bg-surface p-5 text-sm text-muted">
              No controllers match this search.
            </p>
          ) : (
            <ul className="grid gap-3">
              {filtered.map((entry) => {
                const active = entry.driverId === selected?.driverId;
                const connected = entry.driverId === connectedDriverId;
                return (
                  <li key={entry.driverId}>
                    <button
                      type="button"
                      aria-pressed={active}
                      data-catalog-driver={entry.driverId}
                      onClick={() => setSelectedId(entry.driverId)}
                      className={cx(
                        'w-full rounded-2xl border p-4 text-left transition-colors duration-150',
                        active
                          ? 'border-brand/40 bg-surface shadow-brand'
                          : 'border-line bg-surface hover:border-line-strong',
                      )}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-bold tracking-tight text-ink">{entry.name}</p>
                          <p className="mt-1 font-mono text-[11px] text-brand tabular-nums">
                            {entry.vidPids.join(' · ')}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {connected ? (
                            <span className="rounded-full border border-ok/30 bg-ok/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-ok uppercase">
                              Connected
                            </span>
                          ) : null}
                          {entry.origin === 'custom' ? (
                            <span className="rounded-full border border-warn/30 bg-warn/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-warn uppercase">
                              Custom (unverified)
                            </span>
                          ) : null}
                          <span
                            className={cx(
                              'rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase',
                              evidenceClass(entry.evidence),
                            )}
                          >
                            {entry.evidence}
                          </span>
                        </div>
                      </div>
                      <p className="mt-2 text-xs text-muted">{entry.tierLabel}</p>
                      <p className="mt-1 text-xs text-muted">
                        {entry.connectionModes.join(' · ')}
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {selected ? (
          <section className="overflow-hidden rounded-2xl border border-line bg-surface shadow-panel">
            <div className="border-b border-line p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-mono text-[11px] font-semibold tracking-[0.16em] text-brand uppercase">
                    {selected.driverId}
                  </p>
                  <h2 className="mt-1 text-xl font-bold tracking-[-0.02em] text-ink">
                    {selected.name}
                  </h2>
                  <p className="mt-1 font-mono text-xs text-muted tabular-nums">
                    {selected.vidPids.join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  className={primaryButtonClass}
                  disabled={status === 'requesting' || status === 'connecting'}
                  onClick={() => void requestAndConnect()}
                >
                  <PlugZap aria-hidden="true" className="h-4 w-4" />
                  {status === 'requesting' || status === 'connecting' ? 'Connecting...' : 'Connect'}
                </button>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full border border-brand/25 bg-brand/10 px-2.5 py-1 font-semibold text-brand">
                  {selected.tierLabel}
                </span>
                <span
                  className={cx(
                    'rounded-full border px-2.5 py-1 font-semibold',
                    evidenceClass(selected.evidence),
                  )}
                >
                  {selected.evidence}
                </span>
              </div>
            </div>

            <Tabs.Root defaultValue="overview" className="p-4">
              <Tabs.List
                aria-label="Controller details"
                className="inline-flex flex-wrap gap-0.5 rounded-xl border border-line bg-canvas/60 p-0.5"
              >
                <Tabs.Trigger value="overview" className={tabTriggerClass}>
                  Overview
                </Tabs.Trigger>
                <Tabs.Trigger value="capabilities" className={tabTriggerClass}>
                  Capabilities
                </Tabs.Trigger>
                <Tabs.Trigger value="protocol" className={tabTriggerClass}>
                  Protocol
                </Tabs.Trigger>
                <Tabs.Trigger value="safety" className={tabTriggerClass}>
                  Safety
                </Tabs.Trigger>
              </Tabs.List>

              <Tabs.Content value="overview" className="space-y-4 pt-4">
                <p className="text-sm leading-relaxed text-ink">{selected.protocolSummary}</p>
                <DetailList title="Connection modes" items={selected.connectionModes} />
                <DetailList title="Limitations" items={selected.limitations} />
              </Tabs.Content>

              <Tabs.Content value="capabilities" className="space-y-4 pt-4">
                <DetailList title="Telemetry" items={selected.telemetry} />
                <DetailList title="Preview" items={selected.preview} />
                <DetailList title="Onboard writes" items={selected.write} />
              </Tabs.Content>

              <Tabs.Content value="protocol" className="space-y-4 pt-4">
                <DetailList title="Reports" items={selected.reports} />
                <DetailList title="Commands" items={selected.commands} />
              </Tabs.Content>

              <Tabs.Content value="safety" className="space-y-4 pt-4">
                <p className="flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 px-3 py-2.5 text-sm text-warn">
                  <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
                  Guarded writes need a verified driver, a saved and re-verified backup, an explicit
                  confirmation, and a matching read-back.
                </p>
                <DetailList title="Safety notes" items={selected.safety} />
              </Tabs.Content>
            </Tabs.Root>
          </section>
        ) : null}
      </div>

      <div className="mt-4">
        <ManifestPanel />
      </div>
    </div>
  );
}
