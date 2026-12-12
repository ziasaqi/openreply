import { narrationSeconds } from "./engine/analyze";
import { selectedShot } from "./hydrate";
import type { MusicCue, ShotKind } from "./schema";
import { SHOT_KINDS } from "./schema";
import type { Beat, MediaItem, Project } from "./types";

/**
 * Timeline model.
 *
 * Designed to map 1:1 onto DaVinci Resolve's scripting API later:
 *  - tracks  → timeline.AddTrack(type) / track indices (V1 = 1, V2 = 2 …)
 *  - clips   → mediaPool.AppendToTimeline([{ mediaPoolItem, startFrame, endFrame,
 *              trackIndex, recordFrame, mediaType }])
 *  - markers → timeline.AddMarker(frameId, color, name, note, duration)
 * All positions are integer frames at `fps`; record frames start at 0
 * (add the timeline's start timecode offset when importing).
 */

export type TrackId = "V1" | "V2" | "T1" | "A1" | "A2" | "A3";

export interface TimelineTrack {
  id: TrackId;
  type: "video" | "audio" | "subtitle";
  index: number;
  name: string;
}

export const TRACKS: TimelineTrack[] = [
  { id: "V1", type: "video", index: 1, name: "A-roll (on camera)" },
  { id: "V2", type: "video", index: 2, name: "B-roll" },
  { id: "T1", type: "subtitle", index: 1, name: "On-screen text" },
  { id: "A1", type: "audio", index: 1, name: "Voice-over / dialogue" },
  { id: "A2", type: "audio", index: 2, name: "Sound effects" },
  { id: "A3", type: "audio", index: 3, name: "Music" },
];

export type ClipSource =
  | { type: "library"; mediaId: string; name: string }
  | { type: "shot"; shotId: string; shotKind: ShotKind; title: string; footageIds: string[]; status: "todo" | "filmed" }
  | { type: "a-roll" }
  | { type: "generated"; description: string };

export interface TimelineClip {
  id: string;
  track: TrackId;
  /** Record position on the timeline. */
  recordFrame: number;
  durationFrames: number;
  beatId: string;
  beatIndex: number;
  label: string;
  source: ClipSource;
  transitionIn?: string;
  notes?: string;
  /** Music clips only: 0-10 intensity. */
  level?: number;
}

export type MarkerColor = "Red" | "Blue" | "Green" | "Yellow" | "Purple" | "Cyan";

export interface TimelineMarker {
  frame: number;
  color: MarkerColor;
  name: string;
  note: string;
  durationFrames: number;
}

export interface Timeline {
  fps: number;
  durationFrames: number;
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  markers: TimelineMarker[];
  segments: Array<{
    beatId: string;
    beatIndex: number;
    startFrame: number;
    endFrame: number;
    text: string;
    rollType: Beat["rollType"];
  }>;
}

export const MUSIC_LEVEL: Record<MusicCue, number> = {
  silence: 0,
  low: 3,
  build: 6,
  peak: 9,
  drop: 1,
  resolve: 5,
};

export function framesToTimecode(frames: number, fps: number): string {
  const f = Math.max(0, Math.round(frames));
  const ff = f % fps;
  const totalSec = Math.floor(f / fps);
  const ss = totalSec % 60;
  const mm = Math.floor(totalSec / 60) % 60;
  const hh = Math.floor(totalSec / 3600);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(hh)}:${p(mm)}:${p(ss)}:${p(ff)}`;
}

export function formatSeconds(sec: number): string {
  const s = Math.max(0, sec);
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(1).padStart(4, "0")}`;
}

export function beatDurationSec(beat: Beat): number {
  return narrationSeconds(beat.text);
}

export function buildTimeline(project: Project, library: MediaItem[] = []): Timeline {
  const fps = project.fps || 30;
  const clips: TimelineClip[] = [];
  const markers: TimelineMarker[] = [];
  const segments: Timeline["segments"] = [];
  let cursor = 0;
  let prevMusic: MusicCue | null = null;

  project.beats.forEach((beat, i) => {
    const dur = Math.round(beatDurationSec(beat) * fps);
    const start = cursor;
    const end = start + dur;
    segments.push({ beatId: beat.id, beatIndex: i, startFrame: start, endFrame: end, text: beat.text, rollType: beat.rollType });

    // Voice-over always spans the beat.
    clips.push({ id: `${beat.id}-vo`, track: "A1", recordFrame: start, durationFrames: dur, beatId: beat.id, beatIndex: i, label: beat.text, source: { type: "a-roll" } });

    const shot = selectedShot(beat);
    const libItem = beat.selected === "library" && beat.library ? library.find((m) => m.id === beat.library!.mediaId) : undefined;
    const bSource: ClipSource =
      beat.selected === "library" && beat.library
        ? { type: "library", mediaId: beat.library.mediaId, name: libItem?.name ?? "Library clip" }
        : { type: "shot", shotId: shot.id, shotKind: shot.kind, title: shot.title, footageIds: shot.footageIds, status: shot.status };
    const bLabel = bSource.type === "library" ? `Library · ${bSource.name}` : shot.title;

    if (beat.rollType === "A") {
      clips.push({ id: `${beat.id}-a`, track: "V1", recordFrame: start, durationFrames: dur, beatId: beat.id, beatIndex: i, label: "A-roll · to camera", source: { type: "a-roll" }, transitionIn: i === 0 ? undefined : "Cut" });
    } else if (beat.rollType === "AB") {
      const aLen = Math.max(Math.round(fps * 0.8), Math.round(dur * 0.45));
      clips.push({ id: `${beat.id}-a`, track: "V1", recordFrame: start, durationFrames: dur, beatId: beat.id, beatIndex: i, label: "A-roll · to camera", source: { type: "a-roll" } });
      clips.push({ id: `${beat.id}-b`, track: "V2", recordFrame: start + aLen, durationFrames: dur - aLen, beatId: beat.id, beatIndex: i, label: bLabel, source: bSource, transitionIn: "J-cut from A-roll", notes: shot.whatToFilm });
    } else {
      // B-roll covers the beat; long beats get a second angle for coverage.
      const shotFrames = Math.round(shot.durationSec * fps);
      if (dur > shotFrames + Math.round(fps * 1.5) && beat.selected !== "library") {
        const alt = SHOT_KINDS.map((k) => beat.alternatives[k]).find((s) => s.id !== shot.id)!;
        const first = Math.min(shotFrames, Math.round(dur * 0.6));
        clips.push({ id: `${beat.id}-b`, track: "V2", recordFrame: start, durationFrames: first, beatId: beat.id, beatIndex: i, label: bLabel, source: bSource, transitionIn: clips.length > 1 ? prevTransition(project, i) : undefined, notes: shot.whatToFilm });
        clips.push({ id: `${beat.id}-b2`, track: "V2", recordFrame: start + first, durationFrames: dur - first, beatId: beat.id, beatIndex: i, label: `${alt.title} (coverage)`, source: { type: "shot", shotId: alt.id, shotKind: alt.kind, title: alt.title, footageIds: alt.footageIds, status: alt.status }, transitionIn: shot.transition, notes: alt.whatToFilm });
      } else {
        clips.push({ id: `${beat.id}-b`, track: "V2", recordFrame: start, durationFrames: dur, beatId: beat.id, beatIndex: i, label: bLabel, source: bSource, transitionIn: prevTransition(project, i), notes: bSource.type === "shot" ? shot.whatToFilm : beat.library?.reason });
      }
    }

    if (beat.textOverlay) {
      clips.push({ id: `${beat.id}-t`, track: "T1", recordFrame: start, durationFrames: dur, beatId: beat.id, beatIndex: i, label: beat.textOverlay, source: { type: "generated", description: "On-screen text" } });
    }
    if (beat.sfx) {
      clips.push({ id: `${beat.id}-sfx`, track: "A2", recordFrame: start, durationFrames: Math.min(dur, Math.round(fps * 1.5)), beatId: beat.id, beatIndex: i, label: beat.sfx, source: { type: "generated", description: "Sound effect" } });
    }
    clips.push({ id: `${beat.id}-mus`, track: "A3", recordFrame: start, durationFrames: dur, beatId: beat.id, beatIndex: i, label: `${beat.music}${beat.musicNote ? ` — ${beat.musicNote}` : ""}`, source: { type: "generated", description: "Music bed" }, level: MUSIC_LEVEL[beat.music] });

    if (beat.music !== prevMusic) {
      markers.push({ frame: start, color: "Green", name: `Music: ${beat.music}`, note: beat.musicNote, durationFrames: 1 });
      prevMusic = beat.music;
    }
    if (beat.patternInterrupt.use) {
      markers.push({ frame: start, color: "Red", name: "Pattern interrupt", note: beat.patternInterrupt.idea, durationFrames: 1 });
    }
    if (beat.motionGraphics) {
      markers.push({ frame: start, color: "Blue", name: "Motion graphics", note: beat.motionGraphics, durationFrames: dur });
    }
    cursor = end;
  });

  return { fps, durationFrames: cursor, tracks: TRACKS, clips, markers, segments };
}

function prevTransition(project: Project, i: number): string | undefined {
  if (i === 0) return undefined;
  const prev = project.beats[i - 1];
  return selectedShot(prev).transition || "Cut";
}
