import { callStructured, checkAccess, errorResponse, toDirectorError } from "@/lib/ai/server";
import { DIRECTOR_SYSTEM, libraryBlock, profileBlock } from "@/lib/ai/prompts";
import { DirectorOutput, DirectRequest } from "@/lib/schema";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/**
 * POST /api/direct — script → storyboard.
 * Streams NDJSON: {type:"progress", beats, chars} … then {type:"result", data, model}
 * or {type:"error", error, code}. Streaming keeps mobile connections alive
 * while Claude thinks, and lets the UI show which beat is being written.
 */
export async function POST(req: Request) {
  try {
    checkAccess(req);
  } catch (e) {
    return errorResponse(e);
  }

  let body: DirectRequest;
  try {
    const parsed = DirectRequest.safeParse(await req.json());
    if (!parsed.success) {
      return Response.json({ error: parsed.error.issues[0]?.message ?? "Invalid request", code: "invalid_request" }, { status: 400 });
    }
    body = parsed.data;
  } catch {
    return Response.json({ error: "Request body must be JSON", code: "invalid_request" }, { status: 400 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      let lastBeats = -1;
      const heartbeat = setInterval(() => send({ type: "heartbeat" }), 8000);
      send({ type: "progress", stage: "thinking", beats: 0, chars: 0 });
      try {
        const user = [
          profileBlock(body.profile),
          "",
          libraryBlock(body.library),
          "",
          body.title ? `Working title: ${body.title}` : "",
          "Script:",
          '"""',
          body.script.trim(),
          '"""',
          "",
          "Direct this script. Plan the emotional arc and the motif first, then write every beat with three alternative shots.",
        ].join("\n");

        const { data, model } = await callStructured({
          schema: DirectorOutput,
          system: DIRECTOR_SYSTEM,
          content: user,
          signal: req.signal,
          onProgress: (chars, text) => {
            const beats = (text.match(/"text"\s*:/g) ?? []).length;
            if (beats !== lastBeats || chars % 2000 < 40) {
              lastBeats = beats;
              send({ type: "progress", stage: "writing", beats, chars });
            }
          },
        });
        if (!data.beats.length) throw new Error("empty storyboard");
        send({ type: "result", data, model });
      } catch (err) {
        const e = toDirectorError(err);
        send({ type: "error", error: e.message, code: e.code, status: e.status });
      } finally {
        clearInterval(heartbeat);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
