import type { Emotion } from "./schema";
import { EMOTION_NEIGHBOURS } from "./engine/vocabulary";
import type { Beat, MediaItem } from "./types";
import type { LibraryDigestItem } from "./schema";

const STOP = new Set(
  "the a an and or of to in on at for with your you my me i it is this that from into over under up down out as by be just then".split(" "),
);

export function tokens(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2 && !STOP.has(w))
      .map((w) => w.replace(/(ing|ed|s)$/, "")),
  );
}

function overlap(a: Set<string>, b: Set<string>): number {
  let n = 0;
  for (const w of a) if (b.has(w)) n++;
  return n;
}

export interface LibraryMatch {
  item: MediaItem;
  score: number;
  reason: string;
}

/** Score how well a tagged clip could carry a beat. */
export function scoreClip(beat: Beat, item: MediaItem): LibraryMatch | null {
  const tags = item.tags;
  if (!tags || item.tagSource === "pending") return null;
  let score = 0;
  const reasons: string[] = [];

  if (tags.emotion === beat.emotion) {
    score += 3;
    reasons.push(`same emotion (${beat.emotion})`);
  } else if (EMOTION_NEIGHBOURS[beat.emotion as Emotion]?.includes(tags.emotion)) {
    score += 1.5;
    reasons.push(`adjacent emotion (${tags.emotion})`);
  }

  const shots = Object.values(beat.alternatives);
  const shotText = shots.map((s) => `${s.whatToFilm} ${s.location} ${s.props.join(" ")}`).join(" ");
  const beatWords = tokens(`${shotText} ${beat.symbolism} ${beat.intention} ${beat.text}`);
  const clipWords = tokens(
    `${tags.description} ${tags.action} ${tags.subject} ${tags.environment} ${tags.storytellingPotential.join(" ")} ${item.name}`,
  );
  const shared = overlap(beatWords, clipWords);
  if (shared) {
    score += Math.min(4, shared * 0.8);
    reasons.push(`${shared} shared story detail${shared > 1 ? "s" : ""}`);
  }

  if (shots.some((s) => s.shotSize === tags.shotSize)) {
    score += 0.75;
  }
  if (shots.some((s) => tokens(s.location).size && overlap(tokens(s.location), tokens(tags.environment)) > 0)) {
    score += 1;
    reasons.push(`same setting (${tags.environment})`);
  }
  if (item.durationSec && item.durationSec < 1) score -= 1;
  if (score < 4) return null;
  return { item, score: Math.round(score * 10) / 10, reason: reasons.join(", ") };
}

export function bestLibraryMatch(beat: Beat, library: MediaItem[], exclude: Set<string> = new Set()) {
  let best: LibraryMatch | null = null;
  for (const item of library) {
    if (exclude.has(item.id) || item.kind !== "video") continue;
    const m = scoreClip(beat, item);
    if (m && (!best || m.score > best.score)) best = m;
  }
  return best;
}

export function rankLibrary(beat: Beat, library: MediaItem[]): LibraryMatch[] {
  return library
    .map((i) => scoreClip(beat, i))
    .filter((m): m is LibraryMatch => !!m)
    .sort((a, b) => b.score - a.score);
}

/** Compact catalogue sent to the AI director so it can reuse footage. */
export function libraryDigest(library: MediaItem[]): LibraryDigestItem[] {
  return library
    .filter((m) => m.kind === "video" && m.tags && m.tagSource !== "pending")
    .slice(0, 80)
    .map((m) => {
      const t = m.tags!;
      return {
        id: m.id,
        summary: `${t.description} | env: ${t.environment} | action: ${t.action} | ${t.shotSize}, ${t.cameraMovement} | emotion: ${t.emotion} | light: ${t.lighting}${m.durationSec ? ` | ${m.durationSec.toFixed(1)}s` : ""}`.slice(0, 400),
      };
    });
}
