import type Anthropic from "@anthropic-ai/sdk";
import { callStructured, checkAccess, errorResponse } from "@/lib/ai/server";
import { FOOTAGE_SYSTEM } from "@/lib/ai/prompts";
import { FootageRequest, FootageTags } from "@/lib/schema";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

/** POST /api/footage — tag a clip from 1-4 sampled JPEG frames (data URLs or base64). */
export async function POST(req: Request) {
  try {
    checkAccess(req);
    const parsed = FootageRequest.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return Response.json({ error: "Send 1-4 JPEG frames", code: "invalid_request" }, { status: 400 });
    }
    const { frames, name, durationSec } = parsed.data;
    const images: Anthropic.Beta.BetaContentBlockParam[] = frames.map((f) => {
      const data = f.replace(/^data:image\/\w+;base64,/, "");
      if (data.length > 1_500_000) throw new Error("frame too large");
      return { type: "image", source: { type: "base64", media_type: "image/jpeg", data } };
    });
    const { data, model } = await callStructured({
      schema: FootageTags,
      system: FOOTAGE_SYSTEM,
      content: [
        ...images,
        { type: "text", text: `File name: ${name}${durationSec ? ` · duration ${durationSec.toFixed(1)}s` : ""}. Frames are in chronological order. Catalogue this clip.` },
      ],
      maxTokens: 8000,
      effort: "low",
      signal: req.signal,
    });
    return Response.json({ tags: data, model });
  } catch (e) {
    return errorResponse(e);
  }
}
