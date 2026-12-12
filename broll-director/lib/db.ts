"use client";

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { CreatorProfile } from "./schema";
import type { MediaItem, Project } from "./types";

/**
 * Local-first persistence. Everything — projects, footage, reference
 * images — lives in the browser's IndexedDB, so the app works on a phone
 * with no database to provision, and footage never leaves the device
 * unless you ask the AI to analyse sampled frames.
 */

interface BrollDB extends DBSchema {
  projects: { key: string; value: Project; indexes: { updatedAt: string } };
  media: { key: string; value: MediaItem; indexes: { createdAt: string } };
  blobs: { key: string; value: Blob };
  kv: { key: string; value: unknown };
}

let dbPromise: Promise<IDBPDatabase<BrollDB>> | null = null;

export function db() {
  dbPromise ??= openDB<BrollDB>("broll-director", 1, {
    upgrade(d) {
      const p = d.createObjectStore("projects", { keyPath: "id" });
      p.createIndex("updatedAt", "updatedAt");
      const m = d.createObjectStore("media", { keyPath: "id" });
      m.createIndex("createdAt", "createdAt");
      d.createObjectStore("blobs");
      d.createObjectStore("kv");
    },
  });
  return dbPromise;
}

export const store = {
  async listProjects(): Promise<Project[]> {
    const all = await (await db()).getAll("projects");
    return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  },
  async getProject(id: string) {
    return (await db()).get("projects", id);
  },
  async putProject(p: Project) {
    await (await db()).put("projects", p);
  },
  async deleteProject(id: string) {
    await (await db()).delete("projects", id);
  },

  async listMedia(): Promise<MediaItem[]> {
    const all = await (await db()).getAll("media");
    return all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },
  async putMedia(m: MediaItem) {
    await (await db()).put("media", m);
  },
  async deleteMedia(id: string) {
    const d = await db();
    const m = await d.get("media", id);
    const tx = d.transaction(["media", "blobs"], "readwrite");
    await tx.objectStore("media").delete(id);
    if (m) await tx.objectStore("blobs").delete(m.blobKey);
    await tx.done;
  },

  async putBlob(key: string, blob: Blob) {
    await (await db()).put("blobs", blob, key);
  },
  async getBlob(key: string) {
    return (await db()).get("blobs", key);
  },
  async deleteBlob(key: string) {
    await (await db()).delete("blobs", key);
  },

  async getKV<T>(key: string): Promise<T | undefined> {
    return (await (await db()).get("kv", key)) as T | undefined;
  },
  async setKV(key: string, value: unknown) {
    await (await db()).put("kv", value, key);
  },
};

export type Store = typeof store;
export type { CreatorProfile };
