import { selectedShot } from "./hydrate";
import type { Beat, Project, ShotPlan } from "./types";

export interface FilmingItem {
  beatId: string;
  beatIndex: number;
  beat: Beat;
  shot: ShotPlan;
}

export interface FilmingGroup {
  key: string;
  location: string;
  setup: string;
  items: FilmingItem[];
}

export interface FilmingPlan {
  groups: FilmingGroup[];
  /** Flat list in shooting order (group by group). */
  order: FilmingItem[];
  total: number;
  filmed: number;
}

function norm(s: string) {
  return s.trim().toLowerCase();
}

/**
 * Batch the shots that still need filming by location, then by camera setup,
 * so the creator moves the tripod as few times as possible. Beats that use
 * existing library footage or pure A-roll are skipped.
 */
export function buildFilmingPlan(project: Project, opts: { includeFilmed?: boolean } = {}): FilmingPlan {
  const includeFilmed = opts.includeFilmed ?? true;
  const byLoc = new Map<string, Map<string, FilmingGroup>>();
  let total = 0;
  let filmed = 0;

  project.beats.forEach((beat, beatIndex) => {
    if (beat.selected === "library" || beat.rollType === "A") return;
    const shot = selectedShot(beat);
    total++;
    if (shot.status === "filmed") filmed++;
    if (!includeFilmed && shot.status === "filmed") return;
    const locKey = norm(shot.location) || "anywhere";
    const setupKey = norm(shot.setup) || "default";
    if (!byLoc.has(locKey)) byLoc.set(locKey, new Map());
    const setups = byLoc.get(locKey)!;
    if (!setups.has(setupKey)) {
      setups.set(setupKey, { key: `${locKey}::${setupKey}`, location: shot.location || "Anywhere", setup: shot.setup || "Any setup", items: [] });
    }
    setups.get(setupKey)!.items.push({ beatId: beat.id, beatIndex, beat, shot });
  });

  // Locations with the most shots first; inside a location, locked-off setups
  // first (set the tripod once), moving shots after.
  const groups = [...byLoc.values()]
    .map((setups) => [...setups.values()].sort((a, b) => moving(a.setup) - moving(b.setup) || b.items.length - a.items.length))
    .sort((a, b) => sum(b) - sum(a))
    .flat();

  return { groups, order: groups.flatMap((g) => g.items), total, filmed };
}

function moving(setup: string) {
  return /moving|handheld|osmo|gimbal/i.test(setup) ? 1 : 0;
}

function sum(gs: FilmingGroup[]) {
  return gs.reduce((n, g) => n + g.items.length, 0);
}
