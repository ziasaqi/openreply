"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Cloud, Film, Search, Sparkles, Trash2, Upload } from "lucide-react";
import { useApp } from "@/lib/store";
import { formatBytes } from "@/lib/media";
import { connectDrive, disconnectDrive, downloadDriveFile, listDriveVideos, type DriveFile } from "@/lib/drive";
import { EMOTIONS, SHOT_SIZES, SHOT_SIZE_LABELS, type FootageTags } from "@/lib/schema";
import type { MediaItem } from "@/lib/types";
import { MediaFill } from "@/components/shot-visual";
import { Button, EmptyState, Input, Label, Notice, PageHeader, Progress, Select, Sheet, Textarea, cx } from "@/components/ui";

const TAG_SOURCE: Record<MediaItem["tagSource"], string> = {
  ai: "AI-analysed",
  heuristic: "Basic tags",
  manual: "Edited",
  "shot-plan": "From shot plan",
  pending: "Not analysed",
};

export default function LibraryPage() {
  const { media, addMedia, analyzeMedia, integrations, toast } = useApp();
  const fileRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [emotion, setEmotion] = useState("all");
  const [size, setSize] = useState("all");
  const [source, setSource] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [driveOpen, setDriveOpen] = useState(false);
  const [busy, setBusy] = useState<{ done: number; total: number; label: string } | null>(null);
  const ai = !!integrations?.ai.configured;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return media.filter((m) => {
      if (emotion !== "all" && m.tags?.emotion !== emotion) return false;
      if (size !== "all" && m.tags?.shotSize !== size) return false;
      if (source !== "all" && m.source !== source) return false;
      if (!q) return true;
      const hay = [m.name, ...(m.tags ? Object.values(m.tags).flat() : [])].join(" ").toLowerCase();
      return q.split(/\s+/).every((w) => hay.includes(w));
    });
  }, [media, query, emotion, size, source]);

  const totalBytes = media.reduce((n, m) => n + m.size, 0);

  const ingest = async (files: Array<{ blob: Blob; name: string; driveFileId?: string }>) => {
    setBusy({ done: 0, total: files.length, label: ai ? "Importing & analysing" : "Importing" });
    let aiCount = 0;
    for (const [k, f] of files.entries()) {
      try {
        const item = await addMedia(f.blob, f.name, f.driveFileId ? { source: "drive", driveFileId: f.driveFileId } : {});
        if (ai) {
          const r = await analyzeMedia(item.id).catch(() => "heuristic" as const);
          if (r === "ai") aiCount++;
        }
      } catch (e) {
        toast(`Couldn't import ${f.name}: ${(e as Error).message}`, "error");
      }
      setBusy({ done: k + 1, total: files.length, label: ai ? "Importing & analysing" : "Importing" });
    }
    setBusy(null);
    toast(ai ? `Imported ${files.length} · ${aiCount} analysed by Claude` : `Imported ${files.length} with basic tags`);
  };

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Media library"
        title="Your B-roll"
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setDriveOpen(true)}>
              <Cloud className="h-4 w-4" /> Google Drive
            </Button>
            <Button variant="primary" size="sm" onClick={() => fileRef.current?.click()} disabled={!!busy}>
              <Upload className="h-4 w-4" /> Upload
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="video/*,image/*"
              multiple
              hidden
              onChange={(e) => {
                const files = [...(e.target.files ?? [])];
                e.target.value = "";
                if (files.length) ingest(files.map((f) => ({ blob: f, name: f.name })));
              }}
            />
          </>
        }
      >
        <p className="mt-2 max-w-xl text-[13.5px] leading-relaxed text-dim">
          The Director checks these clips first and only asks you to film what you don&apos;t already have. Stored privately on this device · {media.length} clips · {formatBytes(totalBytes)}
        </p>
      </PageHeader>

      {!ai ? (
        <div className="mb-5">
          <Notice action={<Link href="/settings"><Button size="sm" variant="outline">Configure</Button></Link>}>
            Claude isn&apos;t configured, so clips get <b className="font-medium text-fg">basic tags</b> from brightness, motion and file name — not real visual analysis.
          </Notice>
        </div>
      ) : null}

      {busy ? (
        <div className="mb-5 rounded-xl border border-line bg-panel p-3.5">
          <div className="mb-2 flex justify-between text-[13px]">
            <span>{busy.label}…</span>
            <span className="font-mono text-dim">{busy.done}/{busy.total}</span>
          </div>
          <Progress value={busy.done / busy.total} />
        </div>
      ) : null}

      {media.length ? (
        <>
          <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-mute" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search environment, action, mood…" className="pl-9" aria-label="Search clips" />
            </div>
            <div className="grid grid-cols-3 gap-2 sm:contents">
              <Select aria-label="Emotion" value={emotion} onChange={setEmotion} options={[{ value: "all", label: "Any emotion" }, ...EMOTIONS.map((e) => ({ value: e, label: e }))]} />
              <Select aria-label="Shot size" value={size} onChange={setSize} options={[{ value: "all", label: "Any size" }, ...SHOT_SIZES.map((s) => ({ value: s, label: SHOT_SIZE_LABELS[s] }))]} />
              <Select
                aria-label="Source"
                value={source}
                onChange={setSource}
                options={[
                  { value: "all", label: "All sources" },
                  { value: "upload", label: "Uploaded" },
                  { value: "filmed", label: "Filmed for shots" },
                  { value: "drive", label: "Google Drive" },
                ]}
              />
            </div>
          </div>

          {filtered.length ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {filtered.map((m) => (
                <li key={m.id}>
                  <button onClick={() => setOpenId(m.id)} className="group block w-full text-left">
                    <div className="relative aspect-[4/5] overflow-hidden rounded-xl border border-line bg-panel transition-colors group-hover:border-line-strong">
                      <MediaFill item={m} />
                      {m.durationSec ? <span className="absolute bottom-1.5 right-1.5 rounded bg-black/65 px-1.5 font-mono text-[10px]">{m.durationSec.toFixed(1)}s</span> : null}
                      <span className="absolute left-1.5 top-1.5 rounded bg-black/65 px-1.5 py-0.5 text-[10px] text-white/85 backdrop-blur">{TAG_SOURCE[m.tagSource]}</span>
                    </div>
                    <div className="mt-1.5 truncate text-[13px] font-medium">{m.tags?.description || m.name}</div>
                    <div className="truncate text-[11.5px] text-mute">
                      {m.tags ? `${m.tags.emotion} · ${SHOT_SIZE_LABELS[m.tags.shotSize]} · ${m.tags.environment}` : m.name}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-16 text-center text-[13.5px] text-mute">No clips match those filters.</p>
          )}
        </>
      ) : (
        <EmptyState
          icon={<Film className="h-8 w-8" />}
          title="No footage yet"
          body="Upload clips you've already shot. They're categorised by environment, action, movement, shot size, emotion, lighting and subject — and used before new shots are suggested."
          action={<Button variant="primary" onClick={() => fileRef.current?.click()}><Upload className="h-4 w-4" /> Upload footage</Button>}
        />
      )}

      <MediaSheet id={openId} onClose={() => setOpenId(null)} />
      <DriveSheet open={driveOpen} onOpenChange={setDriveOpen} onImport={ingest} />
    </div>
  );
}

function MediaSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { media, projects, updateMedia, deleteMedia, analyzeMedia, integrations, toast, setActive } = useApp();
  const item = media.find((m) => m.id === id);
  const [analyzing, setAnalyzing] = useState(false);
  const [draft, setDraft] = useState<FootageTags | null>(null);
  const [draftFor, setDraftFor] = useState<string | null>(null);

  if (item && draftFor !== `${item.id}:${item.tagSource}:${item.tags?.description}`) {
    setDraftFor(`${item.id}:${item.tagSource}:${item.tags?.description}`);
    setDraft(item.tags ?? null);
  }

  const usedIn = item
    ? projects.flatMap((p) =>
        p.beats
          .map((b, i) => ({ p, b, i }))
          .filter(({ b }) => b.library?.mediaId === item.id || Object.values(b.alternatives).some((s) => s.footageIds.includes(item.id))),
      )
    : [];

  const set = <K extends keyof FootageTags>(k: K, v: FootageTags[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));
  const dirty = !!item && JSON.stringify(draft) !== JSON.stringify(item.tags ?? null);

  return (
    <Sheet open={!!item} onOpenChange={(o) => !o && onClose()} title={item?.name ?? "Clip"} description={item ? `${TAG_SOURCE[item.tagSource]} · ${formatBytes(item.size)}${item.durationSec ? ` · ${item.durationSec.toFixed(1)}s` : ""}` : undefined}>
      {item ? (
        <div className="flex flex-col gap-5 p-4 pb-10">
          <div className="mx-auto w-full max-w-[300px] overflow-hidden rounded-xl border border-line bg-black">
            <div className="aspect-[9/16]">
              <MediaFill item={item} play controls />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant={integrations?.ai.configured ? "primary" : "secondary"}
              loading={analyzing}
              onClick={async () => {
                setAnalyzing(true);
                try {
                  const r = await analyzeMedia(item.id);
                  toast(r === "ai" ? "Analysed by Claude" : "Basic tags refreshed (Claude not configured)");
                } catch (e) {
                  toast((e as Error).message, "error");
                } finally {
                  setAnalyzing(false);
                }
              }}
            >
              {!analyzing ? <Sparkles className="h-4 w-4" /> : null}
              {integrations?.ai.configured ? "Analyse with Claude" : "Refresh basic tags"}
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={async () => {
                if (!confirm(usedIn.length ? `This clip is used in ${usedIn.length} beat(s). Delete it anyway?` : "Delete this clip from your library?")) return;
                await deleteMedia(item.id);
                onClose();
                toast("Clip deleted");
              }}
            >
              <Trash2 className="h-4 w-4" /> Delete
            </Button>
          </div>

          {draft ? (
            <form
              className="grid grid-cols-2 gap-3"
              onSubmit={async (e) => {
                e.preventDefault();
                await updateMedia({ ...item, tags: draft, tagSource: "manual" });
                toast("Tags saved");
              }}
            >
              <div className="col-span-2">
                <Label htmlFor="t-desc">Description</Label>
                <Textarea id="t-desc" rows={2} value={draft.description} onChange={(e) => set("description", e.target.value)} />
              </div>
              <TagField id="t-env" label="Environment" value={draft.environment} onChange={(v) => set("environment", v)} />
              <TagField id="t-act" label="Action" value={draft.action} onChange={(v) => set("action", v)} />
              <TagField id="t-move" label="Camera movement" value={draft.cameraMovement} onChange={(v) => set("cameraMovement", v)} />
              <div>
                <Label htmlFor="t-size">Shot size</Label>
                <Select id="t-size" value={draft.shotSize} onChange={(v) => set("shotSize", v as FootageTags["shotSize"])} options={SHOT_SIZES.map((s) => ({ value: s, label: SHOT_SIZE_LABELS[s] }))} />
              </div>
              <div>
                <Label htmlFor="t-emo">Emotion</Label>
                <Select id="t-emo" value={draft.emotion} onChange={(v) => set("emotion", v as FootageTags["emotion"])} options={EMOTIONS} />
              </div>
              <TagField id="t-light" label="Lighting" value={draft.lighting} onChange={(v) => set("lighting", v)} />
              <TagField id="t-sub" label="Subject" value={draft.subject} onChange={(v) => set("subject", v)} wide />
              <div className="col-span-2">
                <Label htmlFor="t-story">Storytelling potential (one per line)</Label>
                <Textarea
                  id="t-story"
                  rows={3}
                  value={draft.storytellingPotential.join("\n")}
                  onChange={(e) => set("storytellingPotential", e.target.value.split("\n"))}
                  onBlur={() => set("storytellingPotential", draft.storytellingPotential.map((s) => s.trim()).filter(Boolean))}
                />
              </div>
              <div className="col-span-2">
                <Button type="submit" variant="primary" disabled={!dirty}>Save tags</Button>
              </div>
            </form>
          ) : (
            <p className="text-[13px] text-mute">No tags yet — analyse the clip to categorise it.</p>
          )}

          <div>
            <div className="label mb-2">Used in</div>
            {usedIn.length ? (
              <ul className="flex flex-col gap-1.5">
                {usedIn.map(({ p, b, i }) => (
                  <li key={`${p.id}-${b.id}`}>
                    <Link href="/storyboard" onClick={() => setActive(p.id)} className="block rounded-lg border border-line p-2.5 text-[13px] hover:border-line-strong">
                      <span className="text-dim">{p.title} · beat {i + 1}</span>
                      <span className="mt-0.5 block truncate">“{b.text}”</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-mute">Not used in a storyboard yet.</p>
            )}
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}

function TagField({ id, label, value, onChange, wide }: { id: string; label: string; value: string; onChange: (v: string) => void; wide?: boolean }) {
  return (
    <div className={cx(wide && "col-span-2")}>
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function DriveSheet({
  open,
  onOpenChange,
  onImport,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onImport: (files: Array<{ blob: Blob; name: string; driveFileId?: string }>) => Promise<void>;
}) {
  const { integrations, media } = useApp();
  const clientId = integrations?.googleDrive.clientId;
  const [token, setToken] = useState<string | null>(null);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [next, setNext] = useState<string | undefined>();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dl, setDl] = useState<{ name: string; loaded: number; size: number } | null>(null);
  const imported = new Set(media.map((m) => m.driveFileId).filter(Boolean));

  const load = async (tok: string, more = false) => {
    setLoading(true);
    setError(null);
    try {
      const r = await listDriveVideos(tok, q, more ? next : undefined);
      setFiles((f) => (more ? [...f, ...r.files] : r.files));
      setNext(r.nextPageToken);
    } catch (e) {
      setError((e as Error).message);
      if (/expired/.test((e as Error).message)) setToken(null);
    } finally {
      setLoading(false);
    }
  };

  const connect = async () => {
    if (!clientId) return;
    setError(null);
    try {
      const tok = await connectDrive(clientId);
      setToken(tok);
      await load(tok);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const importPicked = async () => {
    if (!token) return;
    const chosen = files.filter((f) => picked.has(f.id));
    const out: Array<{ blob: Blob; name: string; driveFileId: string }> = [];
    try {
      for (const f of chosen) {
        setDl({ name: f.name, loaded: 0, size: Number(f.size ?? 0) });
        const blob = await downloadDriveFile(token, f, (loaded) => setDl({ name: f.name, loaded, size: Number(f.size ?? 0) }));
        out.push({ blob, name: f.name, driveFileId: f.id });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDl(null);
    }
    if (out.length) {
      setPicked(new Set());
      onOpenChange(false);
      await onImport(out);
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Google Drive" description="Import existing footage from your Drive">
      <div className="flex flex-col gap-4 p-4 pb-10">
        {!clientId ? (
          <Notice>
            Google Drive isn&apos;t configured on this deployment. Add a Google OAuth client ID as <code className="font-mono text-fg">NEXT_PUBLIC_GOOGLE_CLIENT_ID</code> — see{" "}
            <Link href="/settings" className="text-fg underline underline-offset-2">Settings</Link> for the steps. Until then, download clips from Drive and use Upload.
          </Notice>
        ) : !token ? (
          <>
            <p className="text-[13.5px] leading-relaxed text-dim">
              Connect with read-only access. Clips you pick are downloaded to this device and analysed like uploads; nothing is written to your Drive.
            </p>
            <Button variant="primary" onClick={connect}>
              <Cloud className="h-4 w-4" /> Connect Google Drive
            </Button>
          </>
        ) : (
          <>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                load(token);
              }}
            >
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Drive by file name" aria-label="Search Drive" />
              <Button type="submit" loading={loading}>Search</Button>
            </form>
            <ul className="grid grid-cols-3 gap-2">
              {files.map((f) => {
                const on = picked.has(f.id);
                const done = imported.has(f.id);
                return (
                  <li key={f.id}>
                    <button
                      disabled={done}
                      onClick={() => setPicked((s) => { const n = new Set(s); if (n.has(f.id)) n.delete(f.id); else n.add(f.id); return n; })}
                      className={cx("block w-full rounded-lg border p-1 text-left transition-colors disabled:opacity-40", on ? "border-white" : "border-line")}
                      aria-pressed={on}
                    >
                      <div className="aspect-square overflow-hidden rounded-md bg-raised">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        {f.thumbnailLink ? <img src={f.thumbnailLink} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" /> : null}
                      </div>
                      <div className="mt-1 truncate text-[11px]">{f.name}</div>
                      <div className="text-[10px] text-mute">{done ? "Imported" : f.size ? formatBytes(Number(f.size)) : f.mimeType}</div>
                    </button>
                  </li>
                );
              })}
            </ul>
            {!files.length && !loading ? <p className="text-center text-[13px] text-mute">No videos or images found.</p> : null}
            {next ? <Button variant="ghost" onClick={() => load(token, true)} loading={loading}>Load more</Button> : null}
            {dl ? (
              <div className="text-[12.5px] text-dim">
                Downloading {dl.name}… {formatBytes(dl.loaded)}{dl.size ? ` / ${formatBytes(dl.size)}` : ""}
                {dl.size ? <Progress value={dl.loaded / dl.size} className="mt-1.5" /> : null}
              </div>
            ) : null}
            <div className="flex gap-2">
              <Button variant="primary" className="flex-1 justify-center" disabled={!picked.size || !!dl} onClick={importPicked}>
                Import {picked.size || ""} {picked.size === 1 ? "clip" : "clips"}
              </Button>
              <Button variant="ghost" onClick={() => { disconnectDrive(); setToken(null); setFiles([]); }}>Disconnect</Button>
            </div>
          </>
        )}
        {error ? <p className="text-[13px] text-red-300">{error}</p> : null}
      </div>
    </Sheet>
  );
}
