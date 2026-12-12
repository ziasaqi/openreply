import type { Emotion, NarrativeRole } from "../schema";

/* ── Segmentation ─────────────────────────────────────────────── */

export function wordCount(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** Narration pace for short-form voice-over (~165 wpm). */
export const WORDS_PER_SECOND = 2.75;

export function narrationSeconds(text: string): number {
  const words = wordCount(text);
  const pauses = (text.match(/[.!?…—]/g) ?? []).length * 0.15;
  return Math.max(1.2, words / WORDS_PER_SECOND + pauses);
}

function splitSentences(line: string): string[] {
  const parts = line.match(/[^.!?…]+(?:[.!?…]+["'”’)]*|$)/g) ?? [line];
  return parts.map((s) => s.trim()).filter(Boolean);
}

/**
 * Break a script into storytelling beats. Lines are the primary unit,
 * sentences secondary. Very short sentences stay on their own when they
 * are punchlines ("It never did."), otherwise they merge forward.
 */
export function segmentScript(script: string, maxBeats = 16): string[] {
  const lines = script
    .replace(/\r/g, "")
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  let beats: string[] = [];
  for (const line of lines) {
    const sentences = splitSentences(line);
    let buffer = "";
    sentences.forEach((s, i) => {
      const candidate = buffer ? `${buffer} ${s}` : s;
      const isLast = i === sentences.length - 1;
      const short = wordCount(candidate) < 5;
      const punchline = wordCount(s) <= 4 && /[.!]$/.test(s) && i > 0;
      if (punchline && buffer) {
        beats.push(buffer);
        buffer = s;
      } else if (short && !isLast && !punchline) {
        buffer = candidate;
      } else {
        buffer = candidate;
        if (wordCount(buffer) >= 5 || isLast || punchline) {
          beats.push(buffer);
          buffer = "";
        }
      }
    });
    if (buffer) beats.push(buffer);
  }

  // Merge the shortest neighbouring pair until within the cap.
  while (beats.length > maxBeats) {
    let best = 0;
    let bestLen = Infinity;
    for (let i = 0; i < beats.length - 1; i++) {
      const len = wordCount(beats[i]) + wordCount(beats[i + 1]);
      if (len < bestLen) {
        bestLen = len;
        best = i;
      }
    }
    beats = [...beats.slice(0, best), `${beats[best]} ${beats[best + 1]}`, ...beats.slice(best + 2)];
  }
  return beats;
}

/* ── Emotion classification ───────────────────────────────────── */

const LEXICON: Record<Emotion, RegExp[]> = {
  curiosity: [/\bwhat if\b/i, /\bsecret\b/i, /\bnobody (tells|talks)\b/i, /\bhere'?s (what|the thing|how)\b/i, /\?$/, /\bwonder/i, /\bguess\b/i],
  tension: [/\bwait(ing|ed)?\b/i, /\bpressure\b/i, /\brisk/i, /\bdeadline\b/i, /\bone (shot|chance)\b/i, /\bnervous\b/i, /\bheart\b/i],
  frustration: [/\bnever (did|worked|changed)\b/i, /\bagain\b/i, /\bstuck\b/i, /\bnothing\b/i, /\bnobody (was|used|cared)\b/i, /\bfail(ed|ing|ure)?\b/i, /\bzero\b/i, /\bsame\b/i, /\bhated?\b/i],
  doubt: [/\bmaybe\b/i, /\bwhat if\b/i, /\bnot sure\b/i, /\bshould i\b/i, /\bwonder(ed)? if\b/i, /\bdoubt/i, /\blying\b/i, /\bpretend/i],
  isolation: [/\balone\b/i, /\blonely\b/i, /\bno one\b/i, /\bempty\b/i, /\b(2|3|4)\s?am\b/i, /\bat night\b/i, /\bone night\b/i],
  vulnerability: [/\bscared\b/i, /\bafraid\b/i, /\bashamed\b/i, /\bhonest(ly)?\b/i, /\btruth is\b/i, /\bcried\b/i, /\badmit\b/i, /\blying to myself\b/i, /\bbroke\b/i],
  determination: [/\bdecided\b/i, /\bdeleted\b/i, /\bstart(ed)? over\b/i, /\bcommit/i, /\bno matter\b/i, /\bwent all in\b/i, /\bquit\b/i, /\bkept going\b/i, /\bso i\b/i, /\bbuild(ing)?\b/i],
  urgency: [/\bnow\b/i, /\btoday\b/i, /\bright now\b/i, /\bbefore it'?s too late\b/i, /\bweeks? left\b/i, /\bmonths? left\b/i, /\brunway\b/i, /\bfast\b/i, /!$/],
  hope: [/\bfirst time\b/i, /\bmaybe this\b/i, /\bcould work\b/i, /\bstarted to\b/i, /\bfinally\b/i, /\bsomeone\b/i, /\bnext morning\b/i],
  relief: [/\bfinally\b/i, /\bbreathe\b/i, /\bover\b/i, /\bsurvived\b/i, /\bmade it\b/i],
  pride: [/\bbuilt\b/i, /\bproud\b/i, /\bwe did\b/i, /\bshipped\b/i, /\blaunched\b/i],
  awe: [/\bthen (ten|a hundred|a thousand|\d+)/i, /\bhundred\b/i, /\bthousand\b/i, /\bmillion\b/i, /\bexploded\b/i, /\bviral\b/i, /\bgrew\b/i],
  calm: [/\bslow(ly)?\b/i, /\bsimple\b/i, /\bquiet\b/i, /\bfocus\b/i, /\bone thing\b/i],
  humor: [/\blol\b/i, /\bjoke\b/i, /\bfunny\b/i, /\bembarrass/i, /\bplot twist\b/i, /😂|🤣/],
  triumph: [/\bpaid\b/i, /\bwon\b/i, /\bclosed\b/i, /\braised\b/i, /\bsold\b/i, /\bfirst customer\b/i, /\bsigned\b/i, /\byes\b/i, /\bworked\b/i],
  reflection: [/\blearned\b/i, /\brealized\b/i, /\blesson\b/i, /\blooking back\b/i, /\bnobody tells you\b/i, /\bthe hardest part\b/i, /\bwhat i('d| would)\b/i, /\bask yourself\b/i],
};

const ROLE_DEFAULT_EMOTION: Record<NarrativeRole, Emotion> = {
  hook: "curiosity",
  setup: "tension",
  context: "calm",
  conflict: "frustration",
  escalation: "tension",
  turn: "determination",
  insight: "reflection",
  proof: "triumph",
  resolution: "hope",
  cta: "determination",
};

export function scoreEmotions(text: string): Partial<Record<Emotion, number>> {
  const scores: Partial<Record<Emotion, number>> = {};
  for (const [emotion, patterns] of Object.entries(LEXICON) as [Emotion, RegExp[]][]) {
    const hits = patterns.reduce((n, re) => n + (re.test(text) ? 1 : 0), 0);
    if (hits) scores[emotion] = hits;
  }
  return scores;
}

/* ── Narrative role & connector ───────────────────────────────── */

const CTA = /\b(follow|subscribe|comments?|link in (my )?bio|save this|share this|dm me|join|waitlist|try it|sign up)\b/i;
const TURN = /^(but|however|until|then one|one (day|night|morning)|so one|that'?s when|and then)\b/i;
const THEREFORE = /^(so|that'?s why|which (is why|meant)|because of that|therefore|now)\b/i;
const INSIGHT = /\b(nobody tells you|here'?s what|the (hardest|real|biggest) (part|lesson|thing)|i (realized|learned)|the truth|the secret|lesson)\b/i;
const PROOF = /\b(then (ten|a hundred|\d+)|first time|paid|customers?|users?|revenue|\$\d|\d+ (people|users|customers))\b/i;

export interface BeatAnalysis {
  text: string;
  emotion: Emotion;
  narrativeRole: NarrativeRole;
  connector: "and" | "but" | "therefore";
  intensity: number;
}

export function analyzeBeats(texts: string[]): BeatAnalysis[] {
  const n = texts.length;
  const out: BeatAnalysis[] = [];
  let turned = false;

  texts.forEach((text, i) => {
    const pos = n === 1 ? 0 : i / (n - 1);
    const trimmed = text.trim();

    let connector: BeatAnalysis["connector"] = "and";
    if (i > 0 && TURN.test(trimmed)) connector = "but";
    else if (i > 0 && THEREFORE.test(trimmed)) connector = "therefore";

    let role: NarrativeRole;
    if (i === 0) role = "hook";
    else if (i === n - 1 && CTA.test(trimmed)) role = "cta";
    else if (INSIGHT.test(trimmed)) role = "insight";
    else if (connector === "but" && !turned) {
      role = "turn";
      turned = true;
    } else if (PROOF.test(trimmed) && pos > 0.4) role = "proof";
    else if (pos < 0.25) role = "setup";
    else if (pos < 0.45) role = turned ? "escalation" : "conflict";
    else if (pos < 0.7) role = turned ? "proof" : "escalation";
    else role = "resolution";

    const scores = scoreEmotions(trimmed);
    // Role priors: nudge toward the emotion a role usually carries.
    const prior = ROLE_DEFAULT_EMOTION[role];
    scores[prior] = (scores[prior] ?? 0) + 0.6;
    if (role === "hook") scores.curiosity = (scores.curiosity ?? 0) + 0.5;
    const emotion = (Object.entries(scores) as [Emotion, number][]).sort((a, b) => b[1] - a[1])[0][0];

    const base: Record<NarrativeRole, number> = {
      hook: 6, setup: 4, context: 3, conflict: 6, escalation: 7, turn: 8, insight: 6, proof: 8, resolution: 6, cta: 5,
    };
    let intensity = base[role];
    if (/!/.test(trimmed)) intensity += 1;
    if (/\b(never|nobody|everything|every|nothing)\b/i.test(trimmed)) intensity += 1;
    if (Math.abs(pos - 0.72) < 0.12) intensity += 1; // emotional peak zone
    intensity = Math.max(1, Math.min(10, intensity));

    out.push({ text: trimmed, emotion, narrativeRole: role, connector, intensity });
  });
  return out;
}

/* ── Subject anchors ──────────────────────────────────────────── */

export interface Anchor {
  object: string;
  place: string;
  query: string;
}

const ANCHORS: Array<{ re: RegExp; anchor: Anchor }> = [
  { re: /\b(bank|broke|runway|\$\d|money|savings|rent)\b/i, anchor: { object: "your bank app balance glowing on the phone", place: "the desk", query: "phone banking app dark" } },
  { re: /\b(dashboard|analytics|users?|signups?|nobody (was )?using|metrics?)\b/i, anchor: { object: "the analytics dashboard stuck at zero", place: "the desk", query: "analytics dashboard screen night" } },
  { re: /\b(investors?|vcs?|pitch(ed)?|rais(e|ed|ing)|funding|rejections?)\b/i, anchor: { object: "a stack of printed rejection emails", place: "the kitchen table", query: "rejection letters stack table" } },
  { re: /\b(code|coding|bug|deploy|ship(ped)?|feature)\b/i, anchor: { object: "code scrolling, reflected in your glasses", place: "the desk", query: "code reflection glasses dark" } },
  { re: /\b(cofounder|co-founder|team|hire|hired)\b/i, anchor: { object: "an empty second chair at the table", place: "the kitchen table", query: "empty chair office night" } },
  { re: /\b(launch(ed)?|product|app|demo)\b/i, anchor: { object: "the product open on your phone", place: "the desk", query: "app on phone hand close up" } },
  { re: /\b(job|quit|9-5|boss|corporate)\b/i, anchor: { object: "your old work badge on the desk", place: "the desk", query: "id badge lanyard desk" } },
  { re: /\b(customers?|paid|sale|revenue)\b/i, anchor: { object: "a payment notification on the lock screen", place: "the desk", query: "phone notification lock screen" } },
];

const DEFAULT_ANCHOR: Anchor = { object: "your notebook of ideas", place: "the desk", query: "notebook desk lamp" };

export function findAnchor(text: string): Anchor | null {
  for (const { re, anchor } of ANCHORS) if (re.test(text)) return anchor;
  return null;
}

export function scriptAnchor(script: string): Anchor {
  let best: Anchor | null = null;
  let bestHits = 0;
  for (const { re, anchor } of ANCHORS) {
    const hits = (script.match(new RegExp(re.source, "gi")) ?? []).length;
    if (hits > bestHits) {
      bestHits = hits;
      best = anchor;
    }
  }
  return best ?? DEFAULT_ANCHOR;
}

export function overlayText(text: string): string {
  const clause = text.split(/[,;:—–]|\.\s/)[0].replace(/[.!?…]+$/, "").trim();
  const words = clause.split(/\s+/);
  return words.length > 8 ? `${words.slice(0, 7).join(" ")}…` : clause;
}
