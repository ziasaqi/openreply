import { describe, expect, it } from "vitest";
import { buildExampleProject } from "@/lib/example";
import { buildTimeline, framesToTimecode } from "@/lib/timeline";
import { exportCsv, exportJson, exportMarkdown } from "@/lib/export";
import { buildFilmingPlan } from "@/lib/filming";
import { buildBeats } from "@/lib/hydrate";
import { EXAMPLE_OUTPUT } from "@/lib/example";
import type { MediaItem } from "@/lib/types";

const project = buildExampleProject();

describe("timeline", () => {
  const t = buildTimeline(project);

  it("lays segments back to back with no gaps", () => {
    t.segments.forEach((s, i) => {
      if (i > 0) expect(s.startFrame).toBe(t.segments[i - 1].endFrame);
      expect(s.endFrame).toBeGreaterThan(s.startFrame);
    });
    expect(t.durationFrames).toBe(t.segments.at(-1)!.endFrame);
  });

  it("places A-roll on V1 and B-roll on V2 according to roll type", () => {
    const cta = project.beats.at(-1)!;
    expect(t.clips.some((c) => c.beatId === cta.id && c.track === "V1")).toBe(true);
    expect(t.clips.some((c) => c.beatId === cta.id && c.track === "V2")).toBe(false);
    const b = project.beats[2];
    expect(t.clips.some((c) => c.beatId === b.id && c.track === "V2")).toBe(true);
  });

  it("keeps B-roll clips inside their beat", () => {
    for (const c of t.clips) {
      const seg = t.segments[c.beatIndex];
      expect(c.recordFrame).toBeGreaterThanOrEqual(seg.startFrame);
      expect(c.recordFrame + c.durationFrames).toBeLessThanOrEqual(seg.endFrame);
    }
  });

  it("adds markers for pattern interrupts and music changes", () => {
    expect(t.markers.some((m) => m.color === "Red")).toBe(true);
    expect(t.markers.some((m) => m.name.startsWith("Music"))).toBe(true);
  });

  it("formats timecode", () => {
    expect(framesToTimecode(30 * 61 + 5, 30)).toBe("00:01:01:05");
  });
});

describe("exports", () => {
  it("JSON carries timeline and resolve mapping", () => {
    const j = exportJson(project);
    expect(j.schema).toBe("broll-director/storyboard@1");
    expect(j.beats).toHaveLength(project.beats.length);
    expect(j.resolve.appendToTimeline.length).toBeGreaterThan(0);
    expect(JSON.parse(JSON.stringify(j)).timeline.fps).toBe(30);
  });

  it("CSV has a header and one row per beat, with quoting", () => {
    const csv = exportCsv(project);
    const lines = csv.split("\n");
    expect(lines[0].startsWith("beat,start_tc")).toBe(true);
    expect(lines.length).toBe(project.beats.length + 1);
    expect(csv).toContain('"Six months ago, I had $4,012');
  });

  it("Markdown includes storyboard, filming plan and timeline", () => {
    const md = exportMarkdown(project);
    expect(md).toContain("## Storyboard");
    expect(md).toContain("## Filming plan");
    expect(md).toContain("## Edit timeline");
  });
});

describe("filming plan", () => {
  it("groups by location and setup and skips A-roll and library beats", () => {
    const plan = buildFilmingPlan(project);
    const keys = plan.groups.map((g) => g.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(plan.order.find((i) => project.beats[i.beatIndex].rollType === "A")).toBeUndefined();
    expect(plan.filmed).toBe(2);
    // shots in the same group share location + setup
    for (const g of plan.groups) for (const it of g.items) expect(it.shot.location).toBe(g.location);
  });
});

describe("library matching", () => {
  it("prefers existing footage that matches a beat", () => {
    const clip: MediaItem = {
      id: "media_1",
      name: "delete key night.mov",
      kind: "video",
      mime: "video/quicktime",
      size: 1,
      durationSec: 4,
      blobKey: "b",
      source: "upload",
      tagSource: "ai",
      createdAt: "",
      tags: {
        description: "Finger pressing the delete key on a keyboard at night, lit by the monitor",
        environment: "Home desk at night",
        action: "Finger presses delete key",
        cameraMovement: "Locked off",
        shotSize: "ECU",
        emotion: "determination",
        lighting: "Monitor light, dark room",
        subject: "Keyboard and finger",
        storytellingPotential: ["decision moment", "deleting features"],
      },
    };
    const beats = buildBeats(EXAMPLE_OUTPUT, "example", [clip]);
    const matched = beats.filter((b) => b.library?.mediaId === "media_1");
    expect(matched).toHaveLength(1);
    expect(matched[0].text).toContain("deleted every feature");
    expect(matched[0].selected).toBe("library");
  });
});
