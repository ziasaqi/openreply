import type { CreatorProfile } from "./schema";

export const DEFAULT_PROFILE: CreatorProfile = {
  name: "Founder",
  niche: "Startup founder — building in public",
  formats: [
    "Cinematic founder-led stories",
    "Startup documentary",
    "Product demonstrations",
    "Educational short-form (Reels / TikTok / Shorts)",
  ],
  aesthetic:
    "Cinematic, moody and minimal. Natural window light and practical lamps, deep shadows, muted tones, shallow depth of field. Quiet, honest moments over hype.",
  equipment: ["iPhone", "DJI Osmo Pocket", "Wireless microphone"],
  locations: ["Home desk", "Kitchen counter", "Bedroom / window", "Coffee shop", "City street at night", "Car"],
  filmsAlone: true,
  editingStyle:
    "Vertical 9:16, fast hook under 2 seconds, narration-led with on-screen text, J-cuts into B-roll, sound design on every cut, music that builds and drops with the story.",
  referenceCreators: ["Jun Yuh", "Ali Abdaal", "Casey Neistat"],
  avoid: "Generic typing-on-laptop, sipping coffee, and walking-down-the-street filler unless it carries the story.",
  approvedShots: [],
  rejectedShots: [],
};
