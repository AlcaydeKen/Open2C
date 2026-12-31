import type { MouseEvent } from 'react';
import {
  ArrowRight,
  Database,
  Gamepad2,
  GitBranch,
  Layers,
  Lock,
  Radar,
  ShieldCheck,
  Sparkles,
  Spline,
  Usb,
} from 'lucide-react';
import { Open2CLogo } from '../../components/ui/Open2CLogo';
import { StockLimitNotice } from '../../components/ui/StockLimitNotice';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import type { Theme } from '../../lib/theme';
import { cx } from '../../lib/utils';
import { LiveStudioPreview } from './LiveStudioPreview';

const GITHUB_URL = 'https://github.com/AlcaydeKen/Open2C';

const primaryCtaClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-strong px-5 py-2.5 text-sm font-semibold text-accent-contrast shadow-cta transition duration-150 ease-out hover:bg-brand-hover active:scale-[0.98]';

const secondaryCtaClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-surface/70 px-5 py-2.5 text-sm font-semibold text-ink transition duration-150 ease-out hover:border-line-strong active:scale-[0.98]';

const NAV_LINKS = [
  { id: 'features', label: 'Features' },
  { id: 'supported-hardware', label: 'Supported Hardware' },
  { id: 'privacy', label: 'Privacy' },
] as const;

const HARDWARE_CARDS = [
  {
    name: '8BitDo Ultimate 2C',
    code: '2DC8:310A',
    badge: 'Active v1',
    active: true,
    icon: Gamepad2,
    description:
      'WebHID handshake, read-only probes, live Gamepad input, trigger curves, and local profiles.',
    points: ['Wired USB · stock v1.09', 'Identify + c1 probes', 'Hall-effect trigger telemetry'],
  },
  {
    name: 'Generic XInput / Gamepad',
    code: 'Gamepad API · standard mapping',
    badge: 'Universal fallback',
    active: false,
    icon: Usb,
    description:
      'Any Gamepad API controller works for live input, analyzers, macros, and health checks. WebHID vendor probes stay limited to registered drivers.',
    points: ['No WebHID probes', 'Live input, macros, and health', 'Curves stay app-only'],
  },
  {
    name: 'Modular protocol slots',
    code: 'Ultimate 2 Wireless / future controllers',
    badge: 'Planned',
    active: false,
    icon: Layers,
    description:
      'The protocol layer, device switcher, and hardware stage are ready for new models and connection modes.',
    points: ['Ultimate 2 Wireless · planned', 'Future controllers · planned', 'Same local-first studio'],
  },
] as const;

const FEATURE_CARDS = [
  {
    title: 'Direct WebHID handshake',
    icon: Usb,
    span: 'md:col-span-4',
    description:
      'Select the controller once. Open2C opens a read-only WebHID session, reads device identity, and sends only the approved identify and c1 probes.',
    detail: (
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <code className="rounded-lg border border-line bg-canvas/70 px-2.5 py-1 font-mono text-[11px] text-ink tabular-nums">
          81 05 00 21 01
        </code>
        <code className="rounded-lg border border-line bg-canvas/70 px-2.5 py-1 font-mono text-[11px] text-ink tabular-nums">
          81 05 c1 00
        </code>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-ok/30 bg-ok/10 px-2.5 py-1 text-[11px] font-semibold text-ok">
          <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
          No config writes
        </span>
      </div>
    ),
  },
  {
    title: 'Trigger curve simulator',
    icon: Spline,
    span: 'md:col-span-2',
    description:
      'Shape L2 and R2 response with presets or custom points. Compare raw input with mapped output live. Curves stay app-only.',
    detail: (
      <p className="mt-5 font-mono text-[11px] text-muted tabular-nums">
        raw 0–100% → mapped 0–100%
      </p>
    ),
  },
  {
    title: 'Stick circularity & polling analyzer',
    icon: Radar,
    span: 'md:col-span-2',
    description:
      'Trace outer-edge reach, check sector coverage, and measure polling intervals and jitter on live input.',
    detail: (
      <p className="mt-5 font-mono text-[11px] text-muted tabular-nums">
        12 sectors · Hz · ms jitter
      </p>
    ),
  },
  {
    title: '100% local IndexedDB profiles',
    icon: Database,
    span: 'md:col-span-4',
    description:
      'Save curves, remap previews, and app-only macro timelines in local IndexedDB. Import and export profile JSON by hand. Profiles never go to a server or to the controller.',
    detail: (
      <div className="mt-5 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-muted">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas/70 px-2.5 py-1">
          <Lock aria-hidden="true" className="h-3.5 w-3.5 text-brand" />
          No account
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas/70 px-2.5 py-1">
          <Database aria-hidden="true" className="h-3.5 w-3.5 text-brand" />
          Local only
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-canvas/70 px-2.5 py-1">
          <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 text-brand" />
          Strict CSP
        </span>
      </div>
    ),
  },
] as const;

function scrollToSection(id: string) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    event.preventDefault();
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
}

interface LandingPageProps {
  theme: Theme;
  onToggleTheme: () => void;
}

export function LandingPage({ theme, onToggleTheme }: LandingPageProps) {
  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <a href="#/" aria-label="Open2C home" className="rounded-xl">
            <Open2CLogo />
          </a>

          <nav aria-label="Landing" className="hidden items-center gap-1 md:flex">
            {NAV_LINKS.map((link) => (
              <a
                key={link.id}
                href={`#${link.id}`}
                onClick={scrollToSection(link.id)}
                className="rounded-lg px-3 py-2 text-sm font-medium text-muted transition-colors duration-150 hover:bg-elevated/60 hover:text-ink"
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} compact />
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              aria-label="GitHub"
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface/70 px-3 text-sm font-medium text-muted transition-colors duration-150 hover:border-line-strong hover:text-ink"
            >
              <GitBranch aria-hidden="true" className="h-[18px] w-[18px]" />
              <span className="hidden sm:inline">GitHub</span>
            </a>
            <a href="#/connection" className={cx(primaryCtaClass, 'min-h-10 px-4 py-2')}>
              Launch Driver
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </a>
          </div>
        </div>
      </header>

      <main>
        <section className="landing-hero relative overflow-hidden">
          <div
            aria-hidden="true"
            className="landing-grid pointer-events-none absolute inset-0 -z-10"
          />
          <div className="mx-auto grid max-w-6xl gap-10 px-4 pt-14 pb-12 sm:px-6 lg:grid-cols-[1.02fr_1fr] lg:items-center lg:gap-12 lg:px-8 lg:pt-20 lg:pb-16">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand/10 px-3 py-1 font-mono text-[11px] font-semibold tracking-wide text-brand">
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
                Open controller platform · v1.0
              </p>
              <h1 className="mt-5 text-4xl leading-[1.03] font-bold tracking-[-0.035em] text-balance text-ink sm:text-5xl lg:text-[3.55rem]">
                Browser-native diagnostics <span className="text-brand">&amp;</span> curve studio for
                modern controllers.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-muted sm:text-lg">
                Read controller identity, live input, and trigger response instantly with WebHID and
                the Gamepad API. No installs, no accounts, and zero background bloatware.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <a href="#/connection" className={primaryCtaClass}>
                  Launch Driver
                  <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </a>
                <a href={GITHUB_URL} target="_blank" rel="noreferrer" className={secondaryCtaClass}>
                  <GitBranch aria-hidden="true" className="h-[18px] w-[18px]" />
                  View on GitHub
                </a>
              </div>

              <dl className="mt-8 grid max-w-lg grid-cols-3 gap-3 border-t border-line pt-5">
                <div>
                  <dt className="font-mono text-sm font-semibold text-ink tabular-nums">
                    2DC8:310A
                  </dt>
                  <dd className="mt-1 text-xs text-muted">Flagship hardware</dd>
                </div>
                <div>
                  <dt className="font-mono text-sm font-semibold text-ink tabular-nums">2 probes</dt>
                  <dd className="mt-1 text-xs text-muted">Read-only WebHID</dd>
                </div>
                <div>
                  <dt className="font-mono text-sm font-semibold text-ink tabular-nums">0 bytes</dt>
                  <dd className="mt-1 text-xs text-muted">Sent to servers</dd>
                </div>
              </dl>
            </div>

            <div className="min-w-0">
              <LiveStudioPreview />
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-4 pb-2 sm:px-6 lg:px-8">
          <StockLimitNotice />
        </div>

        <section
          id="supported-hardware"
          className="scroll-mt-24 border-t border-line bg-surface/40"
        >
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-brand uppercase">
                Supported hardware
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-[-0.03em] text-ink sm:text-4xl">
                One browser studio. A modular controller platform.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-muted">
                The Ultimate 2C is our flagship supported device. The protocol layer, device
                switcher, and hardware stage are built to add new controllers without changing the
                workspace.
              </p>
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-3">
              {HARDWARE_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <article
                    key={card.name}
                    className={cx(
                      'flex flex-col rounded-2xl border bg-surface p-5 transition-colors duration-150',
                      card.active
                        ? 'border-brand/40 shadow-brand'
                        : 'border-line hover:border-line-strong',
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span
                        className={cx(
                          'inline-flex h-10 w-10 items-center justify-center rounded-xl border',
                          card.active
                            ? 'border-brand/30 bg-brand/10 text-brand'
                            : 'border-line bg-canvas/70 text-muted',
                        )}
                      >
                        <Icon aria-hidden="true" className="h-[18px] w-[18px]" />
                      </span>
                      <span
                        className={cx(
                          'rounded-full px-2.5 py-1 text-[10px] font-semibold tracking-wide uppercase',
                          card.active
                            ? 'bg-brand-strong text-accent-contrast'
                            : 'border border-line bg-canvas/60 text-muted',
                        )}
                      >
                        {card.badge}
                      </span>
                    </div>
                    <h3 className="mt-4 text-lg font-bold tracking-[-0.02em] text-ink">
                      {card.name}
                    </h3>
                    <p className="mt-1 font-mono text-xs text-brand tabular-nums">{card.code}</p>
                    <p className="mt-3 text-sm leading-relaxed text-muted">{card.description}</p>
                    <ul className="mt-4 space-y-1.5 border-t border-line pt-3 text-xs text-muted">
                      {card.points.map((point) => (
                        <li key={point} className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className={cx(
                              'h-1.5 w-1.5 shrink-0 rounded-full',
                              card.active ? 'bg-brand' : 'bg-muted/50',
                            )}
                          />
                          {point}
                        </li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="features" className="scroll-mt-24 border-t border-line">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-brand uppercase">
                Studio capabilities
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-[-0.03em] text-ink sm:text-4xl">
                Everything you need to understand your controller.
              </h2>
              <p className="mt-3 text-base leading-relaxed text-muted">
                Built as a dense control studio, not a black box. Every readout is visible, local,
                and under your control.
              </p>
            </div>

            <div className="mt-8 grid gap-4 md:grid-cols-6">
              {FEATURE_CARDS.map((card) => {
                const Icon = card.icon;
                return (
                  <article
                    key={card.title}
                    className={cx(
                      'flex flex-col rounded-2xl border border-line bg-surface p-5 transition-colors duration-150 hover:border-line-strong sm:p-6',
                      card.span,
                    )}
                  >
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-brand/25 bg-brand/10 text-brand">
                      <Icon aria-hidden="true" className="h-[18px] w-[18px]" />
                    </span>
                    <h3 className="mt-4 text-lg font-bold tracking-[-0.02em] text-ink">
                      {card.title}
                    </h3>
                    <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">
                      {card.description}
                    </p>
                    {card.detail}
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section id="privacy" className="scroll-mt-24 border-t border-line bg-surface/40">
          <div className="mx-auto grid max-w-6xl gap-8 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1fr] lg:items-center lg:px-8 lg:py-20">
            <div>
              <p className="font-mono text-[11px] font-semibold tracking-[0.2em] text-brand uppercase">
                Privacy
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-[-0.03em] text-ink sm:text-4xl">
                Private by architecture.
              </h2>
              <p className="mt-3 max-w-lg text-base leading-relaxed text-muted">
                Open2C runs fully in your browser. There is no backend to trust, no analytics to
                disable, and no network connection in the production build.
              </p>
              <ul className="mt-5 space-y-2.5 text-sm text-ink">
                {[
                  'No account, no server, no telemetry.',
                  'Profiles stay in local IndexedDB on this device.',
                  'The theme choice is the only localStorage value.',
                  'A strict Content Security Policy blocks network connections.',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <ShieldCheck
                      aria-hidden="true"
                      className="mt-0.5 h-4 w-4 shrink-0 text-brand"
                    />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-line bg-surface p-5 shadow-panel">
              <div className="flex items-center gap-2 border-b border-line pb-3">
                <Lock aria-hidden="true" className="h-4 w-4 text-brand" />
                <p className="font-mono text-[11px] font-semibold tracking-wide text-muted uppercase">
                  Local session contract
                </p>
              </div>
              <dl className="divide-y divide-line font-mono text-xs tabular-nums">
                {[
                  ['connect-src', "'none'"],
                  ['object-src', "'none'"],
                  ['Profiles', 'IndexedDB · local'],
                  ['localStorage', 'open2c-theme only'],
                  ['Controller writes', '0 in v1'],
                ].map(([key, value]) => (
                  <div key={key} className="flex items-center justify-between gap-4 py-2.5">
                    <dt className="text-muted">{key}</dt>
                    <dd className="text-right text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line bg-surface/60">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <a href="#/" aria-label="Open2C home" className="self-start rounded-xl">
            <Open2CLogo size={28} />
          </a>
          <p className="text-xs leading-relaxed text-muted">
            Open2C v1.0 · Read-only diagnostics. Stock v1.09 firmware has no host settings channel.
          </p>
          <nav aria-label="Footer" className="flex flex-wrap items-center gap-4 text-xs font-medium">
            {NAV_LINKS.map((link) => (
              <a
                key={link.id}
                href={`#${link.id}`}
                onClick={scrollToSection(link.id)}
                className="text-muted transition-colors hover:text-ink"
              >
                {link.label}
              </a>
            ))}
            <a
              href={GITHUB_URL}
              target="_blank"
              rel="noreferrer"
              className="text-muted transition-colors hover:text-ink"
            >
              GitHub
            </a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
