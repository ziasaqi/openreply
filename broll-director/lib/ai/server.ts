import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import type { IntegrationStatus } from "../types";

export const DEFAULT_MODEL = "claude-opus-5-5";
const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
type Effort = (typeof EFFORTS)[number];

export function aiConfig() {
  const model = process.env.ANTHROPIC_MODEL?.trim() || DEFAULT_MODEL;
  const raw = process.env.AI_EFFORT?.trim() as Effort | undefined;
  const effort: Effort = raw && EFFORTS.includes(raw) ? raw : "high";
  return { configured: Boolean(process.env.ANTHROPIC_API_KEY?.trim() || process.env.ANTHROPIC_AUTH_TOKEN?.trim()), model, effort };
}

export function integrationStatus(): IntegrationStatus {
  const ai = aiConfig();
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim();
  return {
    ai: { configured: ai.configured, model: ai.model, effort: ai.effort },
    pexels: { configured: Boolean(process.env.PEXELS_API_KEY?.trim()) },
    openaiImages: {
      configured: Boolean(process.env.OPENAI_API_KEY?.trim()),
      model: process.env.OPENAI_IMAGE_MODEL?.trim() || "gpt-image-1",
    },
    googleDrive: { configured: Boolean(clientId), clientId: clientId || undefined },
    accessToken: { required: Boolean(process.env.APP_ACCESS_TOKEN?.trim()) },
  };
}

/** Errors that are safe to show to the user verbatim. */
export class DirectorError extends Error {
  constructor(
    message: string,
    public status = 500,
    public code = "director_error",
  ) {
    super(message);
  }
}

export function checkAccess(req: Request) {
  const token = process.env.APP_ACCESS_TOKEN?.trim();
  if (!token) return;
  if (req.headers.get("x-app-token") !== token) {
    throw new DirectorError("This deployment is protected. Enter the access passcode in Settings.", 401, "access_denied");
  }
}

let client: Anthropic | null = null;
function getClient() {
  if (!aiConfig().configured) {
    throw new DirectorError("Claude is not configured. Set ANTHROPIC_API_KEY on the server.", 503, "ai_not_configured");
  }
  client ??= new Anthropic({ maxRetries: 2, timeout: 280_000 });
  return client;
}

export interface StructuredCall<S extends z.ZodType> {
  schema: S;
  system: string;
  content: Anthropic.Beta.BetaContentBlockParam[] | string;
  maxTokens?: number;
  effort?: Effort;
  signal?: AbortSignal;
  /** Called with the number of output characters streamed so far. */
  onProgress?: (chars: number, text: string) => void;
}

/**
 * One structured-output call to Claude, streamed (long outputs), with
 * server-side refusal fallback, stop-reason checks and Zod validation.
 */
export async function callStructured<S extends z.ZodType>(call: StructuredCall<S>): Promise<{ data: z.infer<S>; model: string }> {
  const anthropic = getClient();
  const { model, effort } = aiConfig();
  const format = zodOutputFormat(call.schema);

  let text = "";
  try {
    const stream = anthropic.beta.messages.stream(
      {
        model,
        max_tokens: call.maxTokens ?? 64000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        thinking: { type: "adaptive" },
        output_config: { effort: call.effort ?? effort, format },
        system: [{ type: "text", text: call.system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: call.content }],
      },
      { signal: call.signal },
    );
    stream.on("text", (delta) => {
      text += delta;
      call.onProgress?.(text.length, text);
    });
    const message = await stream.finalMessage();

    if (message.stop_reason === "refusal") {
      throw new DirectorError("Claude declined to direct this script. Try rephrasing sensitive parts.", 422, "refusal");
    }
    if (message.stop_reason === "max_tokens") {
      throw new DirectorError("The script is too long to direct in one pass. Split it into shorter parts.", 413, "too_long");
    }

    const body = message.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
      .map((b) => b.text)
      .join("");
    let json: unknown;
    try {
      json = JSON.parse(body);
    } catch {
      throw new DirectorError("Claude returned malformed JSON. Please try again.", 502, "bad_json");
    }
    const parsed = call.schema.safeParse(json);
    if (!parsed.success) {
      console.error("[director] schema validation failed", parsed.error.issues.slice(0, 5));
      throw new DirectorError("Claude's response didn't match the storyboard schema. Please try again.", 502, "schema_mismatch");
    }
    return { data: parsed.data, model: message.model };
  } catch (err) {
    throw toDirectorError(err);
  }
}

export function toDirectorError(err: unknown): DirectorError {
  if (err instanceof DirectorError) return err;
  if (err instanceof Anthropic.AuthenticationError) {
    return new DirectorError("The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.", 401, "auth");
  }
  if (err instanceof Anthropic.PermissionDeniedError) {
    return new DirectorError("This API key can't use the configured model.", 403, "permission");
  }
  if (err instanceof Anthropic.NotFoundError) {
    return new DirectorError(`Model not found: ${aiConfig().model}. Check ANTHROPIC_MODEL.`, 404, "model_not_found");
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new DirectorError("Claude is rate-limited right now. Wait a moment and try again.", 429, "rate_limited");
  }
  if (err instanceof Anthropic.BadRequestError) {
    return new DirectorError(`Claude rejected the request: ${err.message}`, 400, "bad_request");
  }
  if (err instanceof Anthropic.APIConnectionTimeoutError) {
    return new DirectorError("Claude took too long to respond. Try a shorter script or lower AI_EFFORT.", 504, "timeout");
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return new DirectorError("Couldn't reach the Anthropic API from the server.", 502, "connection");
  }
  if (err instanceof Anthropic.APIError) {
    return new DirectorError(`Anthropic API error (${err.status ?? "unknown"}).`, err.status ?? 500, "api_error");
  }
  if (err instanceof Error && err.name === "AbortError") {
    return new DirectorError("Request cancelled.", 499, "aborted");
  }
  console.error("[director] unexpected error", err);
  return new DirectorError("Something went wrong while directing. Please try again.", 500, "unknown");
}

export function errorResponse(err: unknown) {
  const e = toDirectorError(err);
  return Response.json({ error: e.message, code: e.code }, { status: e.status });
}
