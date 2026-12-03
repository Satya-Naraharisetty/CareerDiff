import React from 'react';
import type { CompetencyScoreRead } from '../../types';

interface CompetencyVisualsProps {
  scores: CompetencyScoreRead[];
}

export const CompetencyVisuals: React.FC<CompetencyVisualsProps> = ({ scores }) => {
  if (!scores || scores.length === 0) return null;

  const size = 260;
  const center = size / 2;
  const radius = 88;
  const totalPoints = scores.length;
  const angleStep = (Math.PI * 2) / totalPoints;

  const vertices = scores.map((item, idx) => {
    const value = item.score ? item.score / 4.0 : 0;
    const currentRadius = radius * value;
    const angle = idx * angleStep - Math.PI / 2;
    return {
      x: center + currentRadius * Math.cos(angle),
      y: center + currentRadius * Math.sin(angle),
      item,
    };
  });

  const polygonPoints = vertices.map((v) => `${v.x},${v.y}`).join(' ');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-center w-full">
      {/* Left: Glowing SVG Radar Chart (when >= 3 competencies) */}
      {scores.length >= 3 && (
        <div className="flex flex-col items-center justify-center p-4 rounded-xl border border-zinc-800/80 bg-zinc-950/70">
          <svg
            role="img"
            aria-label={`Competency scores: ${scores
              .map((sc) => `${sc.competency_name} ${sc.score ? `level ${sc.score} of 4` : 'not assessed'}`)
              .join('; ')}`}
            viewBox={`0 0 ${size} ${size}`}
            className="w-full max-w-[260px] h-auto overflow-visible"
          >
            <defs>
              <radialGradient id="radarFillGrad" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#34d399" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.08" />
              </radialGradient>
            </defs>

            {[0.25, 0.5, 0.75, 1.0].map((ringLevel, rIdx) => (
              <circle
                key={rIdx}
                cx={center}
                cy={center}
                r={radius * ringLevel}
                fill="none"
                stroke="#27272a"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
            ))}

            {scores.map((_, idx) => {
              const angle = idx * angleStep - Math.PI / 2;
              const x = center + radius * Math.cos(angle);
              const y = center + radius * Math.sin(angle);
              return (
                <line
                  key={idx}
                  x1={center}
                  y1={center}
                  x2={x}
                  y2={y}
                  stroke="#27272a"
                  strokeWidth="1"
                />
              );
            })}

            <polygon
              points={polygonPoints}
              fill="url(#radarFillGrad)"
              stroke="#34d399"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />

            {vertices.map((v, idx) => (
              <circle
                key={idx}
                cx={v.x}
                cy={v.y}
                r={v.item.score ? 4 : 2.5}
                fill={v.item.score ? '#34d399' : '#52525b'}
                stroke="#09090b"
                strokeWidth="1.5"
              />
            ))}

            {scores.map((item, idx) => {
              const angle = idx * angleStep - Math.PI / 2;
              const labelRadius = radius + 22;
              const x = center + labelRadius * Math.cos(angle);
              const y = center + labelRadius * Math.sin(angle);
              return (
                <text
                  key={idx}
                  x={x}
                  y={y}
                  fill="#a1a1aa"
                  fontSize="10"
                  fontWeight="600"
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="font-mono"
                >
                  <title>{`${item.competency_name}: ${item.score ? `L${item.score}` : 'not assessed'}`}</title>
                  {item.competency_name.length > 14
                    ? `${item.competency_name.slice(0, 12)}…`
                    : item.competency_name}
                </text>
              );
            })}
          </svg>
          <span className="mt-2 text-[11px] text-zinc-500 font-mono">
            Competency Mastery Radar (L1–L4)
          </span>
        </div>
      )}

      {/* Right: Horizontal Mastery Bar Chart */}
      <div className={`space-y-3 rounded-xl border border-zinc-800/80 bg-zinc-950/70 p-4 ${scores.length < 3 ? 'lg:col-span-2' : ''}`}>
        <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400 border-b border-zinc-800/80 pb-2">
          <span className="uppercase tracking-wider font-semibold text-zinc-300">Competency Breakdown</span>
          <span>Target: L3.0+</span>
        </div>
        <div className="space-y-3">
          {scores.map((sc) => {
            const pct = sc.score ? (sc.score / 4.0) * 100 : 0;
            const barColor =
              !sc.score
                ? 'bg-zinc-700'
                : sc.score >= 3.5
                ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                : sc.score >= 3
                ? 'bg-gradient-to-r from-emerald-600 to-emerald-400'
                : sc.score >= 2
                ? 'bg-gradient-to-r from-amber-500 to-yellow-400'
                : 'bg-gradient-to-r from-rose-600 to-rose-400';

            return (
              <div key={sc.competency_id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-zinc-200 truncate font-sans">{sc.competency_name}</span>
                  <span className="font-mono text-[11px] font-bold shrink-0 text-zinc-300">
                    {sc.score ? `L${sc.score} / 4` : 'Unassessed'}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-zinc-900 border border-zinc-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-700 ease-out ${barColor}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
