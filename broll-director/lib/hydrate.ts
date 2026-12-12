import { uid, nowIso } from "./id";
import type { DirectorOutput, ShotKind, ShotSpec } from "./schema";
import { SHOT_KINDS } from "./schema";
import type { Beat, EngineKind, MediaItem, Project, ShotPlan } from "./types";
import { bestLibraryMatch, rankLibrary } from "./library-match";

export function toShotPlan(spec: ShotSpec, kind: ShotKind, origin: EngineKind | "edited"): ShotPlan {
  return {
    ...spec,
    durationSec: clampDuration(spec.durationSec),
    id: uid("shot"),
    kind,
    status: "todo",
    footageIds: [],
    references: [],
    origin,
  };
}

export function clampDuration(d: number): number {
  if (!Number.isFinite(d)) return 2;
  return Math.round(Math.min(8, Math.max(0.5, d)) * 10) / 10;
}

/** Turn a director output into project beats, linking existing footage first. */
export function buildBeats(
  output: DirectorOutput,
  engine: EngineKind,
  library: MediaItem[],
): Beat[] {
  const beats: Beat[] = output.beats.map((b) => {
    const { shots, libraryMediaId: _id, libraryReason: _reason, ...rest } = b;
    const alternatives = Object.fromEntries(
      SHOT_KINDS.map((k) => [k, toShotPlan(shots[k], k, engine)]),
    ) as Record<ShotKind, ShotPlan>;
    return {
      ...rest,
      intensity: Math.max(1, Math.min(10, Math.round(rest.intensity))),
      id: uid("beat"),
      alternatives,
      selected: "cinematic",
      notes: "",
    };
  });

  const used = new Set<string>();
  // 1. The AI director's picks (only accept IDs that really exist).
  output.beats.forEach((b, i) => {
    const pick = b.libraryMediaId && library.find((m) => m.id === b.libraryMediaId);
    if (pick && !used.has(pick.id)) {
      beats[i].library = { mediaId: pick.id, reason: b.libraryReason || "Matches this beat's emotion and action" };
      used.add(pick.id);
    }
  });

  // 2. Local matcher, assigned globally: strongest (beat, clip) pairs first.
  const pairs: Array<{ beat: number; match: NonNullable<ReturnType<typeof bestLibraryMatch>> }> = [];
  beats.forEach((beat, i) => {
    if (beat.library) return;
    for (const m of rankLibrary(beat, library)) pairs.push({ beat: i, match: m });
  });
  pairs.sort((a, b) => b.match.score - a.match.score);
  for (const { beat, match } of pairs) {
    if (beats[beat].library || used.has(match.item.id) || match.item.kind !== "video") continue;
    beats[beat].library = { mediaId: match.item.id, reason: match.reason, score: match.score };
    used.add(match.item.id);
  }

  for (const beat of beats) if (beat.library) beat.selected = "library";
  return beats;
}

export function newProject(title: string, script: string): Project {
  const t = nowIso();
  return { id: uid("proj"), title, script, createdAt: t, updatedAt: t, beats: [], fps: 30 };
}

export function applyDirection(
  project: Project,
  output: DirectorOutput,
  engine: EngineKind,
  library: MediaItem[],
  model?: string,
): Project {
  return {
    ...project,
    title: project.title?.trim() && project.title !== "Untitled" ? project.title : output.title,
    analysis: {
      logline: output.logline,
      throughline: output.throughline,
      hookStrategy: output.hookStrategy,
      visualMotif: output.visualMotif,
    },
    beats: buildBeats(output, engine, library),
    engine: { kind: engine, model, generatedAt: nowIso() },
    updatedAt: nowIso(),
  };
}

export function selectedShot(beat: Beat): ShotPlan {
  return beat.selected === "library" ? beat.alternatives.cinematic : beat.alternatives[beat.selected];
}
