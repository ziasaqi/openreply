"use client";

import clsx from "clsx";
import { useApp, useBlobUrl } from "@/lib/store";
import type { Beat, MediaItem, ReferenceImage, ShotPlan } from "@/lib/types";
import { FramingDiagram } from "./framing";

export type VisualKind = "library" | "footage" | "reference" | "diagram";

export function referenceLabel(r: ReferenceImage) {
  return r.source === "pexels" ? "Photo reference · Pexels" : r.source === "openai" ? "AI-generated reference" : "Your reference";
}

/** Decide what best represents a shot right now, most real first. */
export function useShotVisual(beat: Beat | null, shot: ShotPlan): { kind: VisualKind; media?: MediaItem; ref?: ReferenceImage } {
  const { media } = useApp();
  if (beat?.selected === "library" && beat.library) {
    const m = media.find((x) => x.id === beat.library!.mediaId);
    if (m) return { kind: "library", media: m };
  }
  const filmed = shot.footageIds.map((id) => media.find((m) => m.id === id)).find(Boolean);
  if (filmed) return { kind: "footage", media: filmed };
  if (shot.references[0]) return { kind: "reference", ref: shot.references[0] };
  return { kind: "diagram" };
}

export function ShotVisual({
  beat,
  shot,
  className,
  play = false,
  badge = true,
  forceDiagram = false,
}: {
  beat: Beat | null;
  shot: ShotPlan;
  className?: string;
  play?: boolean;
  badge?: boolean;
  forceDiagram?: boolean;
}) {
  const v = useShotVisual(beat, shot);
  const kind = forceDiagram ? "diagram" : v.kind;
  return (
    <div className={clsx("relative aspect-[9/16] overflow-hidden rounded-xl bg-[#0d0d0d]", className)}>
      {kind === "diagram" ? (
        <FramingDiagram {...shot} className="h-full w-full" />
      ) : kind === "reference" && v.ref ? (
        <RefImage r={v.ref} alt={shot.title} />
      ) : v.media ? (
        <MediaFill item={v.media} play={play} />
      ) : null}
      {badge ? (
        <span className="absolute bottom-1.5 left-1.5 rounded bg-black/65 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-white/85 backdrop-blur">
          {kind === "diagram" ? "Framing diagram" : kind === "reference" && v.ref ? referenceLabel(v.ref) : kind === "library" ? "Your footage" : "Filmed"}
        </span>
      ) : null}
    </div>
  );
}

export function RefImage({ r, alt, className }: { r: ReferenceImage; alt: string; className?: string }) {
  const blobUrl = useBlobUrl(r.blobKey);
  const src = r.blobKey ? blobUrl : r.url;
  if (!src) return <div className="h-full w-full animate-pulse bg-white/5" />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={clsx("h-full w-full object-cover", className)} draggable={false} />;
}

export function MediaFill({ item, play, className, controls }: { item: MediaItem; play?: boolean; className?: string; controls?: boolean }) {
  const url = useBlobUrl(play || item.kind === "image" ? item.blobKey : undefined);
  if (item.kind === "image") {
    // eslint-disable-next-line @next/next/no-img-element
    return url ? <img src={url} alt={item.name} className={clsx("h-full w-full object-cover", className)} /> : <Thumb item={item} className={className} />;
  }
  if (play && url) {
    return (
      <video
        src={url}
        poster={item.thumbnail}
        className={clsx("h-full w-full object-cover", className)}
        muted={!controls}
        autoPlay={!controls}
        loop={!controls}
        controls={controls}
        playsInline
      />
    );
  }
  return <Thumb item={item} className={className} />;
}

function Thumb({ item, className }: { item: MediaItem; className?: string }) {
  if (!item.thumbnail) return <div className={clsx("flex h-full w-full items-center justify-center text-[11px] text-mute", className)}>{item.name}</div>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={item.thumbnail} alt={item.name} className={clsx("h-full w-full object-cover", className)} draggable={false} />;
}
