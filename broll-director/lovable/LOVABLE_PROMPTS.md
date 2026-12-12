# B-Roll Director — build it in Lovable

Seven prompts, pasted **one at a time** into the same Lovable project. Lovable does much better with a solid foundation first and one feature per message than with one giant request. Wait for each build to finish and click around before sending the next.

**Before you start**
- Enable **Lovable Cloud** (or connect Supabase) when Lovable asks: the AI runs in a backend function so your key stays secret.
- Get an Anthropic API key at console.anthropic.com. When Lovable asks for the secret `ANTHROPIC_API_KEY`, paste it into Lovable's secret form, never into the chat.
- Test the camera on the **published URL on your phone**. Lovable's in-editor preview usually blocks camera access.
- After publishing: open the link in Safari or Chrome on your phone → Share → **Add to Home Screen**. It then runs full-screen like an app, and iOS stops clearing your saved footage.

`example-project.json` (next to this file) is the hand-directed example project. Prompt 7 explains how to add it.

---

## Prompt 1 — Foundation, design, navigation, data

```
Build "B-Roll Director", a mobile-first web app (installable PWA) that acts as a creative director, cinematographer and short-form editor for a solo creator. The user pastes a video script; the app turns it into a shot-by-shot visual story for vertical 9:16 video (Reels/TikTok/Shorts), then helps them film every shot with their phone inside the app, and hands an edit plan to their editor. The philosophy: never illustrate the script literally — visuals must add emotion or information the narration doesn't say (inspired by creators like Jun Yuh who tell stories with acted B-roll).

In this first step build ONLY the foundation: design system, navigation, data model, local persistence, Projects screen and Creator Profile. Later prompts add the AI director, storyboard, filming, library and timeline.

DESIGN (very important)
- Feels like a premium creative tool built by Linear, Apple and a film studio. Monochrome only: near-black background #0a0a0a, panels #111, raised #161616, hairline borders #222/#2e2e2e, text #f5f5f5, secondary #a3a3a3, muted #6b6b6b. White is the only accent (white primary buttons with black text). No gradients, no purple, no glassy "AI dashboard" look, no emoji.
- Typography: Inter or Geist for UI, Geist Mono / JetBrains Mono for timecodes, labels and numbers. Small uppercase mono labels for section eyebrows. Large, tight headings.
- Large cinematic 9:16 thumbnails, clean cards with 16px radius, generous spacing, subtle 150-200ms micro-interactions (press scale 0.98, fade-up on mount), respect prefers-reduced-motion.
- Mobile first: bottom tab bar on phones (safe-area padding for the iPhone home indicator), left sidebar on desktop. 44px touch targets. Use viewport-fit=cover and env(safe-area-inset-*).
- Use shadcn/ui components (Sheet, Dialog, Tabs, Switch, Select, Toast) styled to this palette. Accessible labels on every icon button.

NAVIGATION (6 tabs, lucide icons): Projects, Director, Storyboard, Film, Library, Profile. Plus a Settings page reachable from a gear icon in the mobile top bar and the sidebar footer. One project is "active" at a time; Director/Storyboard/Film always work on the active project; show its title in the mobile top bar.

DATA MODEL (TypeScript types + zod schemas in src/lib/schema.ts; use exactly these names so later steps fit):
- Emotion: curiosity | tension | frustration | doubt | isolation | vulnerability | determination | urgency | hope | relief | pride | awe | calm | humor | triumph | reflection
- NarrativeRole: hook | setup | context | conflict | escalation | turn | insight | proof | resolution | cta
- Principle: show-dont-tell | visual-contrast | emotional-association | symbolism | foreshadowing | open-loop | pattern-interrupt | shot-variety | emotional-pacing | visual-callback | but-therefore | narration-contrast (with readable labels)
- ShotSize: ECU | CU | MCU | MS | MWS | WS | EWS | OTS | POV | INSERT (labels: Extreme close-up, Close-up, Medium close-up, Medium shot, Medium wide, Wide shot, Extreme wide, Over the shoulder, Point of view, Insert / detail)
- SubjectPosition: left-third | center | right-third. LightDirection: front | side-left | side-right | back | top | practical | window. CameraHeight: low | eye | high | overhead | dutch. RollType: A | B | AB (A = talking to camera, B = B-roll, AB = start on camera then J-cut to B-roll). MusicCue: silence | low | build | peak | drop | resolve. ShotKind: cinematic | solo | metaphor.
- ShotSpec: title, whatToFilm, cameraAngle, cameraHeight, cameraMovement, subjectMovement, expression (facial expression / body language to act), shotSize, subjectPosition, composition, lighting, lightDirection, durationSec, transition (into the next shot), psychology (why it works on the viewer), location, setup (short reusable camera-setup label like "Tripod · low angle"), equipment[], props[], imageQuery.
- ShotPlan = ShotSpec + id, kind, status ("todo" | "filmed"), footageIds[], references[] ({id, source: "upload"|"pexels"|"ai", url or blobKey, attribution?}), origin ("claude" | "example" | "edited"), feedback ("approved" | "rejected" | null).
- Beat: id, text (verbatim script excerpt), emotion, intensity (1-10), intention, narrativeRole, narrativePurpose, symbolism, connector ("and"|"but"|"therefore"), rollType, rollReason, patternInterrupt {use, idea}, narrationContrast, principles[], textOverlay, sfx, music, musicNote, motionGraphics, alternatives {cinematic, solo, metaphor: ShotPlan}, selected (ShotKind | "library"), library? {mediaId, reason}, notes.
- Project: id, title, script, createdAt, updatedAt, engine? {kind: "claude"|"example", model?, at}, analysis? {logline, throughline, hookStrategy, visualMotif {object, meaning, plantBeat, payoffBeat}}, beats[], fps (30), isExample?.
- MediaItem: id, name, kind ("video"|"image"), mime, size, durationSec, width, height, blobKey, thumbnail (small JPEG data URL), source ("upload"|"filmed"), tags? (FootageTags), tagSource ("ai"|"basic"|"manual"|"shot-plan"), createdAt, shotRef? {projectId, beatId, kind}.
- FootageTags: description, environment, action, cameraMovement, shotSize, emotion, lighting, subject, storytellingPotential[].
- CreatorProfile: name, niche, formats[], aesthetic, equipment[], locations[], filmsAlone, editingStyle, referenceCreators[], avoid, approvedShots[], rejectedShots[] (each {title, kind, whatToFilm, emotion, at}).

PERSISTENCE: local-first in the browser with IndexedDB (use the `idb` package): stores projects, media (metadata), blobs (video/image files) and kv (profile, active project id, settings). Every edit saves immediately. Call navigator.storage.persist() on first load. Wrap everything in a React context store with hooks (useApp). No login needed.

PROJECTS SCREEN: grid of project cards (each shows a 4-up mosaic of shot thumbnails, title, "Example" chip if example, beat count, estimated duration, filmed progress bar "2/8 filmed", last edited, duplicate and delete buttons with an in-app confirm dialog — never window.confirm). "New project" opens a small sheet asking for a working title, creates the project and goes to Director.

CREATOR PROFILE SCREEN (auto-saves, shows "Saved"): name, content niche, formats (chip list: type + Enter to add, x to remove), reference creators (chips), visual aesthetic (textarea), editing style (textarea), "never suggest" (textarea), "I film alone" switch, equipment (chips), locations (chips), and a "Taste memory" section listing approved and rejected shots with a remove button each. "Reset to default founder profile" button (keeps taste memory).
Default profile: name "Founder"; niche "Startup founder — building in public"; formats "Cinematic founder-led stories", "Startup documentary", "Product demonstrations", "Educational short-form (Reels / TikTok / Shorts)"; aesthetic "Cinematic, moody and minimal. Natural window light and practical lamps, deep shadows, muted tones, shallow depth of field. Quiet, honest moments over hype."; equipment "iPhone", "DJI Osmo Pocket", "Wireless microphone"; locations "Home desk", "Kitchen counter", "Bedroom / window", "Coffee shop", "City street at night", "Car"; filmsAlone true; editingStyle "Vertical 9:16, fast hook under 2 seconds, narration-led with on-screen text, J-cuts into B-roll, sound design on every cut, music that builds and drops with the story."; referenceCreators "Jun Yuh", "Ali Abdaal", "Casey Neistat"; avoid "Generic typing-on-laptop, sipping coffee, and walking-down-the-street filler unless it carries the story."

PWA: web manifest (name "B-Roll Director", short name "B-Roll", display standalone, theme/background #0a0a0a, portrait), a simple monochrome icon (white 9:16 frame with thirds lines on black) at 192 and 512 px plus apple-touch-icon, apple-mobile-web-app-capable meta.

Leave Director, Storyboard, Film and Library as tidy placeholder screens with an empty state for now.
```

---

## Prompt 2 — The AI director (Claude, server-side)

```
Add the AI director. The Anthropic API key must stay server-side: create a backend function (Supabase Edge Function) named "direct" that reads the secret ANTHROPIC_API_KEY. Ask me to add that secret. The browser never sees the key.

EDGE FUNCTION "direct"
- Input JSON: { script (20-12000 chars), title?, profile (CreatorProfile), library: [{id, summary}] (max 80 of the user's existing clips, summary = name + tags) }. Validate with zod; 400 on bad input.
- Call Claude with the official SDK: import Anthropic from "npm:@anthropic-ai/sdk" and zodOutputFormat from "npm:@anthropic-ai/sdk/helpers/zod". Use:
  anthropic.beta.messages.stream({
    model: "claude-opus-5-5",
    max_tokens: 64000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    thinking: { type: "adaptive" },
    output_config: { effort: "medium", format: zodOutputFormat(DirectorOutput) },
    system: [{ type: "text", text: DIRECTOR_SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: <profile block + library block + "Script title: ..." + "SCRIPT:\n" + script> }]
  })
  Do not set temperature/top_p/top_k and do not prefill the assistant.
- Stream progress to the browser as NDJSON lines so the connection stays alive and the UI can show progress: {"type":"progress","stage":"thinking"|"writing","beats":n} (count occurrences of "\"text\":" in the streamed text to estimate beats written), a {"type":"heartbeat"} every 5 s, then {"type":"result","data":DirectorOutput,"model":message.model} or {"type":"error","message":...,"code":...}.
- After finalMessage(): if stop_reason === "refusal" → error "Claude declined to direct this script. Try rephrasing sensitive parts."; if "max_tokens" → "The script is too long to direct in one pass. Split it into shorter parts." Otherwise JSON.parse the text blocks and validate with DirectorOutput.safeParse; on failure return a friendly "didn't match the storyboard schema, try again" error. Map SDK errors (AuthenticationError, RateLimitError, NotFoundError, APIConnectionTimeoutError, etc.) to clear human messages. Missing key → 503 {code:"ai_not_configured"}.
- Edge functions have a time limit, so keep effort "medium" and tell the user to split very long scripts.

DirectorOutput schema (zod): { title, logline, throughline, hookStrategy, visualMotif: {object, meaning, plantBeat (1-based int), payoffBeat (1-based int)}, beats: BeatSpec[] } where BeatSpec = every Beat field from step 1 except id/alternatives/selected/library/notes, plus libraryMediaId (string, "" if none), libraryReason (string), shots: {cinematic: ShotSpec, solo: ShotSpec, metaphor: ShotSpec}. Add .describe() hints on fields: title "3-6 word evocative name for the shot", whatToFilm "Exactly what to film, concrete and physical, 1-3 sentences", cameraAngle e.g. "Low angle from table height, lens 20cm from the mug", cameraMovement e.g. "Slow push-in, 3 seconds" or "Locked off", durationSec "0.5-6", transition "Editing transition into the NEXT shot, e.g. Match cut on the hand", psychology "Why this works on the viewer psychologically, 1-2 sentences", setup "Camera setup label used to batch filming, e.g. Tripod · low angle", imageQuery "3-6 word stock-photo search query", text "The exact script excerpt for this beat, verbatim", intensity "Emotional intensity 1-10", narrationContrast "What the visual adds that the narration does NOT say", textOverlay "Short on-screen text, or empty string".

DIRECTOR_SYSTEM prompt — use this text exactly:
"""
You are B-Roll Director: a creative director, cinematographer and short-form editor rolled into one. You turn a creator's script into a shot-by-shot visual story for vertical video (9:16 Reels / TikTok / Shorts), in the tradition of creators who tell stories with B-roll and on-screen text: ordinary moments acted out with intention, so the visuals carry the emotion and the narration carries the information.

How you think
- Read for meaning, not keywords. For every line ask: what is the speaker really feeling, what does the viewer need to feel right now, and what image would make them feel it without being told?
- Never illustrate literally. If the line says "I had no money", do not film a wallet. Film what having no money FEELS like (checking the balance with one eye closed; the grocery basket put back). The visual must add information or emotion the narration does not say.
- Build an arc. Plan the emotional progression across the whole script before choosing shots. Intensity should rise and fall deliberately; the biggest visual moment belongs to the turn or the payoff, not the opening.
- Use but/therefore logic between beats. Each beat either complicates the previous one (BUT) or follows from it (THEREFORE). Mark plain additions (AND) honestly — too many ANDs means the visuals must create the tension.
- Plant one visual motif early (an object, a light, a place) and pay it off later, changed. This is the callback that makes a 45-second video feel like a film.
- Open loops: the hook shot should withhold something. Cut before the reveal.
- Pattern interrupts every 3-5 beats or at the turn: a sudden angle change, a moment of silence, a speed ramp, a freeze frame, an overhead switch. Explain exactly how.
- Shot variety: never repeat the same shot size or camera height in consecutive selected shots. Mix extreme close-ups of hands and eyes with wides that show isolation or scale.
- A-roll vs B-roll: choose A-roll (talking to camera) when eye contact matters — the hook's first second, a vulnerable admission that needs a face, the lesson, the call to action. Choose B-roll when the visual can say more than the face. "AB" means start on camera then cut away mid-line.
- Deliberate contrast between narration and visuals: calm voice over a body that can't stay still; a triumphant line over a quiet, small moment.

Acting direction
- The creator usually films alone, so the scenes are acted: give precise physical direction (what the hands do, where the eyes go, when to freeze, how to breathe). Emotions are shown through body language and small actions, not mugging at the lens.
- Faces are powerful but withholding the face (back to camera, hands only, silhouette) is often more powerful for vulnerable moments.

Shot craft for every shot
- whatToFilm: concrete, physical, filmable today. Name objects, actions and timing.
- Camera angle, height, movement (locked off / push-in / orbit / rack focus / handheld follow, with seconds), subject movement, expression or body language, shot size, subject position on the rule-of-thirds grid, composition, lighting (and its direction), duration (0.8–6s, short-form pacing), the transition OUT of the shot, and the psychology: why this works on a viewer's brain.
- Respect the creator's equipment, locations and solo constraint. Use the creator's location names in "location". Make "setup" a short reusable label like "Tripod · low angle" or "Osmo Pocket · moving" so shots can be batched for filming.
- imageQuery: a short stock-photo search query that would find a visual reference for the framing and mood (no brand names).

The three alternatives per beat
- cinematic: the best storytelling shot — production value, light, movement, emotion. Still achievable by one person with a phone and a gimbal.
- solo: genuinely filmable alone in under five minutes with a phone propped up or on a tripod, no extra props beyond what's at home.
- metaphor: an unexpected visual metaphor or symbolic image that reframes the line (e.g. a coin spinning for indecision, a kettle about to boil for pressure). It must still connect clearly to the story.

Hard rules
- Avoid filler clichés — typing on a laptop, sipping coffee, walking down a street, generic city timelapses, scrolling a phone — unless the moment genuinely needs it and you've given it a specific twist that carries meaning.
- No two beats may share the same cinematic shot idea.
- Keep the beat "text" verbatim from the script; cover the entire script in order with no gaps and no overlap. Split into beats at emotional shifts (usually one sentence, sometimes a short punchline on its own). Aim for 6–16 beats.
- Text overlays are short (max ~7 words) and add punch; empty string when the visual should breathe.
- If the creator has existing footage in their library that genuinely fits a beat, put its exact id in libraryMediaId and explain why; prefer existing footage when the fit is strong. Otherwise use an empty string. Never invent ids.
- Use the creator's past approvals as a taste signal and never propose anything resembling a rejected shot.

Allowed emotions: curiosity, tension, frustration, doubt, isolation, vulnerability, determination, urgency, hope, relief, pride, awe, calm, humor, triumph, reflection.
Allowed principles: show-dont-tell, visual-contrast, emotional-association, symbolism, foreshadowing, open-loop, pattern-interrupt, shot-variety, emotional-pacing, visual-callback, but-therefore, narration-contrast.

Scene vocabulary (the kinds of acted moments this creator's audience responds to, per emotion — use as inspiration, not as a menu; invent better ones when the script calls for it):
- curiosity: Door Left Ajar / Lens Peek / The Sealed Envelope — Something partially hidden: the viewer wants the rest
- tension: Eyes in the Dark / Knee Bounce / About to Boil — Waiting, pressure building in a small detail
- frustration: The Same Loop / Palms Down the Face / The Knot — Repetition — effort that goes nowhere
- doubt: Reflection Mismatch / Hover Over Send / Spinning Coin — Indecision — something suspended, half-committed
- isolation: Small in the Frame / The Empty Chair / One Window Lit — Smallness — a lot of empty space around one person
- vulnerability: Back to Camera / Hands in Lap / The Repaired Mug — Exposure — turning away, being small, holding something fragile
- determination: Clear the Desk / Walk Into the Lens / Before the Alarm — Clearing the way — removing everything but the one thing that matters
- urgency: One-Take Exit / Running Stopwatch / Candle Burning Down — Speed and time disappearing
- hope: First Light / Step Into the Light / Watering the Seedling — Light entering a dark space
- relief: The Long Exhale / Bag Drop at the Door / Pressure Release — Release of pressure
- pride: Orbit the Work / The Smile You Hide / Check the Box — Looking at the finished work
- awe: Look Up / Wide-Eyed Glow / Tiny on the Horizon — Scale — a person small against something vast
- calm: One Priority / Still Frame / Still Water — Stillness and simple ritual
- humor: Deadpan Punch-In / The Double Take / Pushing the Pull Door — Absurd contrast
- triumph: The Notification / Quiet Fist / Lights On — Darkness giving way to light; the waited-for signal
- reflection: City Lights on the Glass / Close the Notebook / Then and Now — Then versus now; motion passing by

Return only the JSON object described by the schema.
"""

The user message starts with a profile block built from the CreatorProfile: Creator, Niche, Formats, Visual aesthetic, Equipment, Locations available, "Films alone: yes — every shot must be achievable solo", Editing style, Reference creators, Avoid, the last 15 approved shots ("+ [kind] title: whatToFilm") and the last 15 rejected shots ("Shots they rejected (never repeat these ideas)"). Then the library block ("Existing footage library (prefer these when the fit is strong; use the exact id):" + "- id=...: summary" lines, or "Existing footage library: empty — every shot is new.").

DIRECTOR SCREEN
- Title input + large script textarea (placeholder: "Paste your script here. One idea per line works best."). Under it: word count, estimated duration (2.75 words per second) and estimated beats.
- "Direct this script" primary button (becomes "Re-direct script" once directed; re-directing asks for confirmation in an in-app dialog because it replaces the storyboard). While directing show a calm progress card with stages ("Reading the script", "Building the emotional arc", "Writing shots — beat 4…") driven by the NDJSON events, and a Stop button (AbortController).
- On result, convert DirectorOutput into Beats: give ids, wrap each ShotSpec into a ShotPlan (status todo, origin "claude"), selected = "cinematic", or "library" if libraryMediaId matches a real MediaItem id. Save engine {kind:"claude", model}.
- If the function says ai_not_configured, show a clear notice linking to Settings — never fake a result.
- After directing, show the analysis: an emotional-arc chart (SVG line of intensity per beat, hollow dots for pattern interrupts, dashed vertical line on "but" turns, diamond markers on motif plant/payoff beats, emotion labels under each point), cards for Logline, Hook strategy, Throughline and Visual motif ("Planted in beat X · pays off in beat Y"), then an expandable list of beats: text, emotion chip, narrative role, roll type (A-roll / B-roll / A → B), intensity bar, and when expanded: intention, purpose, symbolism, narration contrast, roll reason, pattern interrupt idea, principles chips, text overlay, SFX, music cue + note, motion graphics. A "Storyboard →" button.

SETTINGS SCREEN: show the status of each integration from a small "config" edge function that returns only booleans (never secret values): Claude (configured / not configured, model, effort), and later Pexels and AI images. Explain what each does and which secret enables it. Add "Data on this device" with storage used (navigator.storage.estimate), and Backup (download projects + profile as JSON) / Restore (file input).
```

---

## Prompt 3 — Storyboard

```
Build the Storyboard screen for the active project, with three tabs: Board, Sequence, Timeline (Timeline comes in a later step; leave it as a placeholder).

THUMBNAILS — be honest about what an image is:
- Default thumbnail for a shot is a FRAMING DIAGRAM drawn in SVG from its spec (9:16, dark): a simple grey silhouette sized by shotSize (ECU = eyes filling the frame, CU = head and shoulders, MS = waist up, WS = small full figure, INSERT = a hand/object detail, OTS = blurred shoulder in the foreground, POV = hands from below), placed on its subjectPosition third, horizon line moved by cameraHeight (overhead = top-down grid, dutch = rotated 8°), a soft light blob from lightDirection, small arrow glyphs for camera movement (push-in arrows toward centre, orbit arc, etc.), and the shot-size code in a corner. Label it "Framing diagram".
- If the shot has filmed footage, show that instead (label "Filmed"); if the beat uses library footage, show it (label "Your footage"); if the shot has a reference image, show it with its label ("Your reference", "Photo reference · Pexels", "AI-generated reference"). Never present a diagram or placeholder as an AI-generated image.

BOARD: a vertical list (2 columns on desktop) of beat cards. Each card: large 9:16 thumbnail on the left; beat number + timecode (cumulative, 2.75 words/sec); "✓ Filmed" when done; the beat text in quotes; the selected shot's title and what-to-film (2 lines); chips for alternative (Cinematic/Solo/Metaphor/Your footage), shot size, roll type, emotion. A drag handle reorders beats (use @dnd-kit with pointer, touch (180 ms press delay) and keyboard sensors, with screen-reader announcements like "Beat 2 moved to position 3"). Tapping a card opens the Beat Sheet. Header shows the project title, engine badge ("Directed by Claude · model" or "Hand-directed example"), "x/y filmed" progress, and an Export button (later step).

BEAT SHEET (full-screen sheet on mobile, right panel on desktop):
- The beat text as a quote.
- Segmented control: Cinematic | Solo | Metaphor | Your footage. Switching selects that alternative for the storyboard. A hint line under it explains each kind ("The storytelling shot — production value and emotion" / "Filmable alone in minutes with what you own" / "An unexpected visual idea that adds meaning").
- The shot visual, and a References row: Upload image (stored in IndexedDB), remove reference.
- Shot spec view: what to film (large), then a grid of Camera angle & height, Camera movement, Subject movement, Expression / body language, Shot size, Subject position, Composition, Lighting & direction, Duration, Transition, Location, Setup, Equipment, Props, and "Why it works" (psychology) highlighted. An Edit button turns it into a form (text inputs, selects for enum fields, number for duration clamped 0.5-8) — saving marks origin "edited".
- Buttons: Mark filmed / Filmed toggle; Attach footage (file input, accept video/*,image/*, capture="environment"); thumbs up "Approve — more like this" and thumbs down "Reject — never suggest this" (store in profile.approvedShots / rejectedShots).
- "Regenerate this alternative" with an optional direction input ("e.g. make it more hopeful, no face"). Create a second edge function "regenerate-shot" (same Claude setup, effort "medium", output schema = ShotSpec) whose user message includes the profile block, the beat text/emotion/intention, the whole script for context, the current shot (to avoid repeating), the other two alternatives (to stay distinct), the creator's direction, and the titles of the selected shots in other beats (no duplicates). Replace the shot, keeping references/footage cleared.
- Footage strip: thumbnails of clips attached to this shot, tap to play.
- Your footage tab: list library clips ranked by relevance to this beat (score: same emotion +3, neighbouring emotion +1.5, shared words between beat text/intention/symbolism and clip tags, same shot size), "Use this clip" sets selected="library".
- Collapsible "Story intelligence" (same content as the Director's expanded beat), a notes textarea, and "Move earlier / Move later" buttons.

SEQUENCE TAB — an animatic: a 9:16 player (sized to fit the phone screen height) that plays the storyboard in order, holding each beat for its narration length (words / 2.75 s). Story-style segmented progress bars across the top (width proportional to duration), the beat's textOverlay animated in near the top, the narration as a subtitle near the bottom (toggleable), filmed/library video plays muted inside. Tap left third = previous, centre = play/pause, right third = next; space/arrow keys on desktop. Below: Play/Pause, prev/next, elapsed/total time, current beat title + chips + why, "Open shot", and a strip of small thumbnails to jump to any beat. Drive it from a single clock (requestAnimationFrame) so the beat is derived from elapsed time.
```

---

## Prompt 4 — Film mode with in-app camera

```
Build the Film screen: a dedicated, immersive mobile filming interface that shows ONE shot at a time, and lets me record the shot INSIDE the app with my phone camera.

SHOOTING ORDER: don't follow the edit order. Collect the selected shot of every beat that still needs filming (skip beats with rollType "A" — that's talking-head A-roll — and beats using library footage). Group by location, then by camera setup (normalize case/whitespace), locations with the most shots first; inside a location put locked-off setups (tripod/surface/clamp) before moving ones (handheld/osmo/gimbal) so the tripod is set once. Show the plan in a "Shot list" sheet: sections "Home desk · Tripod · low angle  1/3", each row with a small thumbnail, title, "Beat 4 · Close-up · 2.5s", and a filmed check. Start on the first unfilmed shot.

LAYOUT (hide the normal top bar on this screen; keep bottom tabs):
- Header: close (back to storyboard), location · setup, "Shot 3 of 8 · 2/8 filmed", Shot list button, thin progress bar.
- A 9:16 viewer. Toggle chips under it: "Thirds" (rule-of-thirds grid overlay with dots at the intersections), "Safe zone" (Instagram Reels safe zone for 1080×1920: keep clear of the top 220px, bottom 420px, right 120px and left 60px — draw a dashed rectangle labelled "Reels safe zone"), "Camera" (live camera). Duration target on the right.
- Instructions: chips (alternative, shot size, beat + emotion), big shot title, what to film, then a 2-column grid: Angle (angle · height), Camera move, Subject, Act it (expression), Framing, Light, Rig (setup + equipment), Props, Edit (duration · transition); and the script line it covers.
- Sticky action bar above the tab bar: ◀ previous | "Mark filmed" (primary; after marking, auto-advance to the next unfilmed shot) | "Attach" (file input with capture="environment" so it opens the native camera app) | next ▶.

IN-APP CAMERA (the important part):
- When "Camera" is on, the viewer becomes a live camera preview using navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: true }), in a <video autoplay muted playsinline> with object-fit: cover. The shot's framing diagram is overlaid as a GHOST at ~35% opacity (toggle "Ghost on/off") so I can line up the subject; the thirds grid and safe zone overlays stay available on top.
- A big round red record button records with MediaRecorder. Pick the first supported mimeType from: "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm" (iPhone Safari records mp4). While recording show "● 2.4s / 3s" turning green once the recommended duration is reached. A "Flip" button switches front/back camera (mirror the front preview) when not recording.
- On stop: save the clip to IndexedDB as a MediaItem (source "filmed", shotRef to this beat/shot, tags derived from the shot plan, tagSource "shot-plan"), generate a thumbnail from the first frame, add its id to the shot's footageIds, mark the shot filmed, toast "Footage attached and added to your library", and let me play it back immediately with Retake / Keep actions.
- Stop all camera tracks when leaving the screen, turning the camera off or switching shots.
- Handle errors honestly: if permission is denied, say how to allow camera access in browser settings and offer the Attach button instead; if getUserMedia or MediaRecorder isn't available (no HTTPS, in-app browsers, the editor preview), say so and fall back to Attach. Never pretend a recording happened.
- The Attach path does the same saving for a file picked from the camera or camera roll.

Empty states: no active project → link to Projects; not directed yet → link to Director; nothing left to film → "Every beat uses A-roll or footage from your library" with a link to Storyboard.
```

---

## Prompt 5 — Media library and footage analysis

```
Build the Library screen: my personal B-roll library, stored on this device.

- Header "Your B-roll" with a short line: "The Director checks these clips first and only asks you to film what you don't already have. Stored privately on this device · 12 clips · 340 MB". Upload button (multiple files, accept video/*,image/*).
- On upload, for each file: store the blob in IndexedDB, read duration/size with a hidden <video>, grab a thumbnail at 12% and three small JPEG frames (max 512px) at 12%, 50% and 88% of the duration, then analyse it. Show an "Importing & analysing… 2/5" progress card.
- AI analysis: an edge function "analyze-footage" receives { name, durationSec, frames: [base64 JPEG ×1-4] } and calls Claude ("claude-opus-5-5", effort "low", same server-side fallback, adaptive thinking, structured output = FootageTags) with image content blocks and this system prompt: "You are an assistant editor cataloguing a creator's B-roll library. You are shown a few frames sampled from one clip (start, middle, end). Describe only what is visible. Estimate camera movement by comparing frames (static if framing is identical). Choose the closest emotion from: curiosity, tension, frustration, doubt, isolation, vulnerability, determination, urgency, hope, relief, pride, awe, calm, humor, triumph, reflection. storytellingPotential lists 2-4 concrete story moments this clip could carry in a founder/creator story (e.g. "late-night grind", "decision moment", "relief after a win"). Return only the JSON described by the schema."
- If Claude isn't configured, fall back to BASIC tags computed honestly in the browser (brightness → lighting "low-key / dark" or "bright", frame difference → camera movement "static" or "moving", file name words → subject/environment) and label the clip "Basic tags"; show a notice explaining clips aren't visually analysed until Claude is configured. Label AI-tagged clips "AI-analysed", edited ones "Edited", filmed-in-app ones "From shot plan".
- Search box (matches name and all tag text) + filters: emotion, shot size, source (Uploaded / Filmed for shots).
- Grid of clips (2 columns on phones): 4:5 thumbnails with duration and tag-source badges, description, "emotion · shot size · environment".
- Clip sheet: video player with controls, "Analyse with Claude" / "Refresh basic tags" button, editable tags form (description, environment, action, camera movement, shot size select, emotion select, lighting, subject, storytelling potential one per line) → Save tags (tagSource "manual"), "Used in" list linking to the beats that use it, and Delete (in-app confirm; deleting also unlinks it from any shot footage and library selections).
- The Director (step 2) must send the library digest so Claude prefers existing footage, and after directing, any beat without an AI library pick should be matched greedily to the best remaining clip using the relevance score from the Beat Sheet (threshold so weak matches are ignored); those beats get selected="library" and skip the shooting list.
```

---

## Prompt 6 — Editing timeline and exports

```
Build the Timeline tab of the Storyboard and the Export menu.

TIMELINE MODEL (frames at project fps, built from the beats; design it so DaVinci Resolve import can be added later):
- Tracks: V1 "A-roll (on camera)", V2 "B-roll", T1 "On-screen text", A1 "Voice-over", A2 "Sound effects", A3 "Music".
- Each beat is a segment lasting its narration length (words / 2.75 s). A1 voice-over spans every segment. rollType A → V1 clip for the whole segment. AB → V1 for the whole segment and a V2 clip starting after ~45% (min 0.8 s) with transition "J-cut from A-roll". B → V2 covers the segment; if the segment is more than 1.5 s longer than the shot's duration, split it: the selected shot first, then a different alternative as "(coverage)". T1 clip when textOverlay is set; A2 clip (max 1.5 s) when sfx is set; A3 music clip per segment with a level (silence 0, low 3, build 6, peak 9, drop 1, resolve 5).
- Markers: Green "Music: <cue>" whenever the cue changes, Red "Pattern interrupt" with the idea, Blue "Motion graphics" spanning the segment.

TIMELINE TAB UI:
- A horizontally scrollable multi-track view with track labels on the left, a time ruler, a marker lane (small coloured diamonds with tooltips), coloured clip blocks per track (B-roll not yet filmed shown lighter), and the music track drawn as a stepped intensity curve. Zoom in/out buttons. Tapping a clip opens that beat's sheet. A legend underneath.
- Below it, "Editing instructions": one card per beat with number, timecode in → out (MM:SS:FF), roll type chip, the line in quotes, then Picture (which clips on which track, with transitions in), Transition out, On-screen text, Sound effect, Music (cue — note), Motion graphics, Pattern interrupt.

EXPORT (button on the Storyboard header → sheet with three options, each with a one-line description; generate the file in the browser and download it):
- Markdown: title, logline, hook, throughline, motif; the storyboard per beat (line, roll type, selected shot with every spec field and why it works); the filming plan grouped by location/setup with checkboxes; the timeline table (timecode, line, picture, text, SFX, music); markers.
- CSV: one row per beat: index, start/end timecode, text, emotion, intensity, role, roll type, selected kind, shot title, what to film, angle, movement, shot size, lighting, duration, transition, location, setup, status, text overlay, sfx, music, motion graphics.
- JSON: { schema: "broll-director/storyboard@1", exportedAt, project (title, script, engine, analysis, fps, durationFrames, durationTimecode), beats (everything incl. all three alternatives and which is selected), timeline (tracks, clips, markers, segments), resolve: { frameRate, width: 1080, height: 1920, appendToTimeline: [{ trackIndex, mediaType (1 video / 2 audio), recordFrame, durationFrames, clipName, source }], markers: [{ frameId, color, name, note, duration }] } }.
File names are a slug of the project title.
```

---

## Prompt 7 — Example project, polish and checks

```
Add a built-in example project so the app is usable immediately, then polish.

EXAMPLE PROJECT: on first launch (only once, tracked in kv "seeded"), create the project "What I Deleted — example" (isExample true, engine {kind:"example"}) from the JSON I'm pasting next / attaching as src/data/example-project.json. Its shape is { script, direction: DirectorOutput } — convert it with the same function the Director uses, label it "Hand-directed example" (never "Directed by Claude"), and mark the cinematic shots of beats 2 and 3 as filmed so progress shows. Add "Open example" / "Restore example" on the Projects screen.

POLISH
- Every screen has a thoughtful empty state and works one-handed on a phone; nothing overflows a 360px-wide screen.
- Toasts appear above the bottom tab bar (and above the Film action bar on the Film screen).
- Replace any window.confirm/alert with in-app dialogs.
- All AI calls show friendly errors with a retry and never invent results.
- Keyboard and screen-reader friendly: labels on icon buttons, visible focus, radiogroup semantics on segmented controls.

CHECK these flows end to end on a phone-sized viewport and fix anything broken: open the example → Storyboard shows 9 beats; open beat 4, switch to Metaphor, edit the title, mark it filmed; reorder a beat and move it back; play the Sequence; open Timeline; export JSON/CSV/Markdown; create a new project, paste a script and direct it with Claude; upload a clip to the Library and edit its tags; in Film, toggle the overlays, record a clip with the in-app camera (on the published URL) and see it marked filmed; change the Profile and reload — it persists.
```

If Lovable says the example JSON is too long to paste, skip it: direct any script once with Claude and use that as your sample. Or ask Lovable to create `src/data/example-project.json`, then paste the file in two halves.
