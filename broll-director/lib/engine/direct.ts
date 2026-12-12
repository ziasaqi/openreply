import type {
  BeatSpec,
  CreatorProfile,
  DirectorOutput,
  Emotion,
  MusicCue,
  Principle,
  ShotKind,
  ShotSpec,
} from "../schema";
import {
  analyzeBeats,
  findAnchor,
  overlayText,
  scriptAnchor,
  segmentScript,
  type Anchor,
} from "./analyze";
import { EMOTION_NEIGHBOURS, TREATMENTS, VOCABULARY, type LocationHint, type Rig, type ShotTemplate } from "./vocabulary";

/* ── Profile-aware placement ──────────────────────────────────── */

const LOCATION_KEYWORDS: Record<LocationHint, RegExp> = {
  desk: /desk|office|studio|workspace|setup/i,
  kitchen: /kitchen|table|counter|dining/i,
  window: /window|bedroom|balcony|living/i,
  bedroom: /bedroom|bed|window/i,
  street: /street|city|outside|outdoor|rooftop|park|night/i,
  car: /car|drive|uber|taxi/i,
  cafe: /caf[eé]|coffee|shop/i,
  door: /door|hall|entrance|home/i,
  any: /./,
};

export function pickLocation(hint: LocationHint, profile: CreatorProfile): string {
  const locs = profile.locations.filter(Boolean);
  if (!locs.length) {
    return hint === "any" ? "Anywhere with a clean background" : hint[0].toUpperCase() + hint.slice(1);
  }
  if (hint === "any") return locs[0];
  return locs.find((l) => LOCATION_KEYWORDS[hint].test(l)) ?? locs[0];
}

function has(profile: CreatorProfile, re: RegExp): string | undefined {
  return profile.equipment.find((e) => re.test(e));
}

export function rigFor(rig: Rig, profile: CreatorProfile): { setup: string; equipment: string[] } {
  const phone = has(profile, /iphone|phone|pixel|galaxy/i) ?? "Phone";
  const pocket = has(profile, /osmo|pocket|gimbal|gopro/i);
  const mic = has(profile, /mic/i);
  switch (rig) {
    case "pocket":
      return pocket
        ? { setup: `${pocket} · moving`, equipment: [pocket] }
        : { setup: "Handheld · moving", equipment: [phone] };
    case "handheld":
      return { setup: "Handheld · moving", equipment: [pocket ?? phone] };
    case "surface":
      return { setup: "Phone propped · locked off", equipment: [phone] };
    case "clamp":
      return { setup: "Phone clamp · locked off", equipment: [phone, "Clamp"] };
    case "tripod":
    default:
      return { setup: "Tripod · locked off", equipment: mic ? [phone, "Tripod"] : [phone, "Tripod"] };
  }
}

function fill(text: string, anchor: Anchor): string {
  return text.replaceAll("{anchor}", anchor.object).replaceAll("{anchorPlace}", anchor.place);
}

export function templateToShot(t: ShotTemplate, anchor: Anchor, profile: CreatorProfile): ShotSpec {
  const { setup, equipment } = rigFor(t.rig, profile);
  const heightLabel: Record<ShotSpec["cameraHeight"], string> = {
    low: "low angle",
    eye: "eye level",
    high: "high angle",
    overhead: "overhead",
    dutch: "dutch angle",
  };
  return {
    title: t.title,
    whatToFilm: fill(t.whatToFilm, anchor),
    cameraAngle: t.cameraAngle,
    cameraHeight: t.cameraHeight,
    cameraMovement: t.cameraMovement,
    subjectMovement: t.subjectMovement,
    expression: t.expression,
    shotSize: t.shotSize,
    subjectPosition: t.subjectPosition,
    composition: t.composition,
    lighting: t.lighting,
    lightDirection: t.lightDirection,
    durationSec: t.durationSec,
    transition: t.transition,
    psychology: t.psychology,
    location: pickLocation(t.loc, profile),
    setup: `${setup.split(" · ")[0]} · ${heightLabel[t.cameraHeight]}`,
    equipment,
    props: t.props,
    imageQuery: t.q,
  };
}

/* ── Pattern interrupts & principles ──────────────────────────── */

const INTERRUPTS = [
  "Hard cut to two frames of black and total silence, then slam back in",
  "Switch to a top-down overhead angle for one shot only",
  "Speed-ramp into the next shot with a whoosh",
  "Freeze frame with on-screen text and a camera shutter sound",
  "Snap zoom (digital punch-in) on the key word",
  "Drop the music completely for this line",
  "Cut to a POV shot from an object's perspective",
];

function pickInterrupt(i: number): string {
  return INTERRUPTS[i % INTERRUPTS.length];
}

/* ── Offline director ─────────────────────────────────────────── */

export interface OfflineOptions {
  rejectedTitles?: Set<string>;
}

function chooseTemplate(emotion: Emotion, kind: ShotKind, avoid: Set<string>): ShotTemplate | null {
  // Own emotion first, then its neighbours, then anything unused.
  const pools = [emotion, ...EMOTION_NEIGHBOURS[emotion], ...(Object.keys(VOCABULARY) as Emotion[])];
  for (const e of pools) {
    const found = VOCABULARY[e].shots[kind].find((t) => !avoid.has(t.title));
    if (found) return found;
  }
  return null;
}

export function directOffline(
  script: string,
  profile: CreatorProfile,
  opts: OfflineOptions = {},
): DirectorOutput {
  const texts = segmentScript(script);
  const analyses = analyzeBeats(texts);
  const globalAnchor = scriptAnchor(script);
  const rejected = opts.rejectedTitles ?? new Set(profile.rejectedShots.map((s) => s.title));

  const n = analyses.length;
  const plantBeat = n >= 4 ? 2 : 1;
  const payoffBeat = Math.max(plantBeat, n >= 4 ? n - 1 : n);
  const usedTitles = new Set<string>(rejected);
  let lastSize: string | undefined;
  let lastInterrupt = -3;

  const beats: BeatSpec[] = analyses.map((a, idx) => {
    const beatNo = idx + 1;
    const anchor = findAnchor(a.text) ?? globalAnchor;
    const entry = VOCABULARY[a.emotion];

    const shots = {} as Record<ShotKind, ShotSpec>;
    (["cinematic", "solo", "metaphor"] as const).forEach((kind) => {
      const t = chooseTemplate(a.emotion, kind, usedTitles);
      if (t) {
        usedTitles.add(t.title);
        shots[kind] = templateToShot(t, anchor, profile);
      } else {
        // Vocabulary exhausted (very long scripts): re-stage the emotion's own shot.
        const base = templateToShot(VOCABULARY[a.emotion].shots[kind][0], anchor, profile);
        const tr = TREATMENTS[idx % TREATMENTS.length];
        shots[kind] = { ...base, title: `${base.title} — ${tr.label}`, cameraAngle: tr.cameraAngle, cameraHeight: tr.cameraHeight, cameraMovement: tr.cameraMovement, shotSize: tr.shotSize, subjectPosition: tr.subjectPosition };
      }
    });

    // Shot variety: avoid the same shot size twice in a row.
    if (lastSize && shots.cinematic.shotSize === lastSize) {
      const alt = TREATMENTS.find((tr) => tr.shotSize !== lastSize)!;
      shots.cinematic = { ...shots.cinematic, shotSize: alt.shotSize, cameraAngle: alt.cameraAngle, cameraHeight: alt.cameraHeight };
    }
    lastSize = shots.cinematic.shotSize;

    // Motif plant & payoff.
    if (beatNo === plantBeat) {
      shots.cinematic.whatToFilm += ` Plant the motif: let ${globalAnchor.object} sit visibly in the frame — don't draw attention to it yet.`;
    }
    if (beatNo === payoffBeat && payoffBeat !== plantBeat) {
      shots.cinematic.whatToFilm += ` Callback: bring back ${globalAnchor.object} from beat ${plantBeat}, now changed — the viewer sees the transformation.`;
    }

    // Roll decision.
    let rollType: BeatSpec["rollType"] = "B";
    let rollReason = "B-roll carries the emotion while the voice tells the story — the visuals add what the words leave out.";
    if (a.narrativeRole === "hook") {
      rollType = "AB";
      rollReason = "Open on your face for instant trust and a human hook, cut to B-roll on the second clause to create intrigue.";
    } else if (a.narrativeRole === "cta") {
      rollType = "A";
      rollReason = "Direct-to-camera for the ask: eye contact converts better than any cutaway.";
    } else if (a.narrativeRole === "insight") {
      rollType = "AB";
      rollReason = "Deliver the lesson to camera so it lands as conviction, then cut away to a visual that makes it memorable.";
    } else if (a.emotion === "vulnerability" && a.intensity >= 7) {
      rollType = "B";
      rollReason = "Confessions hit harder when the face is withheld — let the viewer project into the moment.";
    }

    const interruptUse = idx > 0 && (a.connector === "but" || idx - lastInterrupt >= 4);
    if (interruptUse) lastInterrupt = idx;

    const principles = new Set<Principle>();
    if (rollType !== "A") principles.add("show-dont-tell");
    principles.add("narration-contrast");
    if (idx === 0) principles.add("open-loop");
    if (beatNo === plantBeat) principles.add("foreshadowing");
    if (beatNo === payoffBeat && payoffBeat !== plantBeat) principles.add("visual-callback");
    if (a.connector !== "and") principles.add("but-therefore");
    if (interruptUse) principles.add("pattern-interrupt");
    if (a.intensity >= 8) principles.add("emotional-pacing");
    const prev = analyses[idx - 1];
    if (prev && Math.abs(prev.intensity - a.intensity) >= 3) principles.add("visual-contrast");
    principles.add("emotional-association");

    let music: MusicCue = entry.music;
    if (idx === 0) music = "low";
    if (a.narrativeRole === "turn") music = "drop";
    if (a.narrativeRole === "proof" && a.intensity >= 8) music = "peak";
    if (a.narrativeRole === "cta") music = "resolve";

    const motion =
      a.narrativeRole === "proof" && /\d/.test(a.text)
        ? "Animated counter ticking up to the number in the line"
        : a.narrativeRole === "insight"
          ? "Kinetic typography: the key phrase builds word by word"
          : idx === 0
            ? "Bold title card over the first B-roll frame"
            : "";

    return {
      text: a.text,
      emotion: a.emotion,
      intensity: a.intensity,
      intention: entry.intention,
      narrativeRole: a.narrativeRole,
      narrativePurpose: ROLE_PURPOSE[a.narrativeRole],
      symbolism: entry.symbolism,
      connector: a.connector,
      rollType,
      rollReason,
      patternInterrupt: { use: interruptUse, idea: interruptUse ? pickInterrupt(idx) : "" },
      narrationContrast: entry.contrast,
      principles: [...principles],
      textOverlay: overlayText(a.text),
      sfx: entry.sfx,
      music,
      musicNote: entry.musicNote,
      motionGraphics: motion,
      libraryMediaId: "",
      libraryReason: "",
      shots,
    } satisfies BeatSpec;
  });

  const first = analyses[0];
  const last = analyses[analyses.length - 1];
  return {
    title: overlayText(texts[0] ?? "Untitled story"),
    logline: `A story that moves from ${first?.emotion ?? "curiosity"} to ${last?.emotion ?? "reflection"}, told through ${globalAnchor.object}.`,
    throughline: analyses.map((a) => a.emotion).filter((e, i, arr) => arr[i - 1] !== e).join(" → "),
    hookStrategy:
      "Start mid-action on a face or a hand in motion, with on-screen text stating the stakes in under six words. Cut before the first sentence ends.",
    visualMotif: {
      object: globalAnchor.object,
      meaning: "The recurring object becomes the measure of change — the viewer reads progress from how it looks each time it returns.",
      plantBeat,
      payoffBeat,
    },
    beats,
  };
}

const ROLE_PURPOSE: Record<BeatSpec["narrativeRole"], string> = {
  hook: "Stop the scroll and open a question the rest of the video answers",
  setup: "Establish who this is and what's at stake",
  context: "Give just enough information to understand the stakes",
  conflict: "Introduce the problem the viewer will root against",
  escalation: "Raise the stakes — it's getting worse",
  turn: "The 'but' — the moment everything changes direction",
  insight: "Deliver the lesson the viewer will remember",
  proof: "Show evidence that the change was real",
  resolution: "Land the emotional payoff",
  cta: "Convert attention into a follow, comment or action",
};

/* ── Offline regenerate ───────────────────────────────────────── */

export function regenerateOffline(
  kind: ShotKind,
  emotion: Emotion,
  current: ShotSpec,
  beatText: string,
  profile: CreatorProfile,
  seed = Date.now(),
): ShotSpec {
  const avoid = new Set([current.title, ...profile.rejectedShots.map((s) => s.title)]);
  const anchor = findAnchor(beatText) ?? scriptAnchor(beatText);
  const pools = [emotion, ...EMOTION_NEIGHBOURS[emotion]];
  const candidates: ShotTemplate[] = [];
  for (const e of pools) for (const t of VOCABULARY[e].shots[kind]) if (!avoid.has(t.title)) candidates.push(t);
  // Also borrow from the other kinds of the same emotion for variety.
  for (const k of ["cinematic", "solo", "metaphor"] as const)
    if (k !== kind) for (const t of VOCABULARY[emotion].shots[k]) if (!avoid.has(t.title)) candidates.push(t);

  const pick = candidates.length ? candidates[seed % candidates.length] : null;
  const base = pick ? templateToShot(pick, anchor, profile) : { ...current };
  // Re-stage with a fresh camera treatment so repeated regenerations differ.
  const tr = TREATMENTS[Math.floor(seed / 7) % TREATMENTS.length];
  if (!pick || pick.title === current.title) {
    return {
      ...base,
      title: `${current.title} — ${tr.label}`,
      cameraAngle: tr.cameraAngle,
      cameraHeight: tr.cameraHeight,
      cameraMovement: tr.cameraMovement,
      shotSize: tr.shotSize,
      subjectPosition: tr.subjectPosition,
    };
  }
  return base;
}
