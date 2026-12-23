import { useEffect, useId, useState } from 'react';
import { useI18n } from '../i18n';

export interface ChartPoint {
  label: string;
  fullDate: string;
  value: number;
  detail?: string;
}

interface ProgressChartProps {
  points: ChartPoint[];
  color: string;
  unit: string;
  emptyMessage?: string;
}

function formatAxisValue(val: number): string {
  if (Math.abs(val - Math.round(val)) < 0.05) {
    return String(Math.round(val));
  }
  return val.toFixed(1);
}

function buildSmoothPath(coords: Array<{ x: number; y: number }>): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) return `M ${coords[0].x} ${coords[0].y}`;

  let d = `M ${coords[0].x} ${coords[0].y}`;
  for (let i = 0; i < coords.length - 1; i++) {
    const p0 = coords[i];
    const p1 = coords[i + 1];
    const cx = (p0.x + p1.x) / 2;
    d += ` C ${cx} ${p0.y}, ${cx} ${p1.y}, ${p1.x} ${p1.y}`;
  }
  return d;
}

export function ProgressChart({
  points,
  color,
  unit,
  emptyMessage,
}: ProgressChartProps) {
  const { tr } = useI18n();
  const resolvedEmptyMessage =
    emptyMessage ??
    tr(
      'Pas encore assez de données pour afficher ce graphique.',
      'Not enough data yet to display this chart.',
    );
  const gradientId = useId().replace(/:/g, '');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  useEffect(() => {
    setSelectedIndex(null);
  }, [points]);

  if (points.length === 0) {
    return (
      <div className="h-52 flex items-center justify-center text-center px-4">
        <p className="text-xs text-[#A1A1AA]">{resolvedEmptyMessage}</p>
      </div>
    );
  }

  const width = 560;
  const height = 220;
  const padLeft = 46;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 32;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const values = points.map((p) => p.value);
  const rawMax = Math.max(...values);
  const rawMin = Math.min(...values);
  const margin = rawMax === rawMin ? (rawMax === 0 ? 1 : rawMax * 0.2) : (rawMax - rawMin) * 0.3;
  const minY = Math.max(0, rawMin - margin);
  const maxY = rawMax + margin;
  const rangeY = maxY - minY || 1;

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? padLeft + plotW / 2
        : padLeft + (idx / (points.length - 1)) * plotW;
    const y = padTop + plotH - ((p.value - minY) / rangeY) * plotH;
    return { x, y, ...p };
  });

  const linePath = buildSmoothPath(coords);
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x} ${padTop + plotH} L ${coords[0].x} ${padTop + plotH} Z`
      : '';

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => {
    const val = minY + t * rangeY;
    const y = padTop + plotH - t * plotH;
    return { val, y };
  });

  const xStep = Math.max(1, Math.ceil(points.length / 5));
  const activePoint = selectedIndex !== null ? coords[selectedIndex] : coords[coords.length - 1];

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 min-h-[24px]">
        {activePoint ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#A1A1AA]">
            <span>{activePoint.fullDate}</span>
            <span aria-hidden="true">·</span>
            <span className="font-bold tabular-nums" style={{ color }}>
              {formatAxisValue(activePoint.value)} {unit}
            </span>
            {activePoint.detail && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-[11px] text-[#A1A1AA]">{activePoint.detail}</span>
              </>
            )}
          </div>
        ) : (
          <span />
        )}
        <span className="text-[11px] text-[#A1A1AA]">
          {tr('Touchez un point pour détailler', 'Tap a point for details')}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-52 overflow-visible select-none"
        role="img"
        aria-label={tr('Graphique de progression', 'Progress chart')}
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.28" />
            <stop offset="100%" stopColor={color} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {yTicks.map((tick, i) => (
          <g key={i}>
            <line
              x1={padLeft}
              y1={tick.y}
              x2={width - padRight}
              y2={tick.y}
              stroke="#34313D"
              strokeWidth="0.8"
              strokeDasharray="4 4"
            />
            <text
              x={padLeft - 8}
              y={tick.y + 4}
              textAnchor="end"
              fill="#A1A1AA"
              fontSize="10"
              className="tabular-nums"
            >
              {formatAxisValue(tick.val)}
            </text>
          </g>
        ))}

        {areaPath && <path d={areaPath} fill={`url(#${gradientId})`} />}

        {coords.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke={color}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {coords.map((pt, idx) => {
          const isSelected = selectedIndex === idx || (selectedIndex === null && idx === coords.length - 1);
          const showLabel = idx % xStep === 0 || idx === coords.length - 1;
          return (
            <g key={idx}>
              {showLabel && (
                <text
                  x={pt.x}
                  y={height - 8}
                  textAnchor="middle"
                  fill="#A1A1AA"
                  fontSize="10"
                  className="tabular-nums"
                >
                  {pt.label}
                </text>
              )}
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isSelected ? 5.5 : 3.5}
                fill={color}
                stroke="#17171F"
                strokeWidth="2"
              />
              <circle
                cx={pt.x}
                cy={pt.y}
                r={18}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setSelectedIndex(idx)}
                onClick={() => setSelectedIndex(idx)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
