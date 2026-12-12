"use client";

import { useMemo, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { useApp } from "@/lib/store";
import { buildTimeline, framesToTimecode, type MarkerColor, type TimelineClip, type TrackId } from "@/lib/timeline";
import { selectedShot } from "@/lib/hydrate";
import type { Project } from "@/lib/types";
import { Button, Chip, cx } from "./ui";
import { rollLabel } from "./beat-intel";

const TRACK_STYLE: Record<TrackId, string> = {
  V1: "bg-neutral-200 text-black",
  V2: "bg-white text-black",
  T1: "bg-neutral-700 text-white",
  A1: "bg-neutral-800 text-neutral-200",
  A2: "bg-neutral-800 text-neutral-300 border border-dashed border-neutral-600",
  A3: "bg-neutral-900 text-neutral-300",
};

const MARKER_DOT: Record<MarkerColor, string> = {
  Red: "bg-red-400",
  Blue: "bg-sky-400",
  Green: "bg-emerald-400",
  Yellow: "bg-yellow-300",
  Purple: "bg-purple-400",
  Cyan: "bg-cyan-300",
};

export function TimelineView({ project, onOpenBeat }: { project: Project; onOpenBeat: (id: string) => void }) {
  const { media } = useApp();
  const t = useMemo(() => buildTimeline(project, media), [project, media]);
  const [pxPerSec, setPxPerSec] = useState(46);
  const width = Math.max(320, (t.durationFrames / t.fps) * pxPerSec);
  const x = (f: number) => (f / t.fps) * pxPerSec;
  const seconds = Math.ceil(t.durationFrames / t.fps);
  const tickEvery = pxPerSec < 30 ? 5 : pxPerSec < 60 ? 2 : 1;

  const byTrack = (id: TrackId) => t.clips.filter((c) => c.track === id);

  return (
    <div className="flex flex-col gap-8">
      <section aria-label="Multi-track timeline">
        <div className="mb-3 flex items-center gap-2">
          <span className="label">Edit · {framesToTimecode(t.durationFrames, t.fps).slice(3)} @ {t.fps}fps</span>
          <div className="ml-auto flex items-center gap-1">
            <Button size="icon" variant="ghost" aria-label="Zoom out" onClick={() => setPxPerSec((p) => Math.max(16, p - 12))}>
              <Minus className="h-4 w-4" />
            </Button>
            <Button size="icon" variant="ghost" aria-label="Zoom in" onClick={() => setPxPerSec((p) => Math.min(140, p + 12))}>
              <Plus className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="flex overflow-hidden rounded-2xl border border-line bg-panel">
          <div className="w-[72px] shrink-0 border-r border-line md:w-[132px]">
            <div className="h-7 border-b border-line" />
            <div className="h-5 border-b border-line" />
            {t.tracks.map((tr) => (
              <div key={tr.id} className="flex h-11 items-center gap-1.5 border-b border-line px-2 last:border-b-0">
                <span className="font-mono text-[11px] text-fg">{tr.id}</span>
                <span className="hidden truncate text-[11px] text-mute md:inline">{tr.name}</span>
              </div>
            ))}
          </div>
          <div className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain">
            <div className="relative" style={{ width }}>
              {/* ruler */}
              <div className="relative h-7 border-b border-line">
                {Array.from({ length: Math.floor(seconds / tickEvery) + 1 }, (_, k) => k * tickEvery).map((s) => (
                  <span key={s} className="absolute top-0 h-full border-l border-line pl-1 font-mono text-[10px] leading-7 text-mute" style={{ left: s * pxPerSec }}>
                    {Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}
                  </span>
                ))}
              </div>
              {/* markers */}
              <div className="relative h-5 border-b border-line">
                {t.markers.map((m, k) => (
                  <span
                    key={k}
                    title={`${m.name}${m.note ? ` — ${m.note}` : ""}`}
                    className={cx("absolute top-1.5 h-2 w-2 -translate-x-1 rotate-45", MARKER_DOT[m.color])}
                    style={{ left: x(m.frame) + k * 0 }}
                  />
                ))}
              </div>
              {t.tracks.map((tr) => (
                <div key={tr.id} className="relative h-11 border-b border-line last:border-b-0">
                  {tr.id === "A3" ? <MusicCurve clips={byTrack("A3")} x={x} /> : null}
                  {byTrack(tr.id).map((c) => (
                    <button
                      key={c.id}
                      onClick={() => onOpenBeat(c.beatId)}
                      title={`${c.label}${c.transitionIn ? ` · in: ${c.transitionIn}` : ""}`}
                      className={cx(
                        "absolute top-1.5 flex h-8 items-center overflow-hidden rounded-md px-1.5 text-left text-[10.5px] font-medium leading-tight transition-opacity hover:opacity-85",
                        TRACK_STYLE[tr.id],
                        tr.id === "A3" && "bg-transparent",
                        c.source.type === "shot" && c.source.status === "todo" && tr.id === "V2" && "bg-neutral-300",
                      )}
                      style={{ left: x(c.recordFrame) + 1, width: Math.max(4, x(c.durationFrames) - 2) }}
                    >
                      <span className="truncate">{tr.id === "A3" ? "" : clipText(c)}</span>
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[11.5px] text-mute">
          <Legend dot="bg-emerald-400" label="Music change" />
          <Legend dot="bg-red-400" label="Pattern interrupt" />
          <Legend dot="bg-sky-400" label="Motion graphics" />
          <span>Lighter B-roll = not filmed yet · tap a clip to open its beat</span>
        </div>
      </section>

      <section aria-label="Editing instructions">
        <div className="label mb-3">Editing instructions</div>
        <ol className="flex flex-col gap-2">
          {project.beats.map((b, i) => {
            const seg = t.segments[i];
            const shot = selectedShot(b);
            const lib = b.selected === "library" && b.library ? media.find((m) => m.id === b.library!.mediaId) : undefined;
            const vClips = t.clips.filter((c) => c.beatId === b.id && (c.track === "V1" || c.track === "V2"));
            return (
              <li key={b.id}>
                <button onClick={() => onOpenBeat(b.id)} className="w-full rounded-xl border border-line bg-panel p-3.5 text-left transition-colors hover:border-line-strong md:p-4">
                  <div className="flex items-center gap-2 font-mono text-[11px] text-mute">
                    <span className="text-fg">{String(i + 1).padStart(2, "0")}</span>
                    <span>
                      {framesToTimecode(seg.startFrame, t.fps).slice(3)} → {framesToTimecode(seg.endFrame, t.fps).slice(3)}
                    </span>
                    <Chip tone="outline" className="ml-auto">{rollLabel(b.rollType)}</Chip>
                  </div>
                  <p className="mt-2 text-[14px] leading-snug">“{b.text}”</p>
                  <dl className="mt-3 grid gap-x-6 gap-y-2 text-[12.5px] leading-snug sm:grid-cols-2">
                    <Row k="Picture" v={vClips.map((c) => `${c.track} ${c.label}${c.transitionIn ? ` (in: ${c.transitionIn})` : ""}`).join(" · ") || (lib ? lib.name : shot.title)} />
                    <Row k="Transition out" v={b.selected === "library" ? "Cut" : shot.transition} />
                    {b.textOverlay ? <Row k="On-screen text" v={`“${b.textOverlay}”`} /> : null}
                    {b.sfx ? <Row k="Sound effect" v={b.sfx} /> : null}
                    <Row k="Music" v={`${b.music}${b.musicNote ? ` — ${b.musicNote}` : ""}`} />
                    {b.motionGraphics ? <Row k="Motion graphics" v={b.motionGraphics} /> : null}
                    {b.patternInterrupt.use ? <Row k="Pattern interrupt" v={b.patternInterrupt.idea} /> : null}
                  </dl>
                </button>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}

function clipText(c: TimelineClip) {
  if (c.track === "V1") return "A-roll";
  return c.label;
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-mute">{k}</dt>
      <dd className="text-dim">{v}</dd>
    </div>
  );
}

function Legend({ dot, label }: { dot: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cx("h-2 w-2 rotate-45", dot)} />
      {label}
    </span>
  );
}

function MusicCurve({ clips, x }: { clips: TimelineClip[]; x: (f: number) => number }) {
  if (!clips.length) return null;
  const end = clips[clips.length - 1];
  const w = x(end.recordFrame + end.durationFrames);
  const y = (lvl = 0) => 40 - (lvl / 10) * 32;
  let d = "";
  clips.forEach((c, k) => {
    const x0 = x(c.recordFrame);
    const x1 = x(c.recordFrame + c.durationFrames);
    const yy = y(c.level);
    d += k === 0 ? `M ${x0} ${yy}` : ` L ${x0 + 6} ${yy}`;
    d += ` L ${x1} ${yy}`;
  });
  return (
    <svg className="pointer-events-none absolute inset-0 h-full" width={w} viewBox={`0 0 ${w} 44`} preserveAspectRatio="none" aria-hidden>
      <path d={`${d} L ${w} 44 L 0 44 Z`} fill="rgba(255,255,255,0.06)" />
      <path d={d} fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth={1.25} />
    </svg>
  );
}
