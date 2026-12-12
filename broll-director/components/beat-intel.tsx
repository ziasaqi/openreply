"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { PRINCIPLE_LABELS } from "@/lib/schema";
import type { Beat } from "@/lib/types";
import { Chip, cx } from "./ui";

export function rollLabel(r: Beat["rollType"]) {
  return r === "A" ? "A-roll" : r === "B" ? "B-roll" : "A → B";
}

export function IntensityBar({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-[2px]" aria-label={`Intensity ${value} of 10`} title={`Intensity ${value}/10`}>
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={cx("h-2.5 w-[3px] rounded-[1px]", i < value ? "bg-white" : "bg-white/12")} />
      ))}
    </span>
  );
}

/** The script-intelligence readout for one beat. */
export function BeatIntel({ beat, index, defaultOpen = false }: { beat: Beat; index: number; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded-2xl border border-line bg-panel transition-colors hover:border-line-strong">
      <button className="flex w-full items-start gap-4 p-4 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="pt-0.5 font-mono text-[12px] text-mute">{String(index + 1).padStart(2, "0")}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] leading-relaxed">{beat.text}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {beat.connector !== "and" ? <Chip tone="solid">{beat.connector.toUpperCase()}</Chip> : null}
            <Chip>{beat.emotion}</Chip>
            <Chip tone="outline">{beat.narrativeRole}</Chip>
            <Chip tone="outline">{rollLabel(beat.rollType)}</Chip>
            {beat.patternInterrupt.use ? <Chip tone="outline">Pattern interrupt</Chip> : null}
            <span className="ml-1">
              <IntensityBar value={beat.intensity} />
            </span>
          </div>
        </div>
        <ChevronDown className={cx("mt-1 h-4 w-4 shrink-0 text-mute transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <dl className="grid gap-x-6 gap-y-4 border-t border-line px-4 py-4 pl-12 text-[13.5px] leading-relaxed sm:grid-cols-2">
          <Row k="Emotional intention" v={beat.intention} />
          <Row k="Narrative purpose" v={beat.narrativePurpose} />
          <Row k="Visual symbolism" v={beat.symbolism} />
          <Row k="What the visuals add" v={beat.narrationContrast} />
          <Row k={`Why ${rollLabel(beat.rollType)}`} v={beat.rollReason} />
          {beat.patternInterrupt.use ? <Row k="Pattern interrupt" v={beat.patternInterrupt.idea} /> : null}
          {beat.textOverlay ? <Row k="On-screen text" v={`“${beat.textOverlay}”`} /> : null}
          <Row k="Sound" v={[beat.sfx, `Music: ${beat.music}${beat.musicNote ? ` — ${beat.musicNote}` : ""}`].filter(Boolean).join(" · ")} />
          {beat.principles.length ? (
            <div className="sm:col-span-2">
              <dt className="label mb-1.5">Principles</dt>
              <dd className="flex flex-wrap gap-1.5">
                {beat.principles.map((p) => (
                  <Chip key={p} tone="outline">{PRINCIPLE_LABELS[p]}</Chip>
                ))}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <dt className="label mb-1">{k}</dt>
      <dd className="text-neutral-200">{v}</dd>
    </div>
  );
}
