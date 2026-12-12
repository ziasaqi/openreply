import { describe, expect, it } from "vitest";
import { analyzeBeats, segmentScript, narrationSeconds } from "@/lib/engine/analyze";
import { directOffline, regenerateOffline } from "@/lib/engine/direct";
import { DirectorOutput, SHOT_KINDS } from "@/lib/schema";
import { DEFAULT_PROFILE } from "@/lib/profile-default";
import { EXAMPLE_OUTPUT, EXAMPLE_SCRIPT } from "@/lib/example";

describe("segmentation", () => {
  it("keeps punchlines as their own beat", () => {
    const beats = segmentScript("Every morning I'd open the dashboard, hoping the number had changed.\nIt never did.");
    expect(beats).toEqual(["Every morning I'd open the dashboard, hoping the number had changed.", "It never did."]);
  });

  it("covers the whole script in order with no loss", () => {
    const beats = segmentScript(EXAMPLE_SCRIPT);
    const norm = (s: string) => s.replace(/\s+/g, " ").trim();
    expect(norm(beats.join(" "))).toBe(norm(EXAMPLE_SCRIPT));
    expect(beats.length).toBeGreaterThanOrEqual(8);
  });

  it("caps beat count by merging the shortest neighbours", () => {
    const long = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} is here.`).join(" ");
    expect(segmentScript(long, 12).length).toBe(12);
  });

  it("estimates narration time", () => {
    expect(narrationSeconds("one two three four five six seven eight nine ten eleven")).toBeGreaterThan(3.5);
  });
});

describe("analysis", () => {
  it("assigns hook, turn and cta roles and but/therefore connectors", () => {
    const a = analyzeBeats([
      "Six months ago I had nothing.",
      "Every day was the same.",
      "But one night everything changed.",
      "So I rebuilt it from scratch.",
      "Follow for part two.",
    ]);
    expect(a[0].narrativeRole).toBe("hook");
    expect(a[2].connector).toBe("but");
    expect(a[2].narrativeRole).toBe("turn");
    expect(a[3].connector).toBe("therefore");
    expect(a[4].narrativeRole).toBe("cta");
    a.forEach((b) => expect(b.intensity).toBeGreaterThanOrEqual(1));
  });
});

describe("offline director", () => {
  const out = directOffline(EXAMPLE_SCRIPT, DEFAULT_PROFILE);

  it("produces schema-valid output", () => {
    expect(DirectorOutput.safeParse(out).success).toBe(true);
  });

  it("gives every beat three distinct alternatives with full direction", () => {
    for (const b of out.beats) {
      const titles = SHOT_KINDS.map((k) => b.shots[k].title);
      expect(new Set(titles).size).toBe(3);
      for (const k of SHOT_KINDS) {
        const s = b.shots[k];
        expect(s.whatToFilm.length).toBeGreaterThan(30);
        expect(s.psychology.length).toBeGreaterThan(20);
        expect(s.whatToFilm).not.toContain("{anchor");
        expect(DEFAULT_PROFILE.locations).toContain(s.location);
      }
    }
  });

  it("never repeats a cinematic shot idea across beats", () => {
    const titles = out.beats.map((b) => b.shots.cinematic.title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("plants and pays off a motif and uses A-roll for the call to action", () => {
    expect(out.visualMotif.payoffBeat).toBeGreaterThan(out.visualMotif.plantBeat);
    expect(out.beats[out.visualMotif.plantBeat - 1].principles).toContain("foreshadowing");
    expect(out.beats.at(-1)!.rollType).toBe("A");
  });

  it("respects rejected shots from the creator profile", () => {
    const rejected = out.beats[0].shots.cinematic.title;
    const again = directOffline(EXAMPLE_SCRIPT, {
      ...DEFAULT_PROFILE,
      rejectedShots: [{ title: rejected, kind: "cinematic", whatToFilm: "", at: "" }],
    });
    expect(again.beats.map((b) => b.shots.cinematic.title)).not.toContain(rejected);
  });

  it("regenerates a different shot", () => {
    const cur = out.beats[2].shots.solo;
    const next = regenerateOffline("solo", out.beats[2].emotion, cur, out.beats[2].text, DEFAULT_PROFILE, 3);
    expect(next.title).not.toBe(cur.title);
  });
});

describe("example project", () => {
  it("is schema-valid and covers the script verbatim", () => {
    expect(DirectorOutput.safeParse(EXAMPLE_OUTPUT).success).toBe(true);
    const norm = (s: string) => s.replace(/\s+/g, " ").trim();
    expect(norm(EXAMPLE_OUTPUT.beats.map((b) => b.text).join(" "))).toBe(norm(EXAMPLE_SCRIPT));
  });
});
