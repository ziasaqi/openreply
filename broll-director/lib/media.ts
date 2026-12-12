"use client";

import type { FootageTags, ShotSize } from "./schema";
import type { ShotPlan } from "./types";

export interface Probe {
  kind: "video" | "image";
  durationSec?: number;
  width: number;
  height: number;
  thumbnail: string;
  frames: string[];
  luminance: number;
  motion: number;
}

function once(el: HTMLMediaElement, event: string, timeoutMs = 8000) {
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), timeoutMs);
    el.addEventListener(event, () => { clearTimeout(t); resolve(); }, { once: true });
    el.addEventListener("error", () => { clearTimeout(t); reject(new Error("media error")); }, { once: true });
  });
}

function drawFrame(source: CanvasImageSource, w: number, h: number, max = 512) {
  const scale = Math.min(1, max / Math.max(w, h));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return { canvas, ctx };
}

function stats(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const data = ctx.getImageData(0, 0, w, h).data;
  const small: number[] = [];
  let sum = 0;
  const step = 4 * 8;
  for (let i = 0; i < data.length; i += step) {
    const y = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    sum += y;
    small.push(y);
  }
  return { lum: sum / Math.max(1, small.length), small };
}

/** Read duration, a thumbnail, and 3 sampled frames from a clip, locally. */
export async function probeMedia(blob: Blob): Promise<Probe> {
  const url = URL.createObjectURL(blob);
  try {
    if (blob.type.startsWith("image/")) {
      const img = new Image();
      img.src = url;
      await img.decode();
      const { canvas, ctx } = drawFrame(img, img.naturalWidth, img.naturalHeight);
      const s = stats(ctx, canvas.width, canvas.height);
      const jpg = canvas.toDataURL("image/jpeg", 0.78);
      return { kind: "image", width: img.naturalWidth, height: img.naturalHeight, thumbnail: jpg, frames: [jpg], luminance: s.lum, motion: 0 };
    }

    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;
    video.load();
    await once(video, "loadeddata", 15000);
    const duration = Number.isFinite(video.duration) ? video.duration : 0;
    const w = video.videoWidth || 720;
    const h = video.videoHeight || 1280;
    const frames: string[] = [];
    const lums: number[] = [];
    const smalls: number[][] = [];
    for (const p of [0.12, 0.5, 0.88]) {
      const t = duration ? Math.min(duration - 0.05, Math.max(0, duration * p)) : 0;
      if (Math.abs(video.currentTime - t) > 0.01) {
        video.currentTime = t;
        await once(video, "seeked").catch(() => undefined);
      }
      const { canvas, ctx } = drawFrame(video, w, h);
      const s = stats(ctx, canvas.width, canvas.height);
      lums.push(s.lum);
      smalls.push(s.small);
      frames.push(canvas.toDataURL("image/jpeg", 0.72));
    }
    let motion = 0;
    for (let f = 1; f < smalls.length; f++) {
      const a = smalls[f - 1];
      const b = smalls[f];
      let d = 0;
      for (let i = 0; i < Math.min(a.length, b.length); i++) d += Math.abs(a[i] - b[i]);
      motion += d / Math.max(1, a.length);
    }
    return {
      kind: "video",
      durationSec: duration || undefined,
      width: w,
      height: h,
      thumbnail: frames[1] ?? frames[0],
      frames,
      luminance: lums.reduce((x, y) => x + y, 0) / lums.length,
      motion: motion / Math.max(1, smalls.length - 1),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Basic, honest tags from pixel statistics only. They describe light and
 * motion; everything the pixels can't tell us is left for the creator or
 * the AI to fill in.
 */
export function heuristicTags(p: Probe, name: string): FootageTags {
  const lighting = p.luminance < 60 ? "Low-key / night" : p.luminance > 165 ? "Bright, high-key" : "Natural / mixed";
  const cameraMovement = p.kind === "image" ? "Still image" : p.motion > 28 ? "Moving / handheld" : p.motion > 12 ? "Subtle movement" : "Static / locked off";
  const orientation = p.height >= p.width ? "vertical" : "horizontal";
  const cleanName = name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " ");
  return {
    description: `${orientation === "vertical" ? "Vertical" : "Horizontal"} clip "${cleanName}" — not analysed yet`,
    environment: "Unknown",
    action: "Unknown",
    cameraMovement,
    shotSize: "MS",
    emotion: p.luminance < 60 ? "isolation" : "calm",
    lighting,
    subject: "Unknown",
    storytellingPotential: [],
  };
}

/** Tags for a clip that was filmed for a planned shot — we already know what it is. */
export function tagsFromShot(shot: ShotPlan, emotion: FootageTags["emotion"]): FootageTags {
  return {
    description: shot.whatToFilm,
    environment: shot.location,
    action: shot.subjectMovement,
    cameraMovement: shot.cameraMovement,
    shotSize: shot.shotSize as ShotSize,
    emotion,
    lighting: shot.lighting,
    subject: shot.title,
    storytellingPotential: [shot.psychology.split(".")[0]],
  };
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const [head, b64] = dataUrl.split(",");
  const mime = head.match(/data:([^;]+)/)?.[1] ?? "image/png";
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

export function downloadText(filename: string, text: string, mime = "text/plain") {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
