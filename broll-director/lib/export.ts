import { selectedShot } from "./hydrate";
import { PRINCIPLE_LABELS, SHOT_SIZE_LABELS } from "./schema";
import { buildFilmingPlan } from "./filming";
import { buildTimeline, framesToTimecode, type Timeline } from "./timeline";
import type { MediaItem, Project } from "./types";

export const EXPORT_SCHEMA = "broll-director/storyboard@1";

export function exportJson(project: Project, library: MediaItem[] = []) {
  const timeline = buildTimeline(project, library);
  return {
    schema: EXPORT_SCHEMA,
    exportedAt: new Date().toISOString(),
    project: {
      id: project.id,
      title: project.title,
      script: project.script,
      engine: project.engine ?? null,
      analysis: project.analysis ?? null,
      fps: timeline.fps,
      durationFrames: timeline.durationFrames,
      durationTimecode: framesToTimecode(timeline.durationFrames, timeline.fps),
    },
    beats: project.beats.map((b, i) => {
      const shot = selectedShot(b);
      const lib = b.library ? library.find((m) => m.id === b.library!.mediaId) : undefined;
      return {
        index: i + 1,
        id: b.id,
        text: b.text,
        emotion: b.emotion,
        intensity: b.intensity,
        intention: b.intention,
        narrativeRole: b.narrativeRole,
        narrativePurpose: b.narrativePurpose,
        connector: b.connector,
        symbolism: b.symbolism,
        rollType: b.rollType,
        rollReason: b.rollReason,
        narrationContrast: b.narrationContrast,
        patternInterrupt: b.patternInterrupt,
        principles: b.principles,
        textOverlay: b.textOverlay,
        sound: { sfx: b.sfx, music: b.music, musicNote: b.musicNote },
        motionGraphics: b.motionGraphics,
        selected: b.selected,
        library: b.library ? { ...b.library, name: lib?.name } : null,
        shot: stripShot(shot),
        alternatives: Object.fromEntries(Object.entries(b.alternatives).map(([k, s]) => [k, stripShot(s)])),
        notes: b.notes,
      };
    }),
    timeline,
    // Ready-to-map hints for a future DaVinci Resolve importer.
    resolve: resolveHints(timeline),
  };
}

function stripShot(s: Project["beats"][number]["alternatives"]["cinematic"]) {
  const { references, ...rest } = s;
  return {
    ...rest,
    references: references.map((r) => ({ source: r.source, url: r.url, attribution: r.attribution })),
  };
}

function resolveHints(t: Timeline) {
  return {
    frameRate: t.fps,
    resolution: { width: 1080, height: 1920 },
    tracks: t.tracks.map((tr) => ({ type: tr.type, index: tr.index, name: tr.name })),
    appendToTimeline: t.clips
      .filter((c) => c.track === "V1" || c.track === "V2")
      .map((c) => ({
        trackIndex: c.track === "V1" ? 1 : 2,
        recordFrame: c.recordFrame,
        durationFrames: c.durationFrames,
        startFrame: 0,
        endFrame: c.durationFrames - 1,
        mediaRef: c.source,
        clipName: c.label,
      })),
    markers: t.markers.map((m) => ({ frameId: m.frame, color: m.color, name: m.name, note: m.note, duration: m.durationFrames })),
  };
}

function csvCell(v: unknown): string {
  const s = v === undefined || v === null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportCsv(project: Project, library: MediaItem[] = []): string {
  const t = buildTimeline(project, library);
  const header = [
    "beat", "start_tc", "end_tc", "duration_s", "roll", "script", "emotion", "intensity", "selection",
    "shot_title", "what_to_film", "camera_angle", "camera_movement", "subject_movement", "expression",
    "shot_size", "composition", "lighting", "location", "setup", "transition", "text_overlay", "sfx",
    "music", "motion_graphics", "pattern_interrupt", "status", "library_clip",
  ];
  const rows = project.beats.map((b, i) => {
    const seg = t.segments[i];
    const s = selectedShot(b);
    const lib = b.library ? library.find((m) => m.id === b.library!.mediaId) : undefined;
    return [
      i + 1,
      framesToTimecode(seg.startFrame, t.fps),
      framesToTimecode(seg.endFrame, t.fps),
      ((seg.endFrame - seg.startFrame) / t.fps).toFixed(2),
      b.rollType,
      b.text,
      b.emotion,
      b.intensity,
      b.selected,
      s.title,
      s.whatToFilm,
      s.cameraAngle,
      s.cameraMovement,
      s.subjectMovement,
      s.expression,
      s.shotSize,
      s.composition,
      s.lighting,
      s.location,
      s.setup,
      s.transition,
      b.textOverlay,
      b.sfx,
      `${b.music}${b.musicNote ? ` — ${b.musicNote}` : ""}`,
      b.motionGraphics,
      b.patternInterrupt.use ? b.patternInterrupt.idea : "",
      s.status,
      b.selected === "library" ? lib?.name ?? b.library?.mediaId ?? "" : "",
    ].map(csvCell).join(",");
  });
  return [header.join(","), ...rows].join("\n");
}

export function exportMarkdown(project: Project, library: MediaItem[] = []): string {
  const t = buildTimeline(project, library);
  const lines: string[] = [];
  lines.push(`# ${project.title}`);
  lines.push("");
  const dur = framesToTimecode(t.durationFrames, t.fps);
  lines.push(`_${project.beats.length} beats · ${dur} · ${t.fps} fps · directed by ${project.engine?.kind === "claude" ? `Claude (${project.engine.model})` : project.engine?.kind === "example" ? "the example director" : "the built-in rule-based director"}_`);
  lines.push("");
  if (project.analysis) {
    const a = project.analysis;
    lines.push("## Direction");
    lines.push("");
    lines.push(`- **Logline:** ${a.logline}`);
    lines.push(`- **Emotional arc:** ${a.throughline}`);
    lines.push(`- **Hook:** ${a.hookStrategy}`);
    lines.push(`- **Visual motif:** ${a.visualMotif.object} — ${a.visualMotif.meaning} (planted in beat ${a.visualMotif.plantBeat}, pays off in beat ${a.visualMotif.payoffBeat})`);
    lines.push("");
  }
  lines.push("## Storyboard");
  lines.push("");
  project.beats.forEach((b, i) => {
    const seg = t.segments[i];
    const s = selectedShot(b);
    const lib = b.library ? library.find((m) => m.id === b.library!.mediaId) : undefined;
    lines.push(`### ${i + 1}. ${b.selected === "library" ? `Library: ${lib?.name ?? "existing clip"}` : s.title}  \`${framesToTimecode(seg.startFrame, t.fps)}\``);
    lines.push("");
    lines.push(`> ${b.text}`);
    lines.push("");
    lines.push(`**${b.emotion}** · intensity ${b.intensity}/10 · ${b.narrativeRole} · ${b.connector.toUpperCase()} · ${b.rollType === "A" ? "A-roll" : b.rollType === "B" ? "B-roll" : "A-roll → B-roll"}`);
    lines.push("");
    lines.push(`- **Intention:** ${b.intention}`);
    lines.push(`- **Why this visual:** ${b.narrationContrast}`);
    if (b.selected === "library" && b.library) lines.push(`- **Existing footage:** ${lib?.name ?? b.library.mediaId} — ${b.library.reason}`);
    lines.push(`- **Film:** ${s.whatToFilm}`);
    lines.push(`- **Camera:** ${SHOT_SIZE_LABELS[s.shotSize]}, ${s.cameraAngle}. ${s.cameraMovement}.`);
    lines.push(`- **Subject:** ${s.subjectMovement}. ${s.expression}.`);
    lines.push(`- **Composition:** ${s.composition}`);
    lines.push(`- **Light:** ${s.lighting}`);
    lines.push(`- **Where / rig:** ${s.location} · ${s.setup}`);
    lines.push(`- **Duration:** ${s.durationSec}s · **Transition out:** ${s.transition}`);
    lines.push(`- **Psychology:** ${s.psychology}`);
    if (b.textOverlay) lines.push(`- **On-screen text:** "${b.textOverlay}"`);
    if (b.sfx) lines.push(`- **SFX:** ${b.sfx}`);
    lines.push(`- **Music:** ${b.music}${b.musicNote ? ` — ${b.musicNote}` : ""}`);
    if (b.motionGraphics) lines.push(`- **Motion graphics:** ${b.motionGraphics}`);
    if (b.patternInterrupt.use) lines.push(`- **Pattern interrupt:** ${b.patternInterrupt.idea}`);
    if (b.principles.length) lines.push(`- **Principles:** ${b.principles.map((p) => PRINCIPLE_LABELS[p]).join(", ")}`);
    lines.push(`- **Status:** ${s.status === "filmed" ? "✅ filmed" : "☐ to film"}`);
    if (b.notes) lines.push(`- **Notes:** ${b.notes}`);
    lines.push("");
  });

  lines.push("## Filming plan (grouped by location & setup)");
  lines.push("");
  const plan = buildFilmingPlan(project);
  plan.groups.forEach((g, gi) => {
    lines.push(`### Setup ${gi + 1}: ${g.location} — ${g.setup}`);
    lines.push("");
    g.items.forEach((it) => {
      lines.push(`- [${it.shot.status === "filmed" ? "x" : " "}] Beat ${it.beatIndex + 1}: **${it.shot.title}** — ${it.shot.whatToFilm}`);
    });
    lines.push("");
  });

  lines.push("## Edit timeline");
  lines.push("");
  lines.push("| Time | Track | Clip | Transition |");
  lines.push("| --- | --- | --- | --- |");
  t.clips
    .filter((c) => c.track === "V1" || c.track === "V2")
    .sort((a, b) => a.recordFrame - b.recordFrame || a.track.localeCompare(b.track))
    .forEach((c) => {
      lines.push(`| ${framesToTimecode(c.recordFrame, t.fps)} | ${c.track} | ${c.label.replace(/\|/g, "/")} | ${c.transitionIn ?? ""} |`);
    });
  lines.push("");
  if (t.markers.length) {
    lines.push("### Markers");
    lines.push("");
    t.markers.forEach((m) => lines.push(`- \`${framesToTimecode(m.frame, t.fps)}\` **${m.name}** (${m.color}) — ${m.note}`));
    lines.push("");
  }
  return lines.join("\n");
}

export function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "storyboard";
}
