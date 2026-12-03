import React, { useState } from 'react';
import { TrendingUp } from 'lucide-react';
import type { InterviewHistoryItemRead } from '../../types';

export type ChartDimension = 'rubric' | 'ats' | 'verbal' | 'composite';

interface TrendPoint {
  x: number;
  y: number;
  rawVal: number;
  session: InterviewHistoryItemRead;
  idx: number;
}

interface TrendProgressionChartProps {
  items: InterviewHistoryItemRead[];
  chartDimension: ChartDimension;
  onChangeDimension: (dim: ChartDimension) => void;
  selectedSessionId: string | null;
  activeReportInterviewId?: string | null;
  scoreImprovementDelta?: number | null;
  onSelectSession: (interviewId: string) => void;
}

/** Convert discrete points into a smooth Catmull-Rom cubic Bezier SVG path. */
function buildSmoothPath(points: { x: number; y: number }[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  if (points.length === 2) {
    const midX = (points[0].x + points[1].x) / 2;
    return `M ${points[0].x} ${points[0].y} C ${midX} ${points[0].y}, ${midX} ${points[1].y}, ${points[1].x} ${points[1].y}`;
  }

  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export const TrendProgressionChart: React.FC<TrendProgressionChartProps> = ({
  items,
  chartDimension,
  onChangeDimension,
  selectedSessionId,
  activeReportInterviewId,
  scoreImprovementDelta,
  onSelectSession,
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const scoredSessions = [...items]
    .filter((item) => item.overall_score !== null && item.overall_score !== undefined)
    .reverse();

  const width = 720;
  const height = 210;
  const padX = 52;
  const padY = 30;
  const chartW = width - padX * 2;
  const chartH = height - padY * 2;

  const getDimensionPoints = (type: 'rubric' | 'ats' | 'verbal'): TrendPoint[] => {
    return scoredSessions.map((session, idx) => {
      const x =
        scoredSessions.length === 1
          ? width / 2
          : padX + (idx / Math.max(1, scoredSessions.length - 1)) * chartW;

      let rawVal = 0;
      let normalized = 0;

      if (type === 'rubric') {
        rawVal = session.overall_score || 0;
        normalized = Math.max(0, Math.min(1, (rawVal - 1.0) / 3.0));
      } else if (type === 'ats') {
        rawVal = session.ats_score || 0;
        normalized = Math.max(0, Math.min(1, rawVal / 100));
      } else {
        rawVal = session.communication_score || 0;
        normalized = Math.max(0, Math.min(1, rawVal / 100));
      }

      const y = padY + chartH - normalized * chartH;
      return { x, y, rawVal, session, idx };
    });
  };

  const rubricPoints = getDimensionPoints('rubric');
  const atsPoints = getDimensionPoints('ats');
  const verbalPoints = getDimensionPoints('verbal');

  const currentPoints =
    chartDimension === 'ats'
      ? atsPoints
      : chartDimension === 'verbal'
      ? verbalPoints
      : rubricPoints;

  const themeColor =
    chartDimension === 'ats'
      ? '#38bdf8'
      : chartDimension === 'verbal'
      ? '#818cf8'
      : '#10b981';

  const currentPath = buildSmoothPath(currentPoints);
  const currentAreaPath =
    currentPoints.length >= 2
      ? `${currentPath} L ${currentPoints[currentPoints.length - 1].x} ${padY + chartH} L ${currentPoints[0].x} ${padY + chartH} Z`
      : '';

  const rubricPath = buildSmoothPath(rubricPoints);
  const atsPath = buildSmoothPath(atsPoints);
  const verbalPath = buildSmoothPath(verbalPoints);

  const hoveredPoint = hoveredIdx !== null ? currentPoints[hoveredIdx] : null;
  const prevHoveredPoint = hoveredIdx !== null && hoveredIdx > 0 ? currentPoints[hoveredIdx - 1] : null;

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-950/90 p-5 space-y-4 font-mono shadow-lg">
      {/* Header with Title and Dimension Toggle Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800/80 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 border border-zinc-800">
            <TrendingUp className="h-4 w-4" style={{ color: themeColor }} />
          </div>
          <div>
            <span className="text-xs font-semibold text-zinc-100 font-sans">
              Longitudinal Growth Trajectory &amp; Telemetry
            </span>
            <span className="text-[11px] text-zinc-500 block font-mono">
              {scoredSessions.length} Assessed Interview{scoredSessions.length === 1 ? '' : 's'} Over Time
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1 bg-zinc-900 p-1 rounded-lg border border-zinc-800 text-[11px]">
          {([
            { id: 'rubric', label: 'Rubric (1.0–4.0)', activeClass: 'bg-zinc-800 text-emerald-400' },
            { id: 'ats', label: 'Resume & ATS (%)', activeClass: 'bg-zinc-800 text-sky-400' },
            { id: 'verbal', label: 'Verbal Delivery', activeClass: 'bg-zinc-800 text-indigo-400' },
            { id: 'composite', label: 'Multi-Metric', activeClass: 'bg-zinc-800 text-amber-400' },
          ] as const).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChangeDimension(tab.id)}
              className={`px-2.5 py-1 rounded transition-colors ${
                chartDimension === tab.id
                  ? `${tab.activeClass} font-semibold shadow-sm`
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Legend & Hover Telemetry Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400 font-sans pt-0.5 min-h-[24px]">
        {hoveredPoint ? (
          <div className="flex flex-wrap items-center gap-2.5 font-mono text-[11px] text-zinc-200 bg-zinc-900/90 border border-zinc-800 rounded-lg px-3 py-1">
            <span className="text-emerald-400 font-bold">Session #{hoveredPoint.idx + 1}</span>
            <span className="text-zinc-400">{hoveredPoint.session.role_title}</span>
            <span className="text-zinc-500">•</span>
            <span>Rubric L{(hoveredPoint.session.overall_score ?? 0).toFixed(1)}</span>
            <span>•</span>
            <span className="text-sky-400">ATS {hoveredPoint.session.ats_score ?? 0}%</span>
            {hoveredPoint.session.communication_score != null && (
              <>
                <span>•</span>
                <span className="text-indigo-400">Comms {hoveredPoint.session.communication_score}%</span>
              </>
            )}
            {prevHoveredPoint && (
              <span className={hoveredPoint.rawVal >= prevHoveredPoint.rawVal ? 'text-emerald-400' : 'text-amber-400'}>
                ({hoveredPoint.rawVal >= prevHoveredPoint.rawVal ? '+' : ''}
                {(hoveredPoint.rawVal - prevHoveredPoint.rawVal).toFixed(chartDimension === 'rubric' ? 1 : 0)} vs prev)
              </span>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3 font-mono">
            {chartDimension === 'rubric' && (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" /> Senior Target (L3.0)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-indigo-400" /> Staff Level (L3.5)
                </span>
              </>
            )}
            {chartDimension === 'ats' && (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-sky-400" /> Strong Fit (80%)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" /> Verified Claims (90%)
                </span>
              </>
            )}
            {chartDimension === 'verbal' && (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-indigo-400" /> Articulate (85)
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-sky-400" /> Clear &amp; Direct (70)
                </span>
              </>
            )}
            {chartDimension === 'composite' && (
              <>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-400" /> Rubric
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-sky-400" /> ATS Match
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-indigo-400" /> Verbal Fluency
                </span>
              </>
            )}
          </div>
        )}
        <span className="text-zinc-500 font-mono text-[10px]">
          Hover for telemetry • Click point to inspect dossier
        </span>
      </div>

      {/* SVG Graph Canvas */}
      <div className="w-full overflow-x-auto relative">
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto min-w-[540px]">
          <defs>
            <linearGradient id="rubricAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#10b981" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#10b981" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id="atsAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id="verbalAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#818cf8" stopOpacity="0.38" />
              <stop offset="100%" stopColor="#818cf8" stopOpacity="0.01" />
            </linearGradient>
            <filter id="lineGlow" x="-10%" y="-20%" width="120%" height="140%">
              <feGaussianBlur stdDeviation="2.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Horizontal Grid lines */}
          {chartDimension === 'rubric' &&
            [1.0, 2.0, 3.0, 3.5, 4.0].map((level) => {
              const y = padY + chartH - ((level - 1.0) / 3.0) * chartH;
              const isStaff = level === 3.5;
              const isSenior = level === 3.0;
              return (
                <g key={level}>
                  <line
                    x1={padX}
                    y1={y}
                    x2={width - padX}
                    y2={y}
                    stroke={isStaff ? '#818cf8' : isSenior ? '#34d399' : '#27272a'}
                    strokeDasharray={isStaff || isSenior ? '4 4' : '2 3'}
                    strokeWidth={isStaff || isSenior ? '1.2' : '1'}
                    opacity={isStaff || isSenior ? '0.45' : '0.35'}
                  />
                  <text
                    x={padX - 10}
                    y={y + 3}
                    fill={isStaff ? '#a5b4fc' : isSenior ? '#6ee7b7' : '#71717a'}
                    fontSize="9"
                    fontFamily="monospace"
                    textAnchor="end"
                  >
                    {isStaff ? 'Staff 3.5' : isSenior ? 'Sr 3.0' : level.toFixed(1)}
                  </text>
                </g>
              );
            })}

          {(chartDimension === 'ats' || chartDimension === 'verbal' || chartDimension === 'composite') &&
            [25, 50, 75, 85, 100].map((pct) => {
              const y = padY + chartH - (pct / 100) * chartH;
              const isTarget = pct === 85 || pct === 75;
              return (
                <g key={pct}>
                  <line
                    x1={padX}
                    y1={y}
                    x2={width - padX}
                    y2={y}
                    stroke={isTarget ? '#38bdf8' : '#27272a'}
                    strokeDasharray={isTarget ? '4 4' : '2 3'}
                    strokeWidth={isTarget ? '1.2' : '1'}
                    opacity={isTarget ? '0.45' : '0.35'}
                  />
                  <text
                    x={padX - 10}
                    y={y + 3}
                    fill={isTarget ? '#38bdf8' : '#71717a'}
                    fontSize="9"
                    fontFamily="monospace"
                    textAnchor="end"
                  >
                    {pct}%
                  </text>
                </g>
              );
            })}

          {scoredSessions.length === 0 && (
            <text
              x={width / 2}
              y={height / 2}
              fill="#71717a"
              fontSize="11"
              fontFamily="sans-serif"
              textAnchor="middle"
            >
              Awaiting first scored interview • Complete a practice session to chart progress
            </text>
          )}

          {/* Smooth Cubic Area & Line */}
          {chartDimension !== 'composite' && scoredSessions.length >= 2 && (
            <>
              <path
                d={currentAreaPath}
                fill={
                  chartDimension === 'ats'
                    ? 'url(#atsAreaGrad)'
                    : chartDimension === 'verbal'
                    ? 'url(#verbalAreaGrad)'
                    : 'url(#rubricAreaGrad)'
                }
              />
              <path
                d={currentPath}
                fill="none"
                stroke={themeColor}
                strokeWidth="3"
                strokeLinecap="round"
                filter="url(#lineGlow)"
              />
            </>
          )}

          {/* Composite Multi-Metric Smooth Curves */}
          {chartDimension === 'composite' && scoredSessions.length >= 2 && (
            <>
              <path d={rubricPath} fill="none" stroke="#10b981" strokeWidth="2.8" strokeLinecap="round" filter="url(#lineGlow)" />
              <path d={atsPath} fill="none" stroke="#38bdf8" strokeWidth="2.2" strokeDasharray="5 3" strokeLinecap="round" />
              <path d={verbalPath} fill="none" stroke="#818cf8" strokeWidth="2.2" strokeDasharray="2 3" strokeLinecap="round" />
            </>
          )}

          {/* Hover Vertical Crosshair */}
          {hoveredPoint && (
            <line
              x1={hoveredPoint.x}
              y1={padY}
              x2={hoveredPoint.x}
              y2={padY + chartH}
              stroke={themeColor}
              strokeDasharray="3 3"
              strokeWidth="1"
              opacity="0.55"
            />
          )}

          {/* Interactive Data Nodes */}
          {currentPoints.map((p) => {
            const isSelected = p.session.id === (selectedSessionId || activeReportInterviewId);
            const isHovered = hoveredIdx === p.idx;
            const labelText =
              chartDimension === 'rubric'
                ? p.rawVal.toFixed(1)
                : `${Math.round(p.rawVal)}${chartDimension === 'ats' ? '%' : ''}`;

            return (
              <g
                key={p.session.id}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredIdx(p.idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                onClick={() => onSelectSession(p.session.id)}
              >
                {(isSelected || isHovered) && (
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={11}
                    fill={themeColor}
                    opacity={0.18}
                  />
                )}
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={isSelected || isHovered ? 6.5 : 5}
                  fill={isSelected ? '#34d399' : themeColor}
                  stroke="#09090b"
                  strokeWidth="2.2"
                />
                <text
                  x={p.x}
                  y={p.y - 12}
                  fill={isSelected || isHovered ? '#ffffff' : '#d4d4d8'}
                  fontSize="10"
                  fontWeight="bold"
                  fontFamily="monospace"
                  textAnchor="middle"
                >
                  {labelText}
                </text>
                <text
                  x={p.x}
                  y={padY + chartH + 17}
                  fill={isSelected || isHovered ? '#e4e4e7' : '#71717a'}
                  fontSize="9"
                  fontFamily="monospace"
                  textAnchor="middle"
                >
                  #{p.idx + 1}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Bottom Trajectory Summary */}
      {scoredSessions.length >= 2 && (
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800/80 text-[11px] font-sans text-zinc-400">
          <div className="flex items-center gap-2">
            <span className="text-emerald-400 font-semibold font-mono">
              {scoreImprovementDelta && scoreImprovementDelta > 0
                ? `+${scoreImprovementDelta.toFixed(2)} Score Delta`
                : scoreImprovementDelta && scoreImprovementDelta < 0
                ? `${scoreImprovementDelta.toFixed(2)} Score Delta`
                : 'Steady Baseline'}
            </span>
            <span>•</span>
            <span>Tracking progression toward Staff (L3.5) calibration</span>
          </div>
          <div className="flex items-center gap-2 font-mono text-[10px] text-zinc-500">
            <span>First: L{scoredSessions[0].overall_score?.toFixed(1)}</span>
            <span>→</span>
            <span className="text-white font-bold">
              Latest: L{scoredSessions[scoredSessions.length - 1].overall_score?.toFixed(1)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
