import {
  CURVE_KIND_LABELS,
  evaluateCurve,
  sampleCurve,
  type TriggerCurve,
} from '../../domain/curves';

interface CurveChartProps {
  curve: TriggerCurve;
  leftTrigger: number;
  rightTrigger: number;
}

const WIDTH = 380;
const HEIGHT = 300;
const LEFT = 44;
const RIGHT = 72;
const TOP = 16;
const BOTTOM = 40;
const PLOT_WIDTH = WIDTH - LEFT - RIGHT;
const PLOT_HEIGHT = HEIGHT - TOP - BOTTOM;
const GRID_TICKS = [0, 0.25, 0.5, 0.75, 1];
const GAUGE_WIDTH = 14;
const GAUGE_X = [LEFT + PLOT_WIDTH + 22, LEFT + PLOT_WIDTH + 44];

function xToPixel(x: number): number {
  return LEFT + x * PLOT_WIDTH;
}

function yToPixel(y: number): number {
  return TOP + (1 - y) * PLOT_HEIGHT;
}

function percent(value: number): number {
  return Math.round(value * 100);
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

function TriggerGauge({
  x,
  label,
  value,
  color,
}: {
  x: number;
  label: string;
  value: number;
  color: string;
}) {
  const clamped = clamp01(value);
  const fillHeight = clamped * PLOT_HEIGHT;
  return (
    <g>
      <rect
        x={x}
        y={TOP}
        width={GAUGE_WIDTH}
        height={PLOT_HEIGHT}
        rx={GAUGE_WIDTH / 2}
        fill="var(--bg-elevated)"
        stroke="var(--border-subtle)"
        strokeWidth="1"
      />
      {fillHeight > 0 ? (
        <rect
          x={x}
          y={TOP + PLOT_HEIGHT - fillHeight}
          width={GAUGE_WIDTH}
          height={fillHeight}
          rx={GAUGE_WIDTH / 2}
          fill={color}
          style={{ transition: 'y 150ms ease-out, height 150ms ease-out' }}
        />
      ) : null}
      <text
        x={x + GAUGE_WIDTH / 2}
        y={TOP + PLOT_HEIGHT + 16}
        textAnchor="middle"
        fontSize="10"
        fontFamily="var(--font-mono)"
        fill={color}
      >
        {label}
      </text>
    </g>
  );
}

export function CurveChart({ curve, leftTrigger, rightTrigger }: CurveChartProps) {
  const sampled = sampleCurve(curve, 100);
  const path = sampled
    .map(
      (point, index) =>
        `${index === 0 ? 'M' : 'L'}${xToPixel(point.x).toFixed(2)} ${yToPixel(point.y).toFixed(2)}`,
    )
    .join(' ');
  const areaPath = `${path} L${xToPixel(1).toFixed(2)} ${yToPixel(0).toFixed(2)} L${xToPixel(0).toFixed(2)} ${yToPixel(0).toFixed(2)} Z`;

  const leftOutput = evaluateCurve(curve, leftTrigger);
  const rightOutput = evaluateCurve(curve, rightTrigger);

  const label = `Trigger curve chart: ${CURVE_KIND_LABELS[curve.kind]}. L2 raw ${percent(leftTrigger)}% maps to ${percent(leftOutput)}% output. R2 raw ${percent(rightTrigger)}% maps to ${percent(rightOutput)}% output.`;

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={label}
      className="mx-auto h-auto w-full max-w-lg rounded-2xl border border-line bg-surface"
    >
      <defs>
        <linearGradient id="curve-area-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent-primary)" stopOpacity="0.28" />
          <stop offset="100%" stopColor="var(--accent-primary)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <g aria-hidden="true">
        {GRID_TICKS.map((tick) => (
          <g key={tick}>
            <line
              x1={xToPixel(tick)}
              y1={TOP}
              x2={xToPixel(tick)}
              y2={TOP + PLOT_HEIGHT}
              stroke={tick === 0 || tick === 1 ? 'var(--border-strong)' : 'var(--border-subtle)'}
              strokeWidth="1"
            />
            <line
              x1={LEFT}
              y1={yToPixel(tick)}
              x2={LEFT + PLOT_WIDTH}
              y2={yToPixel(tick)}
              stroke={tick === 0 || tick === 1 ? 'var(--border-strong)' : 'var(--border-subtle)'}
              strokeWidth="1"
            />
          </g>
        ))}

        {GRID_TICKS.map((tick) => (
          <g key={`axis-${tick}`}>
            <text
              x={xToPixel(tick)}
              y={TOP + PLOT_HEIGHT + 16}
              textAnchor="middle"
              fontSize="10"
              fontFamily="var(--font-mono)"
              fill="var(--text-secondary)"
            >
              {tick}
            </text>
            <text
              x={LEFT - 8}
              y={yToPixel(tick)}
              textAnchor="end"
              dominantBaseline="middle"
              fontSize="10"
              fontFamily="var(--font-mono)"
              fill="var(--text-secondary)"
            >
              {tick}
            </text>
          </g>
        ))}

        <text
          x={LEFT + PLOT_WIDTH / 2}
          y={HEIGHT - 8}
          textAnchor="middle"
          fontSize="11"
          fill="var(--text-secondary)"
        >
          Raw trigger input
        </text>
        <text
          x="12"
          y={TOP + PLOT_HEIGHT / 2}
          textAnchor="middle"
          fontSize="11"
          fill="var(--text-secondary)"
          transform={`rotate(-90 12 ${TOP + PLOT_HEIGHT / 2})`}
        >
          Mapped output
        </text>

        <path d={areaPath} fill="url(#curve-area-fill)" />

        <path
          d={path}
          fill="none"
          stroke="var(--accent-primary)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />

        {curve.kind === 'custom'
          ? curve.points.map((point, index) => (
              <circle
                key={`${index}-${point.x}-${point.y}`}
                cx={xToPixel(point.x)}
                cy={yToPixel(point.y)}
                r="3.5"
                fill="var(--accent-bright)"
                stroke="var(--bg-surface)"
                strokeWidth="1.5"
              />
            ))
          : null}

        <circle
          cx={xToPixel(rightTrigger)}
          cy={yToPixel(rightOutput)}
          r="5.5"
          fill="var(--status-info)"
          stroke="var(--bg-surface)"
          strokeWidth="2"
          style={{ transition: 'cx 150ms ease-out, cy 150ms ease-out' }}
        />
        <circle
          cx={xToPixel(leftTrigger)}
          cy={yToPixel(leftOutput)}
          r="5.5"
          fill="var(--status-warning)"
          stroke="var(--bg-surface)"
          strokeWidth="2"
          style={{ transition: 'cx 150ms ease-out, cy 150ms ease-out' }}
        />

        <TriggerGauge x={GAUGE_X[0]} label="L2" value={leftTrigger} color="var(--status-warning)" />
        <TriggerGauge x={GAUGE_X[1]} label="R2" value={rightTrigger} color="var(--status-info)" />
      </g>
    </svg>
  );
}
