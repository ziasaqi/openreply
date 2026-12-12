"use client";

/**
 * Google Drive import via Google Identity Services (OAuth token model).
 * The browser gets a short-lived, read-only access token after the user
 * consents; nothing is stored server-side. Requires
 * NEXT_PUBLIC_GOOGLE_CLIENT_ID with this site as an authorised JS origin.
 */

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GisTokenClient {
  requestAccessToken: (opts?: { prompt?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (cfg: {
            client_id: string;
            scope: string;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: { type: string; message?: string }) => void;
          }) => GisTokenClient;
          revoke: (token: string, cb?: () => void) => void;
        };
      };
    };
  }
}

const SCOPE = "https://www.googleapis.com/auth/drive.readonly";
let gisPromise: Promise<void> | null = null;

function loadGis() {
  gisPromise ??= new Promise<void>((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve();
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      gisPromise = null;
      reject(new Error("Couldn't load Google sign-in. Check your connection or content blockers."));
    };
    document.head.appendChild(s);
  });
  return gisPromise;
}

let cached: { token: string; expires: number } | null = null;

export async function connectDrive(clientId: string): Promise<string> {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  await loadGis();
  return new Promise<string>((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error(r.error_description || r.error || "Google sign-in failed"));
        cached = { token: r.access_token, expires: Date.now() + (r.expires_in ?? 3600) * 1000 };
        resolve(r.access_token);
      },
      error_callback: (e) => reject(new Error(e.message || (e.type === "popup_closed" ? "Sign-in window closed" : "Google sign-in failed"))),
    });
    client.requestAccessToken({ prompt: "" });
  });
}

export function disconnectDrive() {
  if (cached && window.google) window.google.accounts.oauth2.revoke(cached.token);
  cached = null;
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  thumbnailLink?: string;
  modifiedTime?: string;
  videoMediaMetadata?: { durationMillis?: string; width?: number; height?: number };
}

export async function listDriveVideos(token: string, query = "", pageToken?: string) {
  const q = ["trashed = false", "(mimeType contains 'video/' or mimeType contains 'image/')"];
  if (query.trim()) q.push(`name contains '${query.replace(/['\\]/g, "")}'`);
  const params = new URLSearchParams({
    q: q.join(" and "),
    fields: "nextPageToken, files(id,name,mimeType,size,thumbnailLink,modifiedTime,videoMediaMetadata)",
    pageSize: "40",
    orderBy: "modifiedTime desc",
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });
  if (pageToken) params.set("pageToken", pageToken);
  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) {
    cached = null;
    throw new Error("Google session expired — connect again.");
  }
  if (!res.ok) throw new Error(`Drive listing failed (${res.status})`);
  return (await res.json()) as { files: DriveFile[]; nextPageToken?: string };
}

export async function downloadDriveFile(token: string, file: DriveFile, onProgress?: (loaded: number) => void): Promise<Blob> {
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${file.id}?alt=media&supportsAllDrives=true`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok || !res.body) throw new Error(`Download failed (${res.status})`);
  const reader = res.body.getReader();
  const chunks: BlobPart[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value as BlobPart);
    loaded += value.length;
    onProgress?.(loaded);
  }
  return new Blob(chunks, { type: file.mimeType });
}
