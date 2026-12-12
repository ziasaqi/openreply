"use client";

import type { Beat, Project } from "@/lib/types";

/** Intensity per beat, with the turn, pattern interrupts and the motif marked. */
export function ArcChart({ beats, motif }: { beats: Beat[]; motif?: NonNullable<Project["analysis"]>["visualMotif"] }) {
  const W = 640;
  const H = 150;
  const padX = 18;
  const top = 18;
  const bottom = 40;
  const n = beats.length;
  if (!n) return null;
  const x = (i: number) => (n === 1 ? W / 2 : padX + (i * (W - padX * 2)) / (n - 1));
  const y = (v: number) => top + (1 - (v - 1) / 9) * (H - top - bottom);
  const pts = beats.map((b, i) => [x(i), y(b.intensity)] as const);
  const path = pts.reduce((d, [px, py], i) => {
    if (i === 0) return `M ${px} ${py}`;
    const [qx, qy] = pts[i - 1];
    const mx = (qx + px) / 2;
    return `${d} C ${mx} ${qy}, ${mx} ${py}, ${px} ${py}`;
  }, "");
  const area = `${path} L ${pts[n - 1][0]} ${H - bottom} L ${pts[0][0]} ${H - bottom} Z`;

  return (
    <div className="-mx-1 overflow-x-auto no-scrollbar">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full min-w-[520px]" role="img" aria-label="Emotional intensity across beats">
        <defs>
          <linearGradient id="arc-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.16" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[2.5, 5, 7.5].map((v) => (
          <line key={v} x1={padX} x2={W - padX} y1={y(v)} y2={y(v)} stroke="#fff" strokeOpacity="0.05" />
        ))}
        <path d={area} fill="url(#arc-fill)" />
        <path d={path} fill="none" stroke="#fff" strokeWidth="1.5" />
        {beats.map((b, i) => {
          const isMotif = motif && (motif.plantBeat === i + 1 || motif.payoffBeat === i + 1);
          return (
            <g key={b.id}>
              {b.connector === "but" ? <line x1={x(i)} x2={x(i)} y1={top - 6} y2={H - bottom} stroke="#fff" strokeOpacity="0.25" strokeDasharray="2 3" /> : null}
              <circle cx={x(i)} cy={y(b.intensity)} r={b.patternInterrupt.use ? 4.5 : 3} fill={b.patternInterrupt.use ? "#0a0a0a" : "#fff"} stroke="#fff" strokeWidth="1.5" />
              {isMotif ? <rect x={x(i) - 3} y={H - bottom + 6} width="6" height="6" transform={`rotate(45 ${x(i)} ${H - bottom + 9})`} fill="#fff" /> : null}
              <text x={x(i) + (i === 0 && n > 1 ? -6 : i === n - 1 && n > 1 ? 6 : 0)} y={H - 12} textAnchor={i === 0 && n > 1 ? "start" : i === n - 1 && n > 1 ? "end" : "middle"} fontSize="9.5" fill="#8a8a8a" fontFamily="ui-monospace, monospace">
                {String(i + 1).padStart(2, "0")}
              </text>
              <text x={x(i) + (i === 0 && n > 1 ? -6 : i === n - 1 && n > 1 ? 6 : 0)} y={H - 2} textAnchor={i === 0 && n > 1 ? "start" : i === n - 1 && n > 1 ? "end" : "middle"} fontSize="8.5" fill="#bdbdbd">
                {b.emotion}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-1 text-[11px] text-mute">
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-white" /> intensity</span>
        <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full border border-white" /> pattern interrupt</span>
        <span className="flex items-center gap-1.5"><span className="h-0 w-3 border-t border-dashed border-white/50" /> “but” turn</span>
        <span className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rotate-45 bg-white" /> motif plant / payoff</span>
      </div>
    </div>
  );
}
