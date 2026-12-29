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

const WIDTH = 320;
const HEIGHT = 300;
const LEFT = 44;
const RIGHT = 16;
const TOP = 16;
const BOTTOM = 40;
const PLOT_WIDTH = WIDTH - LEFT - RIGHT;
const PLOT_HEIGHT = HEIGHT - TOP - BOTTOM;
const GRID_TICKS = [0, 0.25, 0.5, 0.75, 1];
const AXIS_TICKS = [0, 0.5, 1];

function xToPixel(x: number): number {
  return LEFT + x * PLOT_WIDTH;
}

function yToPixel(y: number): number {
  return TOP + (1 - y) * PLOT_HEIGHT;
}

function percent(value: number): number {
  return Math.round(value * 100);
}

export function CurveChart({ curve, leftTrigger, rightTrigger }: CurveChartProps) {
  const sampled = sampleCurve(curve, 100);
  const path = sampled
    .map(
      (point, index) =>
        `${index === 0 ? 'M' : 'L'}${xToPixel(point.x).toFixed(2)} ${yToPixel(point.y).toFixed(2)}`,
    )
    .join(' ');

  const leftOutput = evaluateCurve(curve, leftTrigger);
  const rightOutput = evaluateCurve(curve, rightTrigger);

  const label = `Trigger curve chart: ${CURVE_KIND_LABELS[curve.kind]}. L2 raw ${percent(leftTrigger)}% maps to ${percent(leftOutput)}% output. R2 raw ${percent(rightTrigger)}% maps to ${percent(rightOutput)}% output.`;

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label={label}
      className="mx-auto h-auto w-full max-w-md rounded-xl border border-slate-800 bg-slate-950/60"
    >
      <g aria-hidden="true">
        {GRID_TICKS.map((tick) => (
          <g key={tick}>
            <line
              x1={xToPixel(tick)}
              y1={TOP}
              x2={xToPixel(tick)}
              y2={TOP + PLOT_HEIGHT}
              stroke="#1e293b"
              strokeWidth="1"
            />
            <line
              x1={LEFT}
              y1={yToPixel(tick)}
              x2={LEFT + PLOT_WIDTH}
              y2={yToPixel(tick)}
              stroke="#1e293b"
              strokeWidth="1"
            />
          </g>
        ))}

        {AXIS_TICKS.map((tick) => (
          <g key={tick}>
            <text
              x={xToPixel(tick)}
              y={TOP + PLOT_HEIGHT + 16}
              textAnchor="middle"
              fontSize="10"
              fill="#94a3b8"
            >
              {tick}
            </text>
            <text
              x={LEFT - 8}
              y={yToPixel(tick)}
              textAnchor="end"
              dominantBaseline="middle"
              fontSize="10"
              fill="#94a3b8"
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
          fill="#94a3b8"
        >
          Raw trigger input
        </text>
        <text
          x="12"
          y={TOP + PLOT_HEIGHT / 2}
          textAnchor="middle"
          fontSize="11"
          fill="#94a3b8"
          transform={`rotate(-90 12 ${TOP + PLOT_HEIGHT / 2})`}
        >
          Mapped output
        </text>

        <path d={path} fill="none" stroke="#2dd4bf" strokeWidth="2.5" strokeLinecap="round" />

        {curve.kind === 'custom'
          ? curve.points.map((point, index) => (
              <circle
                key={`${index}-${point.x}-${point.y}`}
                cx={xToPixel(point.x)}
                cy={yToPixel(point.y)}
                r="3.5"
                fill="#5eead4"
                stroke="#0f172a"
                strokeWidth="1.5"
              />
            ))
          : null}

        <circle
          cx={xToPixel(rightTrigger)}
          cy={yToPixel(rightOutput)}
          r="5.5"
          fill="#7dd3fc"
          stroke="#0f172a"
          strokeWidth="2"
        />
        <circle
          cx={xToPixel(leftTrigger)}
          cy={yToPixel(leftOutput)}
          r="5.5"
          fill="#fbbf24"
          stroke="#0f172a"
          strokeWidth="2"
        />
      </g>
    </svg>
  );
}
