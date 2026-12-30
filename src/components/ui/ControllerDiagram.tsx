import {
  BUTTON_LABELS,
  type ButtonId,
  type ButtonState,
  type StickPosition,
} from '../../domain/input';
import { cx } from '../../lib/utils';

export type ControllerDiagramMode = 'tester' | 'physical' | 'mapped';

interface ControllerDiagramProps {
  buttons: ButtonState;
  mode: ControllerDiagramMode;
  sticks?: { left: StickPosition; right: StickPosition };
  connected?: boolean;
  className?: string;
}

interface Point {
  x: number;
  y: number;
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

const STICK_CENTERS = {
  left: { x: 160, y: 252 },
  right: { x: 480, y: 252 },
} as const;
const STICK_BASE_RADIUS = 40;
const STICK_KNOB_RADIUS = 15;
const STICK_TRAVEL = 16;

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
}: DiagramButtonProps) {
  const label = BUTTON_LABELS[id];
  const tone = colors(mode, active);
  const status = active ? (mode === 'mapped' ? 'Mapped' : 'Pressed') : null;
  const statusSize = Math.max(7, fontSize * 0.55);
  const shapeClass = 'transition-[fill,stroke] duration-150 ease-out';
  return (
    <g
      role="img"
      aria-label={ariaLabel(id, mode, active)}
      data-active={active ? 'true' : 'false'}
      data-physical-button={mode === 'physical' ? id : undefined}
      data-output-button={mode === 'mapped' ? id : undefined}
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

interface StickVisualProps {
  name: 'Left' | 'Right';
  position: StickPosition;
  center: Point;
  mode: ControllerDiagramMode;
}

function StickBase({ center, mode }: { center: Point; mode: ControllerDiagramMode }) {
  const ticks = Array.from({ length: 12 }, (_, index) => {
    const angle = (index * Math.PI) / 6;
    const outer = STICK_BASE_RADIUS - 4;
    const inner = STICK_BASE_RADIUS - 10;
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
        r={STICK_BASE_RADIUS + 3}
        fill="none"
        stroke="var(--controller-stroke-soft)"
        strokeWidth="1"
      />
      <circle
        cx={center.x}
        cy={center.y}
        r={STICK_BASE_RADIUS}
        fill={`url(#controller-stick-base-${mode})`}
        stroke="var(--controller-stroke)"
        strokeWidth="1.5"
      />
      <circle
        cx={center.x}
        cy={center.y}
        r={STICK_BASE_RADIUS - 7}
        fill="none"
        stroke="var(--controller-stroke-soft)"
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
          stroke="var(--controller-stroke-soft)"
          strokeWidth="1"
        />
      ))}
      <line
        x1={center.x - STICK_BASE_RADIUS + 6}
        y1={center.y}
        x2={center.x + STICK_BASE_RADIUS - 6}
        y2={center.y}
        stroke="var(--controller-stroke-soft)"
        strokeWidth="1"
      />
      <line
        x1={center.x}
        y1={center.y - STICK_BASE_RADIUS + 6}
        x2={center.x}
        y2={center.y + STICK_BASE_RADIUS - 6}
        stroke="var(--controller-stroke-soft)"
        strokeWidth="1"
      />
    </>
  );
}

function StickVisual({ name, position, center, mode }: StickVisualProps) {
  const label = `${name} stick: X ${position.x.toFixed(2)}, Y ${position.y.toFixed(2)}`;
  const knobX = center.x + position.x * STICK_TRAVEL;
  const knobY = center.y + position.y * STICK_TRAVEL;
  return (
    <g role="img" aria-label={label}>
      <StickBase center={center} mode={mode} />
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
          fill={`url(#controller-stick-knob-${mode})`}
          stroke="var(--accent-primary)"
          strokeWidth="2"
        />
        <circle
          cx={knobX}
          cy={knobY}
          r={STICK_KNOB_RADIUS - 4.5}
          fill="none"
          stroke="var(--controller-stick-ring-soft)"
          strokeOpacity="0.4"
          strokeWidth="1"
        />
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

/** Crisp inline SVG controller. Same button and stick labels as the old text grids. */
export function ControllerDiagram({
  buttons,
  mode,
  sticks,
  connected = false,
  className,
}: ControllerDiagramProps) {
  return (
    <svg
      viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      role="group"
      aria-label="Controller layout with live input states"
      data-controller-diagram={mode}
      data-connected={connected ? 'true' : 'false'}
      className={cx('h-auto w-full select-none', className)}
    >
      <defs>
        <linearGradient id={`controller-body-${mode}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--controller-body-top)" />
          <stop offset="55%" stopColor="var(--controller-body-mid)" />
          <stop offset="100%" stopColor="var(--controller-body-bottom)" />
        </linearGradient>
        <linearGradient id={`controller-grip-${mode}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--controller-grip-top)" />
          <stop offset="100%" stopColor="var(--controller-grip-bottom)" />
        </linearGradient>
        <linearGradient id={`controller-face-${mode}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--controller-face-top)" stopOpacity="0.55" />
          <stop offset="100%" stopColor="var(--controller-face-bottom)" stopOpacity="0.2" />
        </linearGradient>
        <radialGradient id={`controller-glow-${mode}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.28" />
          <stop offset="55%" stopColor="var(--accent-primary)" stopOpacity="0.1" />
          <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`controller-stick-base-${mode}`} cx="50%" cy="38%" r="65%">
          <stop offset="0%" stopColor="var(--controller-stick-base-top)" />
          <stop offset="70%" stopColor="var(--controller-stick-base-mid)" />
          <stop offset="100%" stopColor="var(--controller-stick-base-bottom)" />
        </radialGradient>
        <radialGradient id={`controller-stick-knob-${mode}`} cx="42%" cy="36%" r="70%">
          <stop offset="0%" stopColor="var(--controller-stick-knob-top)" />
          <stop offset="60%" stopColor="var(--controller-stick-knob-mid)" />
          <stop offset="100%" stopColor="var(--controller-stick-knob-bottom)" />
        </radialGradient>
        <linearGradient id={`controller-trigger-${mode}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--controller-trigger-top)" stopOpacity="0.55" />
          <stop offset="100%" stopColor="var(--controller-trigger-bottom)" stopOpacity="0.25" />
        </linearGradient>
      </defs>

      <g aria-hidden="true">
        {/* Ambient glow behind the controller when a session is live. */}
        <ellipse
          cx="320"
          cy="196"
          rx="300"
          ry="138"
          fill={`url(#controller-glow-${mode})`}
          opacity={connected ? 1 : 0.35}
          className="transition-opacity duration-500"
        />

        {/* Far chassis layer: grips. */}
        <path
          d="M 118 196 C 86 238 62 286 78 316 C 94 342 138 334 180 310 L 214 292 H 426 L 460 310 C 502 334 546 342 562 316 C 578 286 554 238 522 196 Z"
          fill={`url(#controller-grip-${mode})`}
          stroke="var(--controller-stroke)"
          strokeWidth="1.5"
        />

        {/* Grip texture lines. */}
        <g
          stroke="var(--controller-stroke-soft)"
          strokeWidth="1"
          strokeLinecap="round"
          opacity="0.9"
        >
          <path d="M 86 286 L 112 302" />
          <path d="M 98 274 L 122 290" />
          <path d="M 554 286 L 528 302" />
          <path d="M 542 274 L 518 290" />
        </g>

        {/* Main chassis. */}
        <path
          d="M 165 64 H 475 C 528 64 566 92 576 142 L 602 262 C 610 306 582 334 546 326 L 424 298 C 365 285 275 285 216 298 L 94 326 C 58 334 30 306 38 262 L 64 142 C 74 92 112 64 165 64 Z"
          fill={`url(#controller-body-${mode})`}
          stroke={connected ? 'var(--accent-primary)' : 'var(--controller-stroke)'}
          strokeOpacity={connected ? 0.6 : 1}
          strokeWidth="1.5"
          className="transition-[stroke,stroke-opacity] duration-500"
        />

        {/* Inner faceplate contour. */}
        <path
          d="M 172 84 H 468 C 512 84 540 106 548 144 L 568 244 C 574 280 554 304 524 298 L 422 276 C 364 264 276 264 218 276 L 116 298 C 86 304 66 280 72 244 L 92 144 C 100 106 128 84 172 84 Z"
          fill={`url(#controller-face-${mode})`}
          stroke="var(--controller-stroke-soft)"
          strokeWidth="1"
        />

        {/* Top highlight line. */}
        <path
          d="M 132 76 H 508"
          fill="none"
          stroke="var(--controller-highlight)"
          strokeOpacity="0.35"
          strokeWidth="1.5"
          strokeLinecap="round"
        />

        {/* Shoulder bumper housings with Hall-effect trigger accents. */}
        {Object.values(SHOULDER_POSITIONS).map((point) => (
          <g key={`trigger-${point.x}`}>
            <rect
              x={point.x - 60}
              y={point.y - 21}
              width="120"
              height="42"
              rx="14"
              fill="var(--controller-body-bottom)"
              stroke={connected ? 'var(--accent-primary)' : 'var(--controller-stroke-soft)'}
              strokeOpacity={connected ? 0.6 : 1}
              strokeWidth="1.5"
              className="transition-[stroke,stroke-opacity] duration-500"
            />
            <rect
              x={point.x - 42}
              y={point.y - 18}
              width="84"
              height="4"
              rx="2"
              fill={`url(#controller-trigger-${mode})`}
            />
          </g>
        ))}
      </g>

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
        />
      ))}

      {sticks ? (
        <>
          <StickVisual name="Left" position={sticks.left} center={STICK_CENTERS.left} mode={mode} />
          <StickVisual
            name="Right"
            position={sticks.right}
            center={STICK_CENTERS.right}
            mode={mode}
          />
        </>
      ) : (
        <g aria-hidden="true">
          {[STICK_CENTERS.left, STICK_CENTERS.right].map((center) => (
            <g key={center.x}>
              <StickBase center={center} mode={mode} />
              <circle
                cx={center.x}
                cy={center.y}
                r={STICK_KNOB_RADIUS}
                fill={`url(#controller-stick-knob-${mode})`}
                stroke="var(--controller-stroke)"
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
  );
}
