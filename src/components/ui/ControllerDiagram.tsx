import { useId } from 'react';
import {
  BUTTON_LABELS,
  type ButtonId,
  type ButtonState,
  type StickPosition,
} from '../../domain/input';
import { cx } from '../../lib/utils';
import {
  CHASSIS_FINISH_LABELS,
  CHASSIS_FINISHES,
  useStageStore,
  type ChassisFinish,
} from '../../stores/stageStore';
import { SegmentedPills } from './SegmentedPills';

export type ControllerDiagramMode = 'tester' | 'physical' | 'mapped';

interface ControllerDiagramProps {
  buttons: ButtonState;
  mode: ControllerDiagramMode;
  sticks?: { left: StickPosition; right: StickPosition };
  triggers?: { left: number; right: number };
  connected?: boolean;
  className?: string;
  showFinishSwitcher?: boolean;
  /** Secondary stage view: keeps visuals and live highlights but avoids duplicate test labels. */
  stage?: boolean;
}

interface Point {
  x: number;
  y: number;
}

interface GradientIds {
  body: string;
  grip: string;
  face: string;
  glow: string;
  stickBase: string;
  stickKnob: string;
  trigger: string;
}

const VIEW_WIDTH = 640;
const VIEW_HEIGHT = 360;

const FACE_POSITIONS: Record<'y' | 'x' | 'b' | 'a', Point> = {
  y: { x: 490, y: 98 },
  x: { x: 446, y: 140 },
  b: { x: 534, y: 140 },
  a: { x: 490, y: 182 },
};

const DPAD_POSITIONS: Record<'up' | 'left' | 'right' | 'down', Point> = {
  up: { x: 150, y: 98 },
  left: { x: 106, y: 140 },
  right: { x: 194, y: 140 },
  down: { x: 150, y: 182 },
};

const CENTER_POSITIONS: Record<'view' | 'guide' | 'start', Point> = {
  view: { x: 262, y: 108 },
  guide: { x: 320, y: 96 },
  start: { x: 378, y: 108 },
};

const SHOULDER_POSITIONS: Record<'lb' | 'rb', Point> = {
  lb: { x: 160, y: 42 },
  rb: { x: 480, y: 42 },
};

const CLICK_POSITIONS: Record<'l3' | 'r3', Point> = {
  l3: { x: 262, y: 272 },
  r3: { x: 378, y: 272 },
};

const FINISH_OPTIONS = CHASSIS_FINISHES.map((value) => ({
  value,
  label: CHASSIS_FINISH_LABELS[value],
}));

const STICK_CENTERS = {
  left: { x: 160, y: 252 },
  right: { x: 480, y: 252 },
} as const;
const STICK_BASE_RADIUS = 40;
const STICK_KNOB_RADIUS = 15;
const STICK_TRAVEL = 16;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

function ariaLabel(id: ButtonId, mode: ControllerDiagramMode, active: boolean): string {
  const label = BUTTON_LABELS[id];
  if (mode === 'tester') {
    return `${label}: ${active ? 'pressed' : 'released'}`;
  }
  if (mode === 'physical') {
    return `${label}: ${active ? 'pressed' : 'inactive'}`;
  }
  return `${label}: ${active ? 'mapped output active' : 'inactive'}`;
}

function colors(mode: ControllerDiagramMode, active: boolean) {
  if (!active) {
    return {
      fill: 'var(--controller-button-fill)',
      stroke: 'var(--controller-button-stroke)',
      text: 'var(--controller-button-text)',
      status: 'var(--controller-button-status)',
    };
  }
  if (mode === 'mapped') {
    return {
      fill: 'var(--controller-button-mapped-fill)',
      stroke: 'var(--controller-button-mapped-stroke)',
      text: 'var(--controller-button-mapped-text)',
      status: 'var(--controller-button-mapped-status)',
    };
  }
  return {
    fill: 'var(--controller-button-active-fill)',
    stroke: 'var(--controller-button-active-stroke)',
    text: 'var(--controller-button-active-text)',
    status: 'var(--controller-button-active-status)',
  };
}

interface DiagramButtonProps {
  id: ButtonId;
  x: number;
  y: number;
  variant: 'circle' | 'rect';
  radius?: number;
  width?: number;
  height?: number;
  fontSize: number;
  showStatus?: boolean;
  active: boolean;
  mode: ControllerDiagramMode;
  stage?: boolean;
}

function DiagramButton({
  id,
  x,
  y,
  variant,
  radius = 20,
  width = 36,
  height = 36,
  fontSize,
  showStatus = false,
  active,
  mode,
  stage = false,
}: DiagramButtonProps) {
  const label = BUTTON_LABELS[id];
  const tone = colors(mode, active);
  const status = active ? (mode === 'mapped' ? 'Mapped' : 'Pressed') : null;
  const statusSize = Math.max(7, fontSize * 0.55);
  const shapeClass = 'transition-[fill,stroke] duration-150 ease-out';
  return (
    <g
      role="img"
      aria-label={`${stage ? 'Stage ' : ''}${ariaLabel(id, mode, active)}`}
      data-active={active ? 'true' : 'false'}
      data-physical-button={!stage && mode === 'physical' ? id : undefined}
      data-output-button={!stage && mode === 'mapped' ? id : undefined}
      className="controller-part"
      style={{
        transform: active ? 'scale(1.08)' : undefined,
        transformOrigin: `${x}px ${y}px`,
        transition: 'transform 150ms ease-out',
      }}
    >
      {variant === 'circle' ? (
        <>
          <circle
            cx={x}
            cy={y}
            r={radius + 3}
            fill="var(--controller-button-shadow)"
            opacity="0.55"
            className={shapeClass}
          />
          <circle
            cx={x}
            cy={y}
            r={radius}
            fill={tone.fill}
            stroke={tone.stroke}
            strokeWidth={active ? 2 : 1.5}
            className={shapeClass}
          />
        </>
      ) : (
        <>
          <rect
            x={x - width / 2 - 2}
            y={y - height / 2 - 2}
            width={width + 4}
            height={height + 4}
            rx={11}
            fill="var(--controller-button-shadow)"
            opacity="0.55"
            className={shapeClass}
          />
          <rect
            x={x - width / 2}
            y={y - height / 2}
            width={width}
            height={height}
            rx={9}
            fill={tone.fill}
            stroke={tone.stroke}
            strokeWidth={active ? 2 : 1.5}
            className={shapeClass}
          />
        </>
      )}
      <text
        x={x}
        y={showStatus && status ? y - 3 : y}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={fontSize}
        fontWeight={600}
        fill={tone.text}
        className={shapeClass}
      >
        {label}
      </text>
      {showStatus && status ? (
        <text
          x={x}
          y={y + statusSize + 1.5}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={statusSize}
          fill={tone.status}
          className={shapeClass}
        >
          {status}
        </text>
      ) : null}
    </g>
  );
}

function TriggerCap({
  label,
  side,
  centerX,
  value,
  connected,
  stage = false,
}: {
  label: 'L2' | 'R2';
  side: 'left' | 'right';
  centerX: number;
  value: number;
  connected: boolean;
  stage?: boolean;
}) {
  const active = value > 0.05;
  const path =
    side === 'left'
      ? 'M 102 32 C 102 14 114 4 132 4 H 188 C 206 4 218 14 218 32 L 206 52 H 114 Z'
      : 'M 422 32 C 422 14 434 4 452 4 H 508 C 526 4 538 14 538 32 L 526 52 H 434 Z';
  return (
    <g
      role="img"
      aria-label={`${stage ? 'Stage ' : ''}${label} trigger: ${Math.round(value * 100)}% pressed`}
      data-trigger={stage ? undefined : label.toLowerCase()}
      data-active={active ? 'true' : 'false'}
      className="controller-part"
    >
      <path
        d={path}
        fill="var(--chassis-body-bottom)"
        stroke={connected || active ? 'var(--chassis-accent)' : 'var(--chassis-stroke-soft)'}
        strokeOpacity={connected || active ? 0.75 : 1}
        strokeWidth="1.5"
        className="transition-[stroke,stroke-opacity] duration-300"
      />
      <path
        d={path}
        fill="var(--chassis-trigger-top)"
        opacity={0.14 + value * 0.62}
        className="transition-opacity duration-150"
      />
      <text
        x={centerX}
        y={11.5}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="8.5"
        fontWeight={600}
        fill="var(--text-secondary)"
      >
        {label}
      </text>
      <rect
        x={centerX - 24}
        y={17.5}
        width="48"
        height="3"
        rx="1.5"
        fill="var(--chassis-stroke-soft)"
      />
      {value > 0 ? (
        <rect
          x={centerX - 24}
          y={17.5}
          width={48 * value}
          height="3"
          rx="1.5"
          fill="var(--chassis-accent)"
          className="transition-[width] duration-100"
        />
      ) : null}
    </g>
  );
}

function ExtraBumper({
  label,
  centerX,
  connected,
  stage = false,
}: {
  label: 'L4' | 'R4';
  centerX: number;
  connected: boolean;
  stage?: boolean;
}) {
  return (
    <g
      role="img"
      aria-label={`${stage ? 'Stage ' : ''}${label} extra bumper`}
      data-extra-bumper={stage ? undefined : label.toLowerCase()}
      className="controller-part"
    >
      <rect
        x={centerX - 22}
        y="5"
        width="44"
        height="14"
        rx="7"
        fill="var(--chassis-body-bottom)"
        stroke={connected ? 'var(--chassis-accent)' : 'var(--chassis-stroke-soft)'}
        strokeOpacity={connected ? 0.65 : 1}
        strokeWidth="1.25"
        className="transition-[stroke,stroke-opacity] duration-300"
      />
      <text
        x={centerX}
        y="12"
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="7.5"
        fontWeight={600}
        fill="var(--text-secondary)"
      >
        {label}
      </text>
    </g>
  );
}

interface StickVisualProps {
  name: 'Left' | 'Right';
  position: StickPosition;
  center: Point;
  ids: GradientIds;
  stage?: boolean;
}

function StickBase({ center, ids }: { center: Point; ids: GradientIds }) {
  const ticks = Array.from({ length: 24 }, (_, index) => {
    const angle = (index * Math.PI) / 12;
    const outer = STICK_BASE_RADIUS - 4;
    const inner = STICK_BASE_RADIUS - 8;
    return {
      x1: center.x + Math.cos(angle) * inner,
      y1: center.y + Math.sin(angle) * inner,
      x2: center.x + Math.cos(angle) * outer,
      y2: center.y + Math.sin(angle) * outer,
    };
  });
  return (
    <>
      <circle
        cx={center.x}
        cy={center.y}
        r={STICK_BASE_RADIUS + 4}
        fill="none"
        stroke="var(--chassis-stroke-soft)"
        strokeWidth="1"
      />
      <circle
        cx={center.x}
        cy={center.y}
        r={STICK_BASE_RADIUS}
        fill={`url(#${ids.stickBase})`}
        stroke="var(--chassis-stroke)"
        strokeWidth="1.5"
      />
      <circle
        cx={center.x}
        cy={center.y}
        r={STICK_BASE_RADIUS - 7}
        fill="none"
        stroke="var(--chassis-stroke-soft)"
        strokeWidth="1"
        strokeDasharray="2 4"
      />
      {ticks.map((tick) => (
        <line
          key={`${tick.x1}-${tick.y1}`}
          x1={tick.x1}
          y1={tick.y1}
          x2={tick.x2}
          y2={tick.y2}
          stroke="var(--chassis-stroke-soft)"
          strokeWidth="1"
        />
      ))}
      <line
        x1={center.x - STICK_BASE_RADIUS + 6}
        y1={center.y}
        x2={center.x + STICK_BASE_RADIUS - 6}
        y2={center.y}
        stroke="var(--chassis-stroke-soft)"
        strokeWidth="1"
      />
      <line
        x1={center.x}
        y1={center.y - STICK_BASE_RADIUS + 6}
        x2={center.x}
        y2={center.y + STICK_BASE_RADIUS - 6}
        stroke="var(--chassis-stroke-soft)"
        strokeWidth="1"
      />
    </>
  );
}

function StickVisual({ name, position, center, ids, stage = false }: StickVisualProps) {
  const label = `${stage ? 'Stage ' : ''}${name} stick: X ${position.x.toFixed(2)}, Y ${position.y.toFixed(2)}`;
  const knobX = center.x + position.x * STICK_TRAVEL;
  const knobY = center.y + position.y * STICK_TRAVEL;
  const ridges = Array.from({ length: 12 }, (_, index) => {
    const angle = (index * Math.PI) / 6;
    return {
      x1: knobX + Math.cos(angle) * 7.5,
      y1: knobY + Math.sin(angle) * 7.5,
      x2: knobX + Math.cos(angle) * 11.5,
      y2: knobY + Math.sin(angle) * 11.5,
    };
  });
  return (
    <g role="img" aria-label={label} className="controller-part">
      <StickBase center={center} ids={ids} />
      <circle
        cx={knobX}
        cy={knobY}
        r={STICK_KNOB_RADIUS + 3}
        fill="var(--controller-button-shadow)"
        opacity="0.6"
      />
      <g style={{ transition: 'transform 120ms ease-out' }}>
        <circle
          cx={knobX}
          cy={knobY}
          r={STICK_KNOB_RADIUS}
          fill={`url(#${ids.stickKnob})`}
          stroke="var(--chassis-accent)"
          strokeWidth="2"
        />
        <circle
          cx={knobX}
          cy={knobY}
          r={STICK_KNOB_RADIUS - 4}
          fill="none"
          stroke="var(--controller-stick-ring-soft)"
          strokeOpacity="0.4"
          strokeWidth="1"
          strokeDasharray="1.5 2.5"
        />
        <g
          stroke="var(--controller-stick-ring-soft)"
          strokeOpacity="0.35"
          strokeWidth="1"
          strokeLinecap="round"
        >
          {ridges.map((ridge) => (
            <line
              key={`${ridge.x1}-${ridge.y1}`}
              x1={ridge.x1}
              y1={ridge.y1}
              x2={ridge.x2}
              y2={ridge.y2}
            />
          ))}
        </g>
        <circle
          cx={knobX - 4.5}
          cy={knobY - 4.5}
          r="3"
          fill="var(--controller-stick-highlight)"
          opacity="0.5"
        />
      </g>
      <text
        x={center.x}
        y={center.y + STICK_BASE_RADIUS + 15}
        textAnchor="middle"
        fontSize="9"
        fill="var(--text-secondary)"
      >
        {name} stick
      </text>
    </g>
  );
}

/** Layered inline SVG of the 8BitDo Ultimate 2C with live input highlights and finish switcher. */
export function ControllerDiagram({
  buttons,
  mode,
  sticks,
  triggers,
  connected = false,
  className,
  showFinishSwitcher = true,
  stage = false,
}: ControllerDiagramProps) {
  const finish = useStageStore((state) => state.finish);
  const setFinish = useStageStore((state) => state.setFinish);
  const rawId = useId();
  const idPrefix = `controller-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const ids: GradientIds = {
    body: `${idPrefix}-body`,
    grip: `${idPrefix}-grip`,
    face: `${idPrefix}-face`,
    glow: `${idPrefix}-glow`,
    stickBase: `${idPrefix}-stick-base`,
    stickKnob: `${idPrefix}-stick-knob`,
    trigger: `${idPrefix}-trigger`,
  };
  const triggerLeft = clamp01(triggers?.left ?? 0);
  const triggerRight = clamp01(triggers?.right ?? 0);

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
        role="group"
        aria-label="Controller layout with live input states"
        data-controller-diagram={mode}
        data-connected={connected ? 'true' : 'false'}
        data-finish={finish}
        className={cx('h-auto w-full select-none', className)}
      >
        <defs>
          <linearGradient id={ids.body} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chassis-body-top)" />
            <stop offset="55%" stopColor="var(--chassis-body-mid)" />
            <stop offset="100%" stopColor="var(--chassis-body-bottom)" />
          </linearGradient>
          <linearGradient id={ids.grip} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chassis-grip-top)" />
            <stop offset="100%" stopColor="var(--chassis-grip-bottom)" />
          </linearGradient>
          <linearGradient id={ids.face} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chassis-face-top)" />
            <stop offset="100%" stopColor="var(--chassis-face-bottom)" />
          </linearGradient>
          <radialGradient id={ids.glow} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--chassis-accent)" stopOpacity="0.26" />
            <stop offset="55%" stopColor="var(--chassis-accent)" stopOpacity="0.09" />
            <stop offset="100%" stopColor="var(--chassis-accent)" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={ids.stickBase} cx="50%" cy="38%" r="65%">
            <stop offset="0%" stopColor="var(--controller-stick-base-top)" />
            <stop offset="70%" stopColor="var(--controller-stick-base-mid)" />
            <stop offset="100%" stopColor="var(--controller-stick-base-bottom)" />
          </radialGradient>
          <radialGradient id={ids.stickKnob} cx="42%" cy="36%" r="70%">
            <stop offset="0%" stopColor="var(--controller-stick-knob-top)" />
            <stop offset="60%" stopColor="var(--controller-stick-knob-mid)" />
            <stop offset="100%" stopColor="var(--controller-stick-knob-bottom)" />
          </radialGradient>
          <linearGradient id={ids.trigger} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--chassis-trigger-top)" />
            <stop offset="100%" stopColor="var(--chassis-trigger-bottom)" />
          </linearGradient>
        </defs>

        <g aria-hidden="true">
          {/* Ambient glow behind the controller when a session is live. */}
          <ellipse
            cx="320"
            cy="196"
            rx="300"
            ry="140"
            fill={`url(#${ids.glow})`}
            opacity={connected ? 1 : 0.35}
            className="transition-opacity duration-500"
          />

          {/* Sculpted grips: far chassis layer. */}
          <path
            d="M 132 176 C 98 208 64 274 76 312 C 88 342 140 336 184 310 C 200 300 214 292 222 286 L 214 186 Z"
            fill={`url(#${ids.grip})`}
            stroke="var(--chassis-stroke)"
            strokeWidth="1.5"
          />
          <path
            d="M 508 176 C 542 208 576 274 564 312 C 552 342 500 336 456 310 C 440 300 426 292 418 286 L 426 186 Z"
            fill={`url(#${ids.grip})`}
            stroke="var(--chassis-stroke)"
            strokeWidth="1.5"
          />

          {/* Grip contours and texture ridges. */}
          <g fill="none" stroke="var(--chassis-stroke-soft)" strokeLinecap="round">
            <path d="M 126 226 C 104 256 88 290 96 314" strokeWidth="1.25" />
            <path d="M 514 226 C 536 256 552 290 544 314" strokeWidth="1.25" />
            <g strokeWidth="1" opacity="0.85">
              <path d="M 88 272 L 108 285" />
              <path d="M 80 290 L 102 303" />
              <path d="M 98 256 L 118 269" />
              <path d="M 118 280 L 138 292" />
              <path d="M 552 272 L 532 285" />
              <path d="M 560 290 L 538 303" />
              <path d="M 542 256 L 522 269" />
              <path d="M 522 280 L 502 292" />
            </g>
          </g>

          {/* Main chassis. */}
          <path
            d="M 164 62 H 476 C 526 62 562 88 576 134 L 598 246 C 606 286 582 310 548 302 L 438 278 C 380 266 260 266 202 278 L 92 302 C 58 310 34 286 42 246 L 64 134 C 78 88 114 62 164 62 Z"
            fill={`url(#${ids.body})`}
            stroke={connected ? 'var(--chassis-accent)' : 'var(--chassis-stroke)'}
            strokeOpacity={connected ? 0.65 : 1}
            strokeWidth="1.5"
            className="transition-[stroke,stroke-opacity] duration-500"
          />

          {/* Inner faceplate contour. */}
          <path
            d="M 172 82 H 468 C 512 82 540 104 548 142 L 568 240 C 574 274 554 296 524 290 L 424 268 C 366 256 274 256 216 268 L 116 290 C 86 296 66 274 72 240 L 92 142 C 100 104 128 82 172 82 Z"
            fill={`url(#${ids.face})`}
            stroke="var(--chassis-stroke-soft)"
            strokeWidth="1"
            opacity="0.9"
          />

          {/* Top highlight and seam. */}
          <path
            d="M 136 74 H 504"
            fill="none"
            stroke="var(--chassis-highlight)"
            strokeOpacity="0.4"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M 320 76 V 88"
            fill="none"
            stroke="var(--chassis-stroke-soft)"
            strokeWidth="1"
            strokeLinecap="round"
          />

          {/* Status LED. */}
          <circle
            cx="320"
            cy="70"
            r="2.6"
            fill={connected ? 'var(--chassis-accent)' : 'var(--chassis-stroke-soft)'}
            className="transition-[fill] duration-300"
          />

          {/* D-pad pivot base. */}
          <circle
            cx="150"
            cy="140"
            r="11"
            fill="var(--chassis-body-bottom)"
            stroke="var(--chassis-stroke-soft)"
            strokeWidth="1"
          />

          {/* Shoulder bumper housings with Hall-effect trigger accents. */}
          {Object.values(SHOULDER_POSITIONS).map((point) => (
            <g key={`trigger-housing-${point.x}`}>
              <rect
                x={point.x - 60}
                y={point.y - 21}
                width="120"
                height="42"
                rx="14"
                fill="var(--chassis-body-bottom)"
                stroke={connected ? 'var(--chassis-accent)' : 'var(--chassis-stroke-soft)'}
                strokeOpacity={connected ? 0.55 : 1}
                strokeWidth="1.5"
                className="transition-[stroke,stroke-opacity] duration-500"
              />
              <rect
                x={point.x - 42}
                y={point.y - 18}
                width="84"
                height="4"
                rx="2"
                fill={`url(#${ids.trigger})`}
                opacity="0.65"
              />
            </g>
          ))}
        </g>

        {/* Hall-effect L2/R2 trigger caps, extra L4/R4 bumpers, and live button layer. */}
        <TriggerCap
          label="L2"
          side="left"
          centerX={160}
          value={triggerLeft}
          connected={connected}
          stage={stage}
        />
        <TriggerCap
          label="R2"
          side="right"
          centerX={480}
          value={triggerRight}
          connected={connected}
          stage={stage}
        />
        <ExtraBumper label="L4" centerX={262} connected={connected} stage={stage} />
        <ExtraBumper label="R4" centerX={378} connected={connected} stage={stage} />

        {Object.entries(SHOULDER_POSITIONS).map(([id, point]) => (
          <DiagramButton
            key={id}
            id={id as ButtonId}
            x={point.x}
            y={point.y}
            variant="rect"
            width={104}
            height={28}
            fontSize={12}
            showStatus
            active={buttons[id as ButtonId]}
            mode={mode}
            stage={stage}
          />
        ))}

        {Object.entries(DPAD_POSITIONS).map(([id, point]) => (
          <DiagramButton
            key={id}
            id={id as ButtonId}
            x={point.x}
            y={point.y}
            variant="rect"
            width={36}
            height={36}
            fontSize={11}
            showStatus
            active={buttons[id as ButtonId]}
            mode={mode}
            stage={stage}
          />
        ))}

        {Object.entries(FACE_POSITIONS).map(([id, point]) => (
          <DiagramButton
            key={id}
            id={id as ButtonId}
            x={point.x}
            y={point.y}
            variant="circle"
            radius={20}
            fontSize={15}
            showStatus
            active={buttons[id as ButtonId]}
            mode={mode}
            stage={stage}
          />
        ))}

        {Object.entries(CENTER_POSITIONS).map(([id, point]) => (
          <DiagramButton
            key={id}
            id={id as ButtonId}
            x={point.x}
            y={point.y}
            variant="circle"
            radius={id === 'guide' ? 17 : 15}
            fontSize={9.5}
            active={buttons[id as ButtonId]}
            mode={mode}
            stage={stage}
          />
        ))}

        {Object.entries(CLICK_POSITIONS).map(([id, point]) => (
          <DiagramButton
            key={id}
            id={id as ButtonId}
            x={point.x}
            y={point.y}
            variant="circle"
            radius={17}
            fontSize={11}
            active={buttons[id as ButtonId]}
            mode={mode}
            stage={stage}
          />
        ))}

        {sticks ? (
          <>
            <StickVisual
              name="Left"
              position={sticks.left}
              center={STICK_CENTERS.left}
              ids={ids}
              stage={stage}
            />
            <StickVisual
              name="Right"
              position={sticks.right}
              center={STICK_CENTERS.right}
              ids={ids}
              stage={stage}
            />
          </>
        ) : (
          <g aria-hidden="true">
            {[STICK_CENTERS.left, STICK_CENTERS.right].map((center) => (
              <g key={center.x} className="controller-part">
                <StickBase center={center} ids={ids} />
                <circle
                  cx={center.x}
                  cy={center.y}
                  r={STICK_KNOB_RADIUS}
                  fill={`url(#${ids.stickKnob})`}
                  stroke="var(--chassis-stroke)"
                  strokeWidth="1.5"
                />
                <circle
                  cx={center.x}
                  cy={center.y}
                  r={STICK_KNOB_RADIUS - 5}
                  fill="none"
                  stroke="var(--controller-stick-ring-soft)"
                  strokeOpacity="0.2"
                  strokeWidth="1"
                />
              </g>
            ))}
          </g>
        )}
      </svg>

      {showFinishSwitcher ? (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
          <span className="text-[10px] font-semibold tracking-[0.18em] text-muted uppercase">
            Chassis
          </span>
          <SegmentedPills<ChassisFinish>
            name={`${idPrefix}-finish`}
            ariaLabel="Chassis finish"
            value={finish}
            options={FINISH_OPTIONS}
            onChange={setFinish}
            size="sm"
          />
        </div>
      ) : null}
    </div>
  );
}
