"use client";

import { useCallback } from "react";
import { useApp } from "./store";
import { store } from "./db";
import { ApiError, generateReference, regenerateWithAI, type PexelsPhoto } from "./api";
import { regenerateOffline } from "./engine/direct";
import { toShotPlan, selectedShot } from "./hydrate";
import { dataUrlToBlob, tagsFromShot } from "./media";
import { uid, nowIso } from "./id";
import { SHOT_SIZE_LABELS, type ShotKind } from "./schema";
import type { Beat, Project, ReferenceImage, Selection, ShotPlan } from "./types";

export function useBeatActions(project: Project | null) {
  const app = useApp();
  const { updateProject, profile, integrations, addMedia, toast } = app;
  const pid = project?.id;

  const patchBeat = useCallback(
    (beatId: string, fn: (b: Beat) => Beat) => {
      if (!pid) return;
      updateProject(pid, (p) => ({ ...p, beats: p.beats.map((b) => (b.id === beatId ? fn(b) : b)) }));
    },
    [pid, updateProject],
  );

  const patchShot = useCallback(
    (beatId: string, kind: ShotKind, patch: Partial<ShotPlan>, edited = false) =>
      patchBeat(beatId, (b) => ({
        ...b,
        alternatives: { ...b.alternatives, [kind]: { ...b.alternatives[kind], ...patch, ...(edited ? { origin: "edited" as const } : {}) } },
      })),
    [patchBeat],
  );

  const select = useCallback((beatId: string, sel: Selection) => patchBeat(beatId, (b) => ({ ...b, selected: sel })), [patchBeat]);

  const move = useCallback(
    (from: number, to: number) => {
      if (!pid) return;
      updateProject(pid, (p) => {
        if (to < 0 || to >= p.beats.length || from === to) return p;
        const beats = [...p.beats];
        const [x] = beats.splice(from, 1);
        beats.splice(to, 0, x);
        return { ...p, beats };
      });
    },
    [pid, updateProject],
  );

  const regenerate = useCallback(
    async (beat: Beat, kind: ShotKind, direction?: string): Promise<"claude" | "offline"> => {
      if (!project) throw new Error("No project");
      const current = beat.alternatives[kind];
      const idx = project.beats.findIndex((b) => b.id === beat.id);
      const neighbours = [project.beats[idx - 1], project.beats[idx + 1]]
        .filter(Boolean)
        .map((b) => {
          const s = selectedShot(b!);
          return `${s.title} (${SHOT_SIZE_LABELS[s.shotSize]})`;
        });
      if (integrations?.ai.configured) {
        const { shot } = await regenerateWithAI({
          kind,
          direction: direction?.trim() || undefined,
          beat: {
            text: beat.text,
            emotion: beat.emotion,
            intention: beat.intention,
            narrativeRole: beat.narrativeRole,
            symbolism: beat.symbolism,
            narrationContrast: beat.narrationContrast,
          },
          current,
          neighbours,
          scriptContext: project.script.slice(0, 12000),
          profile,
        });
        patchBeat(beat.id, (b) => ({ ...b, alternatives: { ...b.alternatives, [kind]: toShotPlan(shot, kind, "claude") } }));
        return "claude";
      }
      const shot = regenerateOffline(kind, beat.emotion, current, beat.text, profile);
      patchBeat(beat.id, (b) => ({ ...b, alternatives: { ...b.alternatives, [kind]: toShotPlan(shot, kind, "offline") } }));
      return "offline";
    },
    [project, integrations, profile, patchBeat],
  );

  const attachFootage = useCallback(
    async (beat: Beat, kind: ShotKind, file: Blob, name: string) => {
      if (!pid) return;
      const shot = beat.alternatives[kind];
      const item = await addMedia(file, name, {
        source: "filmed",
        shotRef: { projectId: pid, beatId: beat.id, kind },
        tags: tagsFromShot(shot, beat.emotion),
        tagSource: "shot-plan",
      });
      patchBeat(beat.id, (b) => ({
        ...b,
        alternatives: {
          ...b.alternatives,
          [kind]: { ...b.alternatives[kind], footageIds: [...b.alternatives[kind].footageIds, item.id], status: "filmed" },
        },
      }));
      toast("Footage attached and added to your library");
      return item;
    },
    [pid, addMedia, patchBeat, toast],
  );

  const addReference = useCallback(
    (beatId: string, kind: ShotKind, ref: ReferenceImage) =>
      patchBeat(beatId, (b) => ({
        ...b,
        alternatives: { ...b.alternatives, [kind]: { ...b.alternatives[kind], references: [ref, ...b.alternatives[kind].references].slice(0, 6) } },
      })),
    [patchBeat],
  );

  const uploadReference = useCallback(
    async (beatId: string, kind: ShotKind, file: File) => {
      const key = uid("ref");
      await store.putBlob(key, file);
      addReference(beatId, kind, { id: uid("r"), source: "upload", blobKey: key, createdAt: nowIso() });
    },
    [addReference],
  );

  const addPexels = useCallback(
    (beatId: string, kind: ShotKind, p: PexelsPhoto) =>
      addReference(beatId, kind, {
        id: uid("r"),
        source: "pexels",
        url: p.url,
        attribution: `Photo by ${p.photographer} on Pexels`,
        attributionUrl: p.pageUrl,
        createdAt: nowIso(),
      }),
    [addReference],
  );

  const generateAiReference = useCallback(
    async (beat: Beat, kind: ShotKind) => {
      const s = beat.alternatives[kind];
      const prompt = [
        "Cinematic vertical 9:16 film still used as a storyboard reference for a short-form video.",
        `Scene: ${s.whatToFilm}`,
        `Framing: ${SHOT_SIZE_LABELS[s.shotSize]}, ${s.cameraAngle}. Subject on the ${s.subjectPosition.replace("-", " ")}. ${s.composition}.`,
        `Body language: ${s.expression}.`,
        `Lighting: ${s.lighting}.`,
        `Mood: ${beat.emotion}. ${profile.aesthetic}`,
        "Photographic, natural, shallow depth of field, muted colour, no text, no logos.",
      ].join(" ").slice(0, 1800);
      try {
        const { image, model } = await generateReference(prompt);
        const key = uid("ref");
        await store.putBlob(key, dataUrlToBlob(image));
        addReference(beat.id, kind, { id: uid("r"), source: "openai", blobKey: key, prompt, attribution: `Generated with ${model}`, createdAt: nowIso() });
      } catch (e) {
        toast(e instanceof ApiError ? e.message : "Couldn't generate a reference", "error");
      }
    },
    [addReference, profile.aesthetic, toast],
  );

  const removeReference = useCallback(
    (beatId: string, kind: ShotKind, refId: string) =>
      patchBeat(beatId, (b) => {
        const ref = b.alternatives[kind].references.find((r) => r.id === refId);
        if (ref?.blobKey) store.deleteBlob(ref.blobKey).catch(() => undefined);
        return {
          ...b,
          alternatives: { ...b.alternatives, [kind]: { ...b.alternatives[kind], references: b.alternatives[kind].references.filter((r) => r.id !== refId) } },
        };
      }),
    [patchBeat],
  );

  return { patchBeat, patchShot, select, move, regenerate, attachFootage, uploadReference, addPexels, generateAiReference, removeReference };
}
