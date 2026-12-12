import { z } from "zod";

/* ────────────────────────────────────────────────────────────────
 * Vocabulary shared by the AI director, the offline engine and the UI.
 * Enums drive the framing diagrams, filtering and timeline logic, so
 * keep them small and filmmaking-literal.
 * ──────────────────────────────────────────────────────────────── */

export const EMOTIONS = [
  "curiosity",
  "tension",
  "frustration",
  "doubt",
  "isolation",
  "vulnerability",
  "determination",
  "urgency",
  "hope",
  "relief",
  "pride",
  "awe",
  "calm",
  "humor",
  "triumph",
  "reflection",
] as const;
export const Emotion = z.enum(EMOTIONS);
export type Emotion = z.infer<typeof Emotion>;

export const NARRATIVE_ROLES = [
  "hook",
  "setup",
  "context",
  "conflict",
  "escalation",
  "turn",
  "insight",
  "proof",
  "resolution",
  "cta",
] as const;
export const NarrativeRole = z.enum(NARRATIVE_ROLES);
export type NarrativeRole = z.infer<typeof NarrativeRole>;

export const PRINCIPLES = [
  "show-dont-tell",
  "visual-contrast",
  "emotional-association",
  "symbolism",
  "foreshadowing",
  "open-loop",
  "pattern-interrupt",
  "shot-variety",
  "emotional-pacing",
  "visual-callback",
  "but-therefore",
  "narration-contrast",
] as const;
export const Principle = z.enum(PRINCIPLES);
export type Principle = z.infer<typeof Principle>;

export const PRINCIPLE_LABELS: Record<Principle, string> = {
  "show-dont-tell": "Show, don't tell",
  "visual-contrast": "Visual contrast",
  "emotional-association": "Emotional association",
  symbolism: "Symbolism",
  foreshadowing: "Foreshadowing",
  "open-loop": "Open loop",
  "pattern-interrupt": "Pattern interrupt",
  "shot-variety": "Shot variety",
  "emotional-pacing": "Emotional pacing",
  "visual-callback": "Visual callback",
  "but-therefore": "But / therefore",
  "narration-contrast": "Narration contrast",
};

export const SHOT_SIZES = ["ECU", "CU", "MCU", "MS", "MWS", "WS", "EWS", "OTS", "POV", "INSERT"] as const;
export const ShotSize = z.enum(SHOT_SIZES);
export type ShotSize = z.infer<typeof ShotSize>;

export const SHOT_SIZE_LABELS: Record<ShotSize, string> = {
  ECU: "Extreme close-up",
  CU: "Close-up",
  MCU: "Medium close-up",
  MS: "Medium shot",
  MWS: "Medium wide",
  WS: "Wide shot",
  EWS: "Extreme wide",
  OTS: "Over the shoulder",
  POV: "Point of view",
  INSERT: "Insert / detail",
};

export const SUBJECT_POSITIONS = ["left-third", "center", "right-third"] as const;
export const SubjectPosition = z.enum(SUBJECT_POSITIONS);

export const LIGHT_DIRECTIONS = ["front", "side-left", "side-right", "back", "top", "practical", "window"] as const;
export const LightDirection = z.enum(LIGHT_DIRECTIONS);

export const CAMERA_HEIGHTS = ["low", "eye", "high", "overhead", "dutch"] as const;
export const CameraHeight = z.enum(CAMERA_HEIGHTS);

export const ROLL_TYPES = ["A", "B", "AB"] as const;
export const RollType = z.enum(ROLL_TYPES);
export type RollType = z.infer<typeof RollType>;

export const MUSIC_CUES = ["silence", "low", "build", "peak", "drop", "resolve"] as const;
export const MusicCue = z.enum(MUSIC_CUES);
export type MusicCue = z.infer<typeof MusicCue>;

export const SHOT_KINDS = ["cinematic", "solo", "metaphor"] as const;
export const ShotKind = z.enum(SHOT_KINDS);
export type ShotKind = z.infer<typeof ShotKind>;

export const SHOT_KIND_LABELS: Record<ShotKind, string> = {
  cinematic: "Cinematic",
  solo: "Solo",
  metaphor: "Metaphor",
};

export const SHOT_KIND_HINTS: Record<ShotKind, string> = {
  cinematic: "The storytelling shot — production value and emotion",
  solo: "Filmable alone in minutes with what you own",
  metaphor: "An unexpected visual idea that adds meaning",
};

/* ── AI / engine output: one shot ─────────────────────────────── */

export const ShotSpec = z.object({
  title: z.string().describe("3-6 word evocative name for the shot"),
  whatToFilm: z.string().describe("Exactly what to film, concrete and physical, 1-3 sentences"),
  cameraAngle: z.string().describe("e.g. 'Low angle from table height, lens 20cm from the mug'"),
  cameraHeight: CameraHeight,
  cameraMovement: z.string().describe("e.g. 'Slow push-in, 3 seconds' or 'Locked off'"),
  subjectMovement: z.string(),
  expression: z.string().describe("Facial expression or body language to act out"),
  shotSize: ShotSize,
  subjectPosition: SubjectPosition,
  composition: z.string().describe("Framing and composition notes"),
  lighting: z.string(),
  lightDirection: LightDirection,
  durationSec: z.number().describe("Recommended on-screen duration in seconds (0.5-6)"),
  transition: z.string().describe("Editing transition into the NEXT shot, e.g. 'Match cut on the hand'"),
  psychology: z.string().describe("Why this works on the viewer psychologically, 1-2 sentences"),
  location: z.string().describe("Where to film it, picked from the creator's locations when possible"),
  setup: z.string().describe("Camera setup label used to batch filming, e.g. 'Tripod · low angle'"),
  equipment: z.array(z.string()),
  props: z.array(z.string()),
  imageQuery: z.string().describe("3-6 word stock-photo search query for a visual reference"),
});
export type ShotSpec = z.infer<typeof ShotSpec>;

/* ── AI / engine output: one storytelling beat ────────────────── */

export const BeatSpec = z.object({
  text: z.string().describe("The exact script excerpt for this beat, verbatim"),
  emotion: Emotion,
  intensity: z.number().int().describe("Emotional intensity 1-10"),
  intention: z.string().describe("What the viewer should feel at this moment"),
  narrativeRole: NarrativeRole,
  narrativePurpose: z.string().describe("What this beat does for the story"),
  symbolism: z.string().describe("The visual symbol or idea that carries the meaning"),
  connector: z.enum(["and", "but", "therefore"]).describe("How this beat relates to the previous one"),
  rollType: RollType,
  rollReason: z.string().describe("Why A-roll, B-roll, or both is right here"),
  patternInterrupt: z.object({ use: z.boolean(), idea: z.string() }),
  narrationContrast: z.string().describe("What the visual adds that the narration does NOT say"),
  principles: z.array(Principle),
  textOverlay: z.string().describe("Short on-screen text, or empty string"),
  sfx: z.string().describe("Sound effect suggestion, or empty string"),
  music: MusicCue,
  musicNote: z.string(),
  motionGraphics: z.string().describe("Motion graphics opportunity, or empty string"),
  libraryMediaId: z.string().describe("ID of the creator's existing footage to use, or empty string"),
  libraryReason: z.string().describe("Why that footage fits, or empty string"),
  shots: z.object({ cinematic: ShotSpec, solo: ShotSpec, metaphor: ShotSpec }),
});
export type BeatSpec = z.infer<typeof BeatSpec>;

export const DirectorOutput = z.object({
  title: z.string().describe("Working title for the video"),
  logline: z.string().describe("One sentence: what the story is really about"),
  throughline: z.string().describe("The emotional arc from first to last beat"),
  hookStrategy: z.string().describe("How the first 2 seconds stop the scroll"),
  visualMotif: z.object({
    object: z.string().describe("A recurring object/image that carries the theme"),
    meaning: z.string(),
    plantBeat: z.number().int().describe("1-based beat index where the motif is planted"),
    payoffBeat: z.number().int().describe("1-based beat index where it pays off"),
  }),
  beats: z.array(BeatSpec),
});
export type DirectorOutput = z.infer<typeof DirectorOutput>;

/* ── AI output: footage analysis ──────────────────────────────── */

export const FootageTags = z.object({
  description: z.string().describe("One sentence describing what the clip shows"),
  environment: z.string(),
  action: z.string(),
  cameraMovement: z.string(),
  shotSize: ShotSize,
  emotion: Emotion,
  lighting: z.string(),
  subject: z.string(),
  storytellingPotential: z.array(z.string()).describe("2-4 story moments this clip could carry"),
});
export type FootageTags = z.infer<typeof FootageTags>;

/* ── Creator profile ──────────────────────────────────────────── */

export const ShotFeedback = z.object({
  title: z.string(),
  kind: ShotKind,
  whatToFilm: z.string(),
  emotion: Emotion.optional(),
  at: z.string(),
});
export type ShotFeedback = z.infer<typeof ShotFeedback>;

export const CreatorProfile = z.object({
  name: z.string(),
  niche: z.string(),
  formats: z.array(z.string()),
  aesthetic: z.string(),
  equipment: z.array(z.string()),
  locations: z.array(z.string()),
  filmsAlone: z.boolean(),
  editingStyle: z.string(),
  referenceCreators: z.array(z.string()),
  avoid: z.string(),
  approvedShots: z.array(ShotFeedback),
  rejectedShots: z.array(ShotFeedback),
});
export type CreatorProfile = z.infer<typeof CreatorProfile>;

/* ── Requests to the server ───────────────────────────────────── */

export const LibraryDigestItem = z.object({
  id: z.string(),
  summary: z.string(),
});
export type LibraryDigestItem = z.infer<typeof LibraryDigestItem>;

export const DirectRequest = z.object({
  script: z.string().min(20, "Script is too short to direct").max(12000, "Script is over 12,000 characters"),
  title: z.string().optional(),
  profile: CreatorProfile,
  library: z.array(LibraryDigestItem).max(80),
});
export type DirectRequest = z.infer<typeof DirectRequest>;

export const RegenerateRequest = z.object({
  kind: ShotKind,
  direction: z.string().max(500).optional(),
  beat: z.object({
    text: z.string(),
    emotion: Emotion,
    intention: z.string(),
    narrativeRole: NarrativeRole,
    symbolism: z.string(),
    narrationContrast: z.string(),
  }),
  current: ShotSpec,
  neighbours: z.array(z.string()).max(6),
  scriptContext: z.string().max(12000),
  profile: CreatorProfile,
});
export type RegenerateRequest = z.infer<typeof RegenerateRequest>;

export const FootageRequest = z.object({
  name: z.string(),
  durationSec: z.number().optional(),
  frames: z.array(z.string()).min(1).max(4),
});
