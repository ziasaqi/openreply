import { z } from "zod";
import { checkAccess, DirectorError, errorResponse } from "@/lib/ai/server";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

const Body = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("search"), query: z.string().min(2).max(120) }),
  z.object({ mode: z.literal("generate"), prompt: z.string().min(10).max(1800) }),
]);

export interface PexelsResult {
  id: number;
  url: string;
  thumb: string;
  photographer: string;
  photographerUrl: string;
  pageUrl: string;
  alt: string;
}

/**
 * POST /api/references
 *  - mode "search":   real reference photographs from Pexels (PEXELS_API_KEY)
 *  - mode "generate": an AI-generated framing reference (OPENAI_API_KEY)
 * Returns 503 with a clear message when the provider isn't configured.
 */
export async function POST(req: Request) {
  try {
    checkAccess(req);
    const parsed = Body.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Invalid request", code: "invalid_request" }, { status: 400 });
    const body = parsed.data;

    if (body.mode === "search") {
      const key = process.env.PEXELS_API_KEY?.trim();
      if (!key) throw new DirectorError("Pexels isn't configured. Set PEXELS_API_KEY to search reference photos.", 503, "pexels_not_configured");
      const url = `https://api.pexels.com/v1/search?${new URLSearchParams({ query: body.query, orientation: "portrait", per_page: "8" })}`;
      const res = await fetch(url, { headers: { Authorization: key }, signal: req.signal });
      if (!res.ok) throw new DirectorError(`Pexels search failed (${res.status}).`, res.status === 401 ? 401 : 502, "pexels_error");
      const json = (await res.json()) as {
        photos: Array<{ id: number; url: string; alt: string; photographer: string; photographer_url: string; src: { portrait: string; medium: string } }>;
      };
      const results: PexelsResult[] = json.photos.map((p) => ({
        id: p.id,
        url: p.src.portrait,
        thumb: p.src.medium,
        photographer: p.photographer,
        photographerUrl: p.photographer_url,
        pageUrl: p.url,
        alt: p.alt,
      }));
      return Response.json({ results });
    }

    const key = process.env.OPENAI_API_KEY?.trim();
    if (!key) throw new DirectorError("AI image generation isn't configured. Set OPENAI_API_KEY.", 503, "images_not_configured");
    const model = process.env.OPENAI_IMAGE_MODEL?.trim() || "gpt-image-1";
    const res = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, prompt: body.prompt, size: "1024x1536", n: 1, quality: "medium" }),
      signal: req.signal,
    });
    if (!res.ok) {
      const detail = await res.json().catch(() => null);
      const msg = (detail as { error?: { message?: string } } | null)?.error?.message;
      throw new DirectorError(`Image generation failed${msg ? `: ${msg}` : ` (${res.status})`}`, 502, "images_error");
    }
    const json = (await res.json()) as { data: Array<{ b64_json?: string }> };
    const b64 = json.data?.[0]?.b64_json;
    if (!b64) throw new DirectorError("The image service returned no image.", 502, "images_empty");
    return Response.json({ image: `data:image/png;base64,${b64}`, model });
  } catch (e) {
    return errorResponse(e);
  }
}
