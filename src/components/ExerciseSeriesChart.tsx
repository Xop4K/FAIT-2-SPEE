import { useEffect, useId, useState } from 'react';
import { useI18n } from '../i18n';
import type { ExerciceSeriePoint } from '../types/workout';

export interface ExerciseSessionChartItem {
  label: string;
  fullDate: string;
  series: ExerciceSeriePoint[];
}

export type ExerciseChartMode = 'combined' | 'charge' | 'repetitions';

interface ExerciseSeriesChartProps {
  sessions: ExerciseSessionChartItem[];
  mode: ExerciseChartMode;
  emptyMessage?: string;
}

interface FlatSetPoint {
  globalIdx: number;
  sessionIdx: number;
  label: string;
  fullDate: string;
  numero: number;
  charge: number;
  repetitions: number;
}

function formatNum(val: number): string {
  if (Math.abs(val - Math.round(val)) < 0.05) {
    return String(Math.round(val));
  }
  return val.toFixed(1);
}

export function ExerciseSeriesChart({
  sessions,
  mode,
  emptyMessage,
}: ExerciseSeriesChartProps) {
  const { tr } = useI18n();
  const resolvedEmptyMessage =
    emptyMessage ??
    tr('Aucune série validée sur cette période.', 'No completed sets during this period.');
  const repsUnit = tr('rép.', 'reps');
  const barGradId = useId().replace(/:/g, '');
  const lineGradId = useId().replace(/:/g, '');
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const flatPoints: FlatSetPoint[] = [];
  const sessionRanges: Array<{
    sessionIdx: number;
    label: string;
    startIdx: number;
    endIdx: number;
  }> = [];

  sessions.forEach((sess, sIdx) => {
    if (sess.series.length === 0) return;
    const startIdx = flatPoints.length;
    sess.series.forEach((sr) => {
      flatPoints.push({
        globalIdx: flatPoints.length,
        sessionIdx: sIdx,
        label: sess.label,
        fullDate: sess.fullDate,
        numero: sr.numero,
        charge: sr.charge,
        repetitions: sr.repetitions,
      });
    });
    sessionRanges.push({
      sessionIdx: sIdx,
      label: sess.label,
      startIdx,
      endIdx: flatPoints.length - 1,
    });
  });

  useEffect(() => {
    setSelectedIndex(null);
  }, [sessions, mode]);

  if (flatPoints.length === 0) {
    return (
      <div className="h-56 flex items-center justify-center text-center px-4">
        <p className="text-xs text-[#A1A1AA]">{resolvedEmptyMessage}</p>
      </div>
    );
  }

  const width = 560;
  const height = 236;
  const padLeft = 44;
  const padRight = mode === 'combined' ? 42 : 16;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const totalSets = flatPoints.length;
  const slotW = plotW / totalSets;
  const barW = Math.max(4, Math.min(24, slotW * 0.62));

  // Charge scale
  const charges = flatPoints.map((p) => p.charge);
  const rawMaxC = Math.max(...charges);
  const rawMinC = Math.min(...charges);
  const minCharge =
    mode === 'combined'
      ? 0
      : Math.max(
          0,
          rawMinC -
            (rawMaxC === rawMinC
              ? rawMaxC === 0
                ? 1
                : rawMaxC * 0.2
              : (rawMaxC - rawMinC) * 0.3),
        );
  const maxCharge =
    mode === 'combined'
      ? rawMaxC > 0
        ? rawMaxC * 1.2
        : 10
      : rawMaxC +
        (rawMaxC === rawMinC
          ? rawMaxC === 0
            ? 1
            : rawMaxC * 0.2
          : (rawMaxC - rawMinC) * 0.3);
  const chargeRange = maxCharge - minCharge || 1;

  // Repetitions scale
  const reps = flatPoints.map((p) => p.repetitions);
  const rawMaxR = Math.max(...reps);
  const rawMinR = Math.min(...reps);
  const repMargin =
    rawMaxR === rawMinR ? Math.max(2, rawMaxR * 0.2) : (rawMaxR - rawMinR) * 0.28;
  const minRep = Math.max(0, Math.floor(rawMinR - repMargin));
  const maxRep = Math.ceil(rawMaxR + repMargin);
  const repRange = maxRep - minRep || 1;

  const coords = flatPoints.map((pt, idx) => {
    const x = padLeft + (idx + 0.5) * slotW;
    const yCharge =
      padTop + plotH - ((pt.charge - minCharge) / chargeRange) * plotH;
    const yRep =
      padTop + plotH - ((pt.repetitions - minRep) / repRange) * plotH;
    return { ...pt, x, yCharge, yRep };
  });

  const yGridFractions = [0, 0.25, 0.5, 0.75, 1];
  const sessionLabelStep = Math.max(1, Math.ceil(sessionRanges.length / 6));
  const activeIdx =
    selectedIndex !== null && selectedIndex < coords.length
      ? selectedIndex
      : coords.length - 1;
  const activePoint = coords[activeIdx];

  const getY = (pt: (typeof coords)[number]) =>
    mode === 'charge' ? pt.yCharge : pt.yRep;

  const singleLineColor = mode === 'charge' ? '#8B5CF6' : '#C026D3';

  return (
    <div className="w-full">
      {/* Header showing exact set charge & reps */}
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2 min-h-[26px]">
        {activePoint ? (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#A1A1AA]">
            <span className="text-[#F5F5F7] font-medium">
              {activePoint.fullDate}
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">
              {tr('Série', 'Set')} {activePoint.numero}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-bold tabular-nums text-[#8B5CF6]">
              {activePoint.charge > 0 ? `${formatNum(activePoint.charge)} kg` : tr('PDC', 'BW')}
            </span>
            <span aria-hidden="true">×</span>
            <span className="font-bold tabular-nums text-[#C026D3]">
              {activePoint.repetitions} {repsUnit}
            </span>
          </div>
        ) : (
          <span />
        )}
        <span className="text-[11px] text-[#A1A1AA]">
          {tr('Touchez une série pour détailler', 'Tap a set for details')}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-56 overflow-visible select-none"
        role="img"
        aria-label={tr(
          'Graphique de progression série par série',
          'Set-by-set progress chart',
        )}
      >
        <defs>
          <linearGradient id={barGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0.12" />
          </linearGradient>
          <linearGradient id={lineGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={singleLineColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor={singleLineColor} stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines + Y axis ticks */}
        {yGridFractions.map((t, i) => {
          const y = padTop + plotH - t * plotH;
          const leftVal =
            mode === 'repetitions'
              ? minRep + t * repRange
              : minCharge + t * chargeRange;
          const rightVal = minRep + t * repRange;

          return (
            <g key={i}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#34313D"
                strokeWidth="0.8"
                strokeDasharray="4 4"
              />
              <text
                x={padLeft - 7}
                y={y + 3.5}
                textAnchor="end"
                fill={mode === 'repetitions' ? '#C026D3' : '#8B5CF6'}
                fontSize="10"
                className="tabular-nums"
              >
                {formatNum(leftVal)}
              </text>
              {mode === 'combined' && (
                <text
                  x={width - padRight + 7}
                  y={y + 3.5}
                  textAnchor="start"
                  fill="#C026D3"
                  fontSize="10"
                  className="tabular-nums"
                >
                  {formatNum(rightVal)}
                </text>
              )}
            </g>
          );
        })}

        {/* Axis unit tags */}
        <text
          x={padLeft - 7}
          y={padTop - 6}
          textAnchor="end"
          fill={mode === 'repetitions' ? '#C026D3' : '#8B5CF6'}
          fontSize="9"
          fontWeight="700"
        >
          {mode === 'repetitions' ? repsUnit : 'kg'}
        </text>
        {mode === 'combined' && (
          <text
            x={width - padRight + 7}
            y={padTop - 6}
            textAnchor="start"
            fill="#C026D3"
            fontSize="9"
            fontWeight="700"
          >
            {repsUnit}
          </text>
        )}

        {/* Session dividers & centered session date labels */}
        {sessionRanges.map((sr, sIdx) => {
          const startX = padLeft + sr.startIdx * slotW;
          const endX = padLeft + (sr.endIdx + 1) * slotW;
          const centerX = (startX + endX) / 2;
          const showLabel =
            sIdx % sessionLabelStep === 0 || sIdx === sessionRanges.length - 1;

          return (
            <g key={`${sr.label}-${sIdx}`}>
              {sIdx > 0 && (
                <line
                  x1={startX}
                  y1={padTop}
                  x2={startX}
                  y2={padTop + plotH}
                  stroke="#34313D"
                  strokeWidth="1"
                  strokeDasharray="2 3"
                />
              )}
              {showLabel && (
                <text
                  x={centerX}
                  y={height - 8}
                  textAnchor="middle"
                  fill="#A1A1AA"
                  fontSize="10"
                  className="tabular-nums"
                >
                  {sr.label}
                </text>
              )}
            </g>
          );
        })}

        {/* Highlight band on active set */}
        {activePoint && (
          <rect
            x={activePoint.x - slotW / 2}
            y={padTop}
            width={slotW}
            height={plotH}
            rx={4}
            fill="#FFFFFF"
            fillOpacity="0.04"
          />
        )}

        {/* Charge bars in combined mode */}
        {mode === 'combined' &&
          coords.map((pt) => {
            const barH = Math.max(0, padTop + plotH - pt.yCharge);
            const isSelected = pt.globalIdx === activeIdx;
            if (barH <= 0.5) return null;
            return (
              <rect
                key={`bar-${pt.globalIdx}`}
                x={pt.x - barW / 2}
                y={pt.yCharge}
                width={barW}
                height={barH}
                rx={Math.min(4, barW / 2)}
                fill={`url(#${barGradId})`}
                stroke={isSelected ? '#A78BFA' : '#8B5CF6'}
                strokeOpacity={isSelected ? 0.95 : 0.45}
                strokeWidth={isSelected ? 1.5 : 1}
              />
            );
          })}

        {/* Single-mode area fill */}
        {mode !== 'combined' &&
          sessionRanges.map((sr, sIdx) => {
            const slice = coords.slice(sr.startIdx, sr.endIdx + 1);
            if (slice.length < 2) return null;
            const pathD = slice
              .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${getY(pt)}`)
              .join(' ');
            const areaD = `${pathD} L ${slice[slice.length - 1].x} ${padTop + plotH} L ${slice[0].x} ${padTop + plotH} Z`;
            return (
              <path
                key={`area-${sIdx}`}
                d={areaD}
                fill={`url(#${lineGradId})`}
              />
            );
          })}

        {/* Light dashed bridges between consecutive sessions */}
        {sessionRanges.map((sr, sIdx) => {
          if (sIdx === 0) return null;
          const prevLast = coords[sessionRanges[sIdx - 1].endIdx];
          const currFirst = coords[sr.startIdx];
          if (!prevLast || !currFirst) return null;
          const color = mode === 'charge' ? '#8B5CF6' : '#C026D3';
          return (
            <line
              key={`bridge-${sIdx}`}
              x1={prevLast.x}
              y1={getY(prevLast)}
              x2={currFirst.x}
              y2={getY(currFirst)}
              stroke={color}
              strokeOpacity="0.35"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          );
        })}

        {/* Solid lines within each session */}
        {sessionRanges.map((sr, sIdx) => {
          const slice = coords.slice(sr.startIdx, sr.endIdx + 1);
          if (slice.length < 2) return null;
          const color = mode === 'charge' ? '#8B5CF6' : '#C026D3';
          const pathD = slice
            .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x} ${getY(pt)}`)
            .join(' ');
          return (
            <path
              key={`line-${sIdx}`}
              d={pathD}
              fill="none"
              stroke={color}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}

        {/* Set dots + invisible full-column hit targets */}
        {coords.map((pt) => {
          const isSelected = pt.globalIdx === activeIdx;
          const dotColor = mode === 'charge' ? '#8B5CF6' : '#C026D3';
          const dotY = getY(pt);
          return (
            <g key={`pt-${pt.globalIdx}`}>
              <circle
                cx={pt.x}
                cy={dotY}
                r={isSelected ? 5 : 3.2}
                fill={dotColor}
                stroke="#17171F"
                strokeWidth="1.8"
              />
              <rect
                x={pt.x - slotW / 2}
                y={padTop}
                width={slotW}
                height={plotH}
                fill="transparent"
                className="cursor-pointer"
                onMouseEnter={() => setSelectedIndex(pt.globalIdx)}
                onClick={() => setSelectedIndex(pt.globalIdx)}
              />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
