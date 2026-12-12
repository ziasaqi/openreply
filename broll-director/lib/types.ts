import type {
  BeatSpec,
  CreatorProfile,
  DirectorOutput,
  FootageTags,
  ShotKind,
  ShotSpec,
} from "./schema";

export type EngineKind = "claude" | "offline" | "example";

export interface ReferenceImage {
  id: string;
  source: "upload" | "pexels" | "openai";
  /** Remote URL (Pexels) — never used for uploaded/generated images. */
  url?: string;
  /** IndexedDB blob key for uploaded or generated images. */
  blobKey?: string;
  attribution?: string;
  attributionUrl?: string;
  prompt?: string;
  createdAt: string;
}

export interface ShotPlan extends ShotSpec {
  id: string;
  kind: ShotKind;
  status: "todo" | "filmed";
  footageIds: string[];
  references: ReferenceImage[];
  /** Which engine wrote the current version of this shot. */
  origin: EngineKind | "edited";
  feedback?: "approved" | "rejected";
}

export type Selection = ShotKind | "library";

export interface Beat
  extends Omit<BeatSpec, "shots" | "libraryMediaId" | "libraryReason"> {
  id: string;
  alternatives: Record<ShotKind, ShotPlan>;
  selected: Selection;
  library?: { mediaId: string; reason: string; score?: number };
  notes: string;
}

export interface Project {
  id: string;
  title: string;
  script: string;
  createdAt: string;
  updatedAt: string;
  engine?: { kind: EngineKind; model?: string; generatedAt: string };
  analysis?: Pick<DirectorOutput, "logline" | "throughline" | "hookStrategy" | "visualMotif">;
  beats: Beat[];
  fps: number;
  isExample?: boolean;
}

export interface MediaItem {
  id: string;
  name: string;
  kind: "video" | "image";
  mime: string;
  size: number;
  durationSec?: number;
  width?: number;
  height?: number;
  blobKey: string;
  thumbnail?: string;
  source: "upload" | "drive" | "filmed";
  driveFileId?: string;
  tags?: FootageTags;
  tagSource: "ai" | "heuristic" | "manual" | "shot-plan" | "pending";
  createdAt: string;
  /** Shot this clip was filmed for, if any. */
  shotRef?: { projectId: string; beatId: string; kind: ShotKind };
}

export type { CreatorProfile };

export interface IntegrationStatus {
  ai: { configured: boolean; model: string; effort: string };
  pexels: { configured: boolean };
  openaiImages: { configured: boolean; model: string };
  googleDrive: { configured: boolean; clientId?: string };
  accessToken: { required: boolean; valid?: boolean };
}
