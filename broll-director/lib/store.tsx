"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { store } from "./db";
import { DEFAULT_PROFILE } from "./profile-default";
import { buildExampleProject } from "./example";
import { uid, nowIso } from "./id";
import { analyzeFootageWithAI, ApiError, fetchIntegrations } from "./api";
import { heuristicTags, probeMedia } from "./media";
import { CreatorProfile, type FootageTags } from "./schema";
import type { Beat, IntegrationStatus, MediaItem, Project, ShotPlan } from "./types";
import { newProject } from "./hydrate";

interface Toast {
  id: string;
  message: string;
  tone?: "default" | "error";
}

interface AppState {
  ready: boolean;
  projects: Project[];
  media: MediaItem[];
  profile: CreatorProfile;
  activeId: string | null;
  active: Project | null;
  integrations: IntegrationStatus | null;
  toasts: Toast[];
  setActive: (id: string | null) => void;
  createProject: (title: string, script: string) => Promise<Project>;
  updateProject: (id: string, fn: (p: Project) => Project) => void;
  deleteProject: (id: string) => Promise<void>;
  duplicateProject: (id: string) => Promise<Project | null>;
  restoreExample: () => Promise<Project>;
  saveProfile: (p: CreatorProfile) => Promise<void>;
  recordFeedback: (beat: Beat, shot: ShotPlan, verdict: "approved" | "rejected" | null) => void;
  addMedia: (blob: Blob, name: string, opts?: Partial<Pick<MediaItem, "source" | "driveFileId" | "shotRef" | "tags" | "tagSource">>) => Promise<MediaItem>;
  updateMedia: (item: MediaItem) => Promise<void>;
  deleteMedia: (id: string) => Promise<void>;
  analyzeMedia: (id: string) => Promise<"ai" | "heuristic">;
  refreshIntegrations: () => Promise<void>;
  toast: (message: string, tone?: Toast["tone"]) => void;
  importBackup: (data: unknown) => Promise<number>;
}

const Ctx = createContext<AppState | null>(null);

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useApp must be used inside <AppProvider>");
  return v;
}

const ACTIVE_KEY = "activeProjectId";

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [profile, setProfile] = useState<CreatorProfile>(DEFAULT_PROFILE);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const mediaRef = useRef<MediaItem[]>([]);
  const profileRef = useRef(profile);
  useEffect(() => {
    mediaRef.current = media;
  }, [media]);
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  const toast = useCallback((message: string, tone: Toast["tone"] = "default") => {
    const id = uid("t");
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === "error" ? 6000 : 3200);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let list = await store.listProjects();
        const seeded = await store.getKV<boolean>("seeded");
        if (!seeded) {
          const ex = buildExampleProject();
          await store.putProject(ex);
          await store.setKV("seeded", true);
          list = [ex, ...list];
        }
        const storedProfile = await store.getKV<CreatorProfile>("profile");
        const parsedProfile = storedProfile ? CreatorProfile.safeParse({ ...DEFAULT_PROFILE, ...storedProfile }) : null;
        const m = await store.listMedia();
        const savedActive = await store.getKV<string>(ACTIVE_KEY);
        if (cancelled) return;
        setProjects(list);
        setMedia(m);
        if (parsedProfile?.success) setProfile(parsedProfile.data);
        setActiveId(savedActive && list.some((p) => p.id === savedActive) ? savedActive : list[0]?.id ?? null);
      } catch (e) {
        console.error(e);
        toast("Couldn't open local storage. Private browsing may block it.", "error");
      } finally {
        if (!cancelled) setReady(true);
      }
      if (navigator.storage?.persist) navigator.storage.persist().catch(() => undefined);
    })();
    fetchIntegrations().then((s) => !cancelled && setIntegrations(s));
    return () => {
      cancelled = true;
    };
  }, [toast]);

  const setActive = useCallback((id: string | null) => {
    setActiveId(id);
    store.setKV(ACTIVE_KEY, id).catch(() => undefined);
  }, []);

  const createProject = useCallback(
    async (title: string, script: string) => {
      const p = newProject(title || "Untitled", script);
      await store.putProject(p);
      setProjects((ps) => [p, ...ps]);
      setActive(p.id);
      return p;
    },
    [setActive],
  );

  const updateProject = useCallback((id: string, fn: (p: Project) => Project) => {
    setProjects((ps) =>
      ps.map((p) => {
        if (p.id !== id) return p;
        const next = { ...fn(p), updatedAt: nowIso() };
        store.putProject(next).catch((e) => console.error("save failed", e));
        return next;
      }),
    );
  }, []);

  const deleteProject = useCallback(
    async (id: string) => {
      await store.deleteProject(id);
      setProjects((ps) => {
        const rest = ps.filter((p) => p.id !== id);
        if (activeId === id) setActive(rest[0]?.id ?? null);
        return rest;
      });
    },
    [activeId, setActive],
  );

  const duplicateProject = useCallback(
    async (id: string) => {
      const src = projects.find((p) => p.id === id);
      if (!src) return null;
      const t = nowIso();
      const copy: Project = structuredClone({ ...src, id: uid("proj"), title: `${src.title} (copy)`, createdAt: t, updatedAt: t, isExample: false });
      await store.putProject(copy);
      setProjects((ps) => [copy, ...ps]);
      return copy;
    },
    [projects],
  );

  const restoreExample = useCallback(async () => {
    const ex = buildExampleProject();
    await store.putProject(ex);
    setProjects((ps) => [ex, ...ps]);
    setActive(ex.id);
    return ex;
  }, [setActive]);

  const saveProfile = useCallback(async (p: CreatorProfile) => {
    setProfile(p);
    await store.setKV("profile", p);
  }, []);

  const recordFeedback = useCallback(
    (beat: Beat, shot: ShotPlan, verdict: "approved" | "rejected" | null) => {
      const p = profileRef.current;
      const entry = { title: shot.title, kind: shot.kind, whatToFilm: shot.whatToFilm, emotion: beat.emotion, at: nowIso() };
      const without = (list: CreatorProfile["approvedShots"]) => list.filter((s) => s.title !== shot.title);
      const next: CreatorProfile = {
        ...p,
        approvedShots: verdict === "approved" ? [...without(p.approvedShots), entry].slice(-60) : without(p.approvedShots),
        rejectedShots: verdict === "rejected" ? [...without(p.rejectedShots), entry].slice(-60) : without(p.rejectedShots),
      };
      saveProfile(next);
    },
    [saveProfile],
  );

  const addMedia: AppState["addMedia"] = useCallback(async (blob, name, opts = {}) => {
    const probe = await probeMedia(blob).catch(() => null);
    const blobKey = uid("blob");
    await store.putBlob(blobKey, blob);
    const item: MediaItem = {
      id: uid("media"),
      name,
      kind: blob.type.startsWith("image/") ? "image" : "video",
      mime: blob.type || "video/mp4",
      size: blob.size,
      durationSec: probe?.durationSec,
      width: probe?.width,
      height: probe?.height,
      blobKey,
      thumbnail: probe?.thumbnail,
      source: opts.source ?? "upload",
      driveFileId: opts.driveFileId,
      shotRef: opts.shotRef,
      tags: opts.tags ?? (probe ? heuristicTags(probe, name) : undefined),
      tagSource: opts.tagSource ?? (probe ? "heuristic" : "pending"),
      createdAt: nowIso(),
    };
    await store.putMedia(item);
    mediaRef.current = [item, ...mediaRef.current];
    setMedia((m) => [item, ...m]);
    return item;
  }, []);

  const updateMedia = useCallback(async (item: MediaItem) => {
    await store.putMedia(item);
    setMedia((m) => m.map((x) => (x.id === item.id ? item : x)));
  }, []);

  const deleteMedia = useCallback(async (id: string) => {
    await store.deleteMedia(id);
    mediaRef.current = mediaRef.current.filter((x) => x.id !== id);
    setMedia((m) => m.filter((x) => x.id !== id));
    // Unlink the clip from any shot or beat that used it.
    setProjects((ps) =>
      ps.map((p) => {
        const uses = p.beats.some((b) => b.library?.mediaId === id || Object.values(b.alternatives).some((s) => s.footageIds.includes(id)));
        if (!uses) return p;
        const next: Project = {
          ...p,
          updatedAt: nowIso(),
          beats: p.beats.map((b) => {
            const alternatives = Object.fromEntries(
              Object.entries(b.alternatives).map(([k, s]) => [k, s.footageIds.includes(id) ? { ...s, footageIds: s.footageIds.filter((f) => f !== id) } : s]),
            ) as Beat["alternatives"];
            if (b.library?.mediaId === id) return { ...b, alternatives, library: undefined, selected: b.selected === "library" ? "cinematic" : b.selected };
            return { ...b, alternatives };
          }),
        };
        store.putProject(next).catch((e) => console.error("save failed", e));
        return next;
      }),
    );
  }, []);

  const analyzeMedia = useCallback(
    async (id: string): Promise<"ai" | "heuristic"> => {
      const item = mediaRef.current.find((m) => m.id === id);
      if (!item) throw new Error("Clip not found");
      const blob = await store.getBlob(item.blobKey);
      if (!blob) throw new Error("Clip file is missing from this device");
      const probe = await probeMedia(blob);
      let tags: FootageTags;
      let source: MediaItem["tagSource"] = "heuristic";
      if (integrations?.ai.configured) {
        try {
          const res = await analyzeFootageWithAI({ name: item.name, durationSec: probe.durationSec, frames: probe.frames });
          tags = res.tags;
          source = "ai";
        } catch (e) {
          if (e instanceof ApiError) toast(`AI analysis failed: ${e.message}. Using basic tags.`, "error");
          tags = heuristicTags(probe, item.name);
        }
      } else {
        tags = heuristicTags(probe, item.name);
      }
      const next: MediaItem = { ...item, tags, tagSource: source, thumbnail: item.thumbnail ?? probe.thumbnail, durationSec: item.durationSec ?? probe.durationSec };
      await store.putMedia(next);
      setMedia((m) => m.map((x) => (x.id === id ? next : x)));
      return source === "ai" ? "ai" : "heuristic";
    },
    [integrations, toast],
  );

  const refreshIntegrations = useCallback(async () => {
    setIntegrations(await fetchIntegrations());
  }, []);

  const importBackup = useCallback(async (data: unknown) => {
    const d = data as { projects?: Project[]; profile?: CreatorProfile };
    let n = 0;
    if (Array.isArray(d.projects)) {
      for (const p of d.projects) {
        if (p && typeof p.id === "string" && Array.isArray(p.beats)) {
          await store.putProject(p);
          n++;
        }
      }
      setProjects(await store.listProjects());
    }
    if (d.profile) {
      const parsed = CreatorProfile.safeParse(d.profile);
      if (parsed.success) await saveProfile(parsed.data);
    }
    return n;
  }, [saveProfile]);

  const active = useMemo(() => projects.find((p) => p.id === activeId) ?? null, [projects, activeId]);

  const value: AppState = {
    ready,
    projects,
    media,
    profile,
    activeId,
    active,
    integrations,
    toasts,
    setActive,
    createProject,
    updateProject,
    deleteProject,
    duplicateProject,
    restoreExample,
    saveProfile,
    recordFeedback,
    addMedia,
    updateMedia,
    deleteMedia,
    analyzeMedia,
    refreshIntegrations,
    toast,
    importBackup,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Load a stored blob as an object URL (cached for the session). */
const urlCache = new Map<string, string>();
export function useBlobUrl(blobKey?: string) {
  const [url, setUrl] = useState<string | undefined>(() => (blobKey ? urlCache.get(blobKey) : undefined));
  useEffect(() => {
    if (!blobKey) return;
    let alive = true;
    const hit = urlCache.get(blobKey);
    if (hit) {
      // Cached URL from an earlier mount; keep state in sync.
      queueMicrotask(() => alive && setUrl(hit));
      return () => {
        alive = false;
      };
    }
    store.getBlob(blobKey).then((b) => {
      if (!b || !alive) return;
      const u = URL.createObjectURL(b);
      urlCache.set(blobKey, u);
      setUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [blobKey]);
  return blobKey ? url : undefined;
}
