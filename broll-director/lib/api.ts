"use client";

import type { DirectorOutput, DirectRequest, FootageTags, RegenerateRequest, ShotSpec } from "./schema";
import type { IntegrationStatus } from "./types";

const TOKEN_KEY = "broll.accessToken";

export function getAccessToken() {
  if (typeof window === "undefined") return "";
  return localStorage.getItem(TOKEN_KEY) ?? "";
}
export function setAccessToken(v: string) {
  if (v) localStorage.setItem(TOKEN_KEY, v);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(
    message: string,
    public code = "error",
    public status = 0,
  ) {
    super(message);
  }
}

function headers(): HeadersInit {
  const h: Record<string, string> = { "Content-Type": "application/json" };
  const t = getAccessToken();
  if (t) h["x-app-token"] = t;
  return h;
}

async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { method: "POST", headers: headers(), body: JSON.stringify(body), signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new ApiError("Cancelled", "aborted");
    throw new ApiError("Network error — check your connection.", "network");
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(json?.error ?? `Request failed (${res.status})`, json?.code ?? "http_error", res.status);
  }
  return json as T;
}

export async function fetchIntegrations(): Promise<IntegrationStatus | null> {
  try {
    const t = getAccessToken();
    const res = await fetch("/api/config", { cache: "no-store", headers: t ? { "x-app-token": t } : undefined });
    if (!res.ok) return null;
    return (await res.json()) as IntegrationStatus;
  } catch {
    return null;
  }
}

export interface DirectProgress {
  stage: "thinking" | "writing";
  beats: number;
  chars: number;
}

/** Stream a storyboard from the AI director. */
export async function directWithAI(
  body: DirectRequest,
  onProgress: (p: DirectProgress) => void,
  signal?: AbortSignal,
): Promise<{ data: DirectorOutput; model: string }> {
  let res: Response;
  try {
    res = await fetch("/api/direct", { method: "POST", headers: headers(), body: JSON.stringify(body), signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new ApiError("Cancelled", "aborted");
    throw new ApiError("Network error — check your connection.", "network");
  }
  if (!res.ok || !res.body) {
    const json = await res.json().catch(() => null);
    throw new ApiError(json?.error ?? `Request failed (${res.status})`, json?.code ?? "http_error", res.status);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.type === "progress") onProgress(msg);
      else if (msg.type === "result") return { data: msg.data, model: msg.model };
      else if (msg.type === "error") throw new ApiError(msg.error, msg.code, msg.status);
    }
  }
  throw new ApiError("The director stopped before finishing. Please try again.", "incomplete");
}

export function regenerateWithAI(body: RegenerateRequest, signal?: AbortSignal) {
  return post<{ shot: ShotSpec; model: string }>("/api/shot", body, signal);
}

export function analyzeFootageWithAI(body: { name: string; durationSec?: number; frames: string[] }, signal?: AbortSignal) {
  return post<{ tags: FootageTags; model: string }>("/api/footage", body, signal);
}

export interface PexelsPhoto {
  id: number;
  url: string;
  thumb: string;
  photographer: string;
  photographerUrl: string;
  pageUrl: string;
  alt: string;
}

export function searchReferences(query: string) {
  return post<{ results: PexelsPhoto[] }>("/api/references", { mode: "search", query });
}

export function generateReference(prompt: string) {
  return post<{ image: string; model: string }>("/api/references", { mode: "generate", prompt });
}
