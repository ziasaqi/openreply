"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Subtitles } from "lucide-react";
import { selectedShot } from "@/lib/hydrate";
import { beatDurationSec } from "@/lib/timeline";
import { SHOT_KIND_LABELS, SHOT_SIZE_LABELS } from "@/lib/schema";
import type { Project } from "@/lib/types";
import { ShotVisual } from "./shot-visual";
import { Button, Chip, cx } from "./ui";
import { rollLabel } from "./beat-intel";

/**
 * Animatic: plays the storyboard in order, each beat held for its estimated
 * narration length, with the on-screen text and narration as subtitles.
 */
export function SequencePlayer({ project, onOpenBeat }: { project: Project; onOpenBeat: (id: string) => void }) {
  const beats = project.beats;
  const durations = beats.map((b) => beatDurationSec(b));
  const total = durations.reduce((a, b) => a + b, 0);

  const starts = durations.map((_, k) => durations.slice(0, k).reduce((a, b) => a + b, 0));

  // One clock for the whole sequence; the beat is derived from it.
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [subs, setSubs] = useState(true);
  const tRef = useRef(0);
  const totalRef = useRef(total);
  useEffect(() => {
    totalRef.current = total;
  }, [total]);

  const seek = (sec: number) => {
    tRef.current = Math.max(0, Math.min(total, sec));
    setT(tRef.current);
  };

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last: number | null = null;
    const tick = (now: number) => {
      const dt = last == null ? 0 : (now - last) / 1000;
      last = now;
      tRef.current = Math.min(totalRef.current, tRef.current + dt);
      setT(tRef.current);
      if (tRef.current >= totalRef.current) {
        setPlaying(false);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const ended = t >= total - 1e-3;
  let i = starts.findIndex((s0, k) => t >= s0 && t < s0 + durations[k]);
  if (i < 0) i = beats.length - 1;
  const beat = beats[i];
  const shot = selectedShot(beat);
  const dur = durations[i] ?? 1;
  const elapsed = Math.min(dur, t - starts[i]);
  const at = t;

  const go = (n: number) => seek(starts[Math.max(0, Math.min(beats.length - 1, n))] ?? 0);
  const toggle = () => {
    if (ended) {
      seek(0);
      setPlaying(true);
    } else setPlaying((p) => !p);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input,textarea,select")) return;
      if (e.key === " ") {
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowRight") go(i + 1);
      else if (e.key === "ArrowLeft") go(i - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-[minmax(0,380px)_1fr] md:items-start">
      <div className="mx-auto w-full max-w-[min(380px,calc((100dvh-240px)*0.5625))]">
        <div className="relative overflow-hidden rounded-2xl border border-line bg-black">
          <ShotVisual key={`${beat.id}-${shot.id}`} beat={beat} shot={shot} play className="rounded-none" />

          {/* story-style progress */}
          <div className="absolute inset-x-2 top-2 flex gap-1" aria-hidden>
            {beats.map((b, k) => (
              <div key={b.id} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/25" style={{ flexGrow: durations[k] }}>
                <div
                  className="h-full bg-white"
                  style={{ width: k < i ? "100%" : k > i ? "0%" : `${Math.min(100, (elapsed / dur) * 100)}%` }}
                />
              </div>
            ))}
          </div>

          {beat.textOverlay ? (
            <div className="pointer-events-none absolute inset-x-6 top-[18%] text-center">
              <span key={beat.id} className="animate-fade-up inline-block rounded-md bg-black/55 px-2.5 py-1 text-[17px] font-semibold tracking-tight text-white backdrop-blur-sm">
                {beat.textOverlay}
              </span>
            </div>
          ) : null}

          {subs ? (
            <div className="pointer-events-none absolute inset-x-4 bottom-[24%] text-center">
              <p className="inline rounded bg-black/70 box-decoration-clone px-1.5 py-0.5 text-[13.5px] leading-[1.7] text-white">{beat.text}</p>
            </div>
          ) : null}

          {/* tap zones */}
          <button className="absolute inset-y-0 left-0 w-1/3" aria-label="Previous beat" onClick={() => go(i - 1)} />
          <button className="absolute inset-y-0 left-1/3 w-1/3" aria-label="Toggle playback" onClick={toggle} />
          <button className="absolute inset-y-0 right-0 w-1/3" aria-label="Next beat" onClick={() => go(i + 1)} />

          {!playing ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/60 backdrop-blur">
                {ended ? <RotateCcw className="h-6 w-6" /> : <Play className="ml-0.5 h-6 w-6" />}
              </span>
            </div>
          ) : null}
        </div>

        <div className="mt-3 flex items-center gap-2">
          <Button size="icon" variant="ghost" onClick={() => go(i - 1)} aria-label="Previous beat" disabled={i === 0}>
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <Button size="sm" variant="primary" onClick={toggle} className="min-w-24 justify-center">
            {playing ? <Pause className="h-4 w-4" /> : ended ? <RotateCcw className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {playing ? "Pause" : ended ? "Replay" : "Play"}
          </Button>
          <Button size="icon" variant="ghost" onClick={() => go(i + 1)} aria-label="Next beat" disabled={i === beats.length - 1}>
            <ChevronRight className="h-5 w-5" />
          </Button>
          <span className="ml-auto font-mono text-[12px] text-dim">
            {fmt(at)} / {fmt(total)}
          </span>
          <Button size="icon" variant={subs ? "secondary" : "ghost"} onClick={() => setSubs((s) => !s)} aria-label="Toggle narration subtitles" aria-pressed={subs}>
            <Subtitles className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className="min-w-0">
        <div className="label">Beat {i + 1} of {beats.length}</div>
        <h2 className="mt-1.5 text-[20px] font-semibold tracking-tight">{beat.selected === "library" ? "Your footage" : shot.title}</h2>
        <div className="mt-2 flex flex-wrap gap-1">
          <Chip tone="solid">{beat.selected === "library" ? "Library" : SHOT_KIND_LABELS[beat.selected]}</Chip>
          {beat.selected !== "library" ? <Chip tone="outline">{SHOT_SIZE_LABELS[shot.shotSize]}</Chip> : null}
          <Chip tone="outline">{rollLabel(beat.rollType)}</Chip>
          <Chip tone="muted">{beat.emotion} · {beat.intensity}/10</Chip>
        </div>
        <p className="mt-3 text-[14px] leading-relaxed text-dim">{beat.selected === "library" ? beat.library?.reason : shot.whatToFilm}</p>
        <p className="mt-3 text-[13px] leading-relaxed text-mute">
          <span className="text-dim">Why: </span>
          {beat.intention}
        </p>
        <Button size="sm" variant="outline" className="mt-4" onClick={() => onOpenBeat(beat.id)}>
          Open shot
        </Button>

        <ol className="mt-6 grid grid-cols-5 gap-1.5 sm:grid-cols-6 md:grid-cols-5 lg:grid-cols-6" aria-label="Sequence">
          {beats.map((b, k) => (
            <li key={b.id}>
              <button
                onClick={() => go(k)}
                className={cx("block w-full rounded-lg ring-offset-2 ring-offset-ink transition", k === i ? "ring-2 ring-white" : "opacity-60 hover:opacity-100")}
                aria-label={`Jump to beat ${k + 1}`}
                aria-current={k === i}
              >
                <ShotVisual beat={b} shot={selectedShot(b)} badge={false} className="rounded-lg" />
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function fmt(s: number) {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
}
