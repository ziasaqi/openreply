/**
 * Filming overlays for a 9:16 frame.
 * Safe zone follows the commonly used Instagram Reels guidance for
 * 1080×1920: keep key content out of the top ~220px, the bottom ~420px
 * (caption, audio, CTA) and the right ~120px (action buttons).
 */
export function ThirdsGrid() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <div className="absolute inset-y-0 left-1/3 w-px bg-white/35" />
      <div className="absolute inset-y-0 left-2/3 w-px bg-white/35" />
      <div className="absolute inset-x-0 top-1/3 h-px bg-white/35" />
      <div className="absolute inset-x-0 top-2/3 h-px bg-white/35" />
      {[
        ["33.333%", "33.333%"],
        ["66.666%", "33.333%"],
        ["33.333%", "66.666%"],
        ["66.666%", "66.666%"],
      ].map(([l, t]) => (
        <div key={`${l}${t}`} className="absolute h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/70" style={{ left: l, top: t }} />
      ))}
    </div>
  );
}

export function ReelsSafeZone() {
  const top = (220 / 1920) * 100;
  const bottom = (420 / 1920) * 100;
  const right = (120 / 1080) * 100;
  const left = (60 / 1080) * 100;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <div className="absolute inset-x-0 top-0 bg-black/45" style={{ height: `${top}%` }} />
      <div className="absolute inset-x-0 bottom-0 bg-black/45" style={{ height: `${bottom}%` }} />
      <div className="absolute right-0 bg-black/45" style={{ top: `${top}%`, bottom: `${bottom}%`, width: `${right}%` }} />
      <div className="absolute left-0 bg-black/30" style={{ top: `${top}%`, bottom: `${bottom}%`, width: `${left}%` }} />
      <div
        className="absolute border border-dashed border-white/60"
        style={{ top: `${top}%`, bottom: `${bottom}%`, left: `${left}%`, right: `${right}%` }}
      />
      <span className="absolute font-mono text-[9px] uppercase tracking-wider text-white/70" style={{ left: `${left + 2}%`, top: `${top + 1}%` }}>
        Reels safe zone
      </span>
      {/* Right-rail buttons and caption hints */}
      <div className="absolute flex flex-col items-center gap-[3.5%]" style={{ right: "2.5%", bottom: `${bottom + 2}%`, width: "7%" }}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="aspect-square w-full rounded-full border border-white/40" />
        ))}
      </div>
      <div className="absolute space-y-[2%]" style={{ left: `${left}%`, bottom: "8%", width: "60%" }}>
        <div className="h-[6px] w-1/2 rounded bg-white/35" />
        <div className="h-[6px] w-4/5 rounded bg-white/25" />
      </div>
    </div>
  );
}
