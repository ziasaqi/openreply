import { callStructured, checkAccess, errorResponse } from "@/lib/ai/server";
import { DIRECTOR_SYSTEM, profileBlock } from "@/lib/ai/prompts";
import { RegenerateRequest, SHOT_KIND_HINTS, ShotSpec } from "@/lib/schema";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

/** POST /api/shot — regenerate one alternative for one beat. */
export async function POST(req: Request) {
  try {
    checkAccess(req);
    const parsed = RegenerateRequest.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid request", code: "invalid_request" }, { status: 400 });
    }
    const r = parsed.data;
    const user = [
      profileBlock(r.profile),
      "",
      "Full script for context:",
      '"""',
      r.scriptContext,
      '"""',
      "",
      `Beat to re-shoot: "${r.beat.text}"`,
      `Emotion: ${r.beat.emotion} · role: ${r.beat.narrativeRole}`,
      `Intention: ${r.beat.intention}`,
      `Symbolism: ${r.beat.symbolism}`,
      `What the visual must add: ${r.beat.narrationContrast}`,
      "",
      `Neighbouring shots (avoid repeating these ideas or their shot sizes): ${r.neighbours.join(" | ") || "none"}`,
      "",
      `The current ${r.kind} alternative is "${r.current.title}": ${r.current.whatToFilm}`,
      `Write a genuinely DIFFERENT ${r.kind} shot (${SHOT_KIND_HINTS[r.kind]}). Different idea, not a re-wording.`,
      r.direction ? `Creator's direction for the new shot: ${r.direction}` : "",
      "Return one shot object.",
    ].join("\n");

    const { data, model } = await callStructured({
      schema: ShotSpec,
      system: DIRECTOR_SYSTEM,
      content: user,
      maxTokens: 16000,
      effort: "medium",
      signal: req.signal,
    });
    return Response.json({ shot: data, model });
  } catch (e) {
    return errorResponse(e);
  }
}
