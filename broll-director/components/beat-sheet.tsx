"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, Check, ImagePlus, Pencil, RefreshCw, Search, ThumbsDown, ThumbsUp, Trash2, Upload, Wand2, Film as FilmIcon } from "lucide-react";
import { useApp } from "@/lib/store";
import { useBeatActions } from "@/lib/use-beat-actions";
import { ApiError, searchReferences, type PexelsPhoto } from "@/lib/api";
import { CAMERA_HEIGHTS, LIGHT_DIRECTIONS, SHOT_KIND_HINTS, SHOT_KIND_LABELS, SHOT_KINDS, SHOT_SIZE_LABELS, SHOT_SIZES, SUBJECT_POSITIONS, type ShotKind } from "@/lib/schema";
import { rankLibrary } from "@/lib/library-match";
import type { Beat, Project, ShotPlan } from "@/lib/types";
import { Button, Chip, Input, Label, Segmented, Select, Sheet, Textarea, cx } from "./ui";
import { MediaFill, RefImage, ShotVisual, referenceLabel } from "./shot-visual";
import { BeatIntel } from "./beat-intel";

export function BeatSheet({ project, beatId, onClose }: { project: Project; beatId: string | null; onClose: () => void }) {
  const index = project.beats.findIndex((b) => b.id === beatId);
  const beat = index >= 0 ? project.beats[index] : null;
  return (
    <Sheet
      open={!!beat}
      onOpenChange={(o) => !o && onClose()}
      wide
      title={beat ? `Beat ${index + 1} · ${beat.emotion}` : ""}
      description={beat ? `${beat.narrativeRole} · intensity ${beat.intensity}/10` : undefined}
    >
      {beat ? <BeatSheetBody key={beat.id} project={project} beat={beat} index={index} /> : null}
    </Sheet>
  );
}

function BeatSheetBody({ project, beat, index }: { project: Project; beat: Beat; index: number }) {
  const { media, integrations, recordFeedback, toast } = useApp();
  const actions = useBeatActions(project);
  const [view, setView] = useState<ShotKind | "library">(beat.selected);
  const kind: ShotKind = view === "library" ? "cinematic" : view;
  const shot = beat.alternatives[kind];
  const libraryMatches = rankLibrary(beat, media).slice(0, 6);
  const hasLibrary = media.some((m) => m.kind === "video");

  const choose = (v: ShotKind | "library") => {
    setView(v);
    if (v !== "library" || beat.library) actions.select(beat.id, v);
  };

  return (
    <div className="space-y-6 p-5">
      <blockquote className="border-l-2 border-white pl-4 text-[16px] leading-relaxed">{beat.text}</blockquote>

      <div className="space-y-2">
        <Segmented
          ariaLabel="Shot alternative"
          value={view}
          onChange={choose}
          options={[
            ...SHOT_KINDS.map((k) => ({ value: k, label: SHOT_KIND_LABELS[k] })),
            { value: "library" as const, label: "Your footage", disabled: !hasLibrary },
          ]}
        />
        <p className="text-[12.5px] text-mute">
          {view === "library" ? "Reuse a clip you already own before filming something new." : SHOT_KIND_HINTS[kind]}
          {view !== "library" && beat.selected === view ? " · in the storyboard" : ""}
        </p>
      </div>

      {view === "library" ? (
        <LibraryPicker beat={beat} matches={libraryMatches} onPick={(id, reason) => actions.patchBeat(beat.id, (b) => ({ ...b, library: { mediaId: id, reason }, selected: "library" }))} onClear={() => actions.patchBeat(beat.id, (b) => ({ ...b, library: undefined, selected: "cinematic" }))} />
      ) : (
        <>
          <div className="grid gap-6 md:grid-cols-[240px_1fr]">
            <div className="space-y-3">
              <ShotVisual beat={{ ...beat, selected: kind }} shot={shot} className="mx-auto w-[220px] md:w-full" play />
              <References project={project} beat={beat} kind={kind} shot={shot} />
            </div>
            <ShotSpecView key={shot.id} beat={beat} shot={shot} onSave={(patch) => { actions.patchShot(beat.id, kind, patch, true); toast("Shot updated"); }} />
          </div>

          <div className="flex flex-wrap items-center gap-2 border-y border-line py-4">
            <Button
              variant={shot.status === "filmed" ? "primary" : "secondary"}
              onClick={() => actions.patchShot(beat.id, kind, { status: shot.status === "filmed" ? "todo" : "filmed" })}
              aria-pressed={shot.status === "filmed"}
            >
              <Check className="h-4 w-4" /> {shot.status === "filmed" ? "Filmed" : "Mark filmed"}
            </Button>
            <AttachButton onFile={(f) => actions.attachFootage(beat, kind, f, f.name)} />
            <div className="ml-auto flex gap-1">
              <Button
                variant={shot.feedback === "approved" ? "primary" : "ghost"}
                size="icon"
                aria-label="Approve — more like this"
                aria-pressed={shot.feedback === "approved"}
                onClick={() => {
                  const v = shot.feedback === "approved" ? null : "approved";
                  actions.patchShot(beat.id, kind, { feedback: v ?? undefined });
                  recordFeedback(beat, shot, v);
                  if (v) toast("Saved to your taste profile");
                }}
              >
                <ThumbsUp className="h-4 w-4" />
              </Button>
              <Button
                variant={shot.feedback === "rejected" ? "primary" : "ghost"}
                size="icon"
                aria-label="Reject — never suggest this"
                aria-pressed={shot.feedback === "rejected"}
                onClick={() => {
                  const v = shot.feedback === "rejected" ? null : "rejected";
                  actions.patchShot(beat.id, kind, { feedback: v ?? undefined });
                  recordFeedback(beat, shot, v);
                  if (v) toast("Won't suggest this again");
                }}
              >
                <ThumbsDown className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <Regenerate
            aiReady={!!integrations?.ai.configured}
            onRun={async (direction) => {
              try {
                const by = await actions.regenerate(beat, kind, direction);
                toast(by === "claude" ? "New shot from Claude" : "New shot from the built-in director");
              } catch (e) {
                toast(e instanceof ApiError ? e.message : "Couldn't regenerate", "error");
              }
            }}
          />

          <Footage shot={shot} />
        </>
      )}

      <div>
        <div className="label mb-2">Script intelligence</div>
        <BeatIntel beat={beat} index={index} defaultOpen />
      </div>

      <div>
        <Label htmlFor="beat-notes">Notes</Label>
        <Textarea
          id="beat-notes"
          rows={2}
          defaultValue={beat.notes}
          placeholder="Anything to remember on set"
          onBlur={(e) => e.target.value !== beat.notes && actions.patchBeat(beat.id, (b) => ({ ...b, notes: e.target.value }))}
        />
      </div>

      <div className="flex items-center justify-between">
        <span className="label">Order</span>
        <div className="flex gap-2">
          <Button size="sm" disabled={index === 0} onClick={() => actions.move(index, index - 1)}>
            <ArrowUp className="h-3.5 w-3.5" /> Earlier
          </Button>
          <Button size="sm" disabled={index === project.beats.length - 1} onClick={() => actions.move(index, index + 1)}>
            <ArrowDown className="h-3.5 w-3.5" /> Later
          </Button>
        </div>
      </div>
    </div>
  );
}

const SPEC_ROWS: Array<[keyof ShotPlan, string]> = [
  ["cameraAngle", "Camera angle"],
  ["cameraMovement", "Camera movement"],
  ["subjectMovement", "Subject movement"],
  ["expression", "Expression / body language"],
  ["composition", "Framing & composition"],
  ["lighting", "Lighting"],
  ["transition", "Transition out"],
  ["location", "Location"],
  ["setup", "Camera setup"],
];

function ShotSpecView({ beat, shot, onSave }: { beat: Beat; shot: ShotPlan; onSave: (p: Partial<ShotPlan>) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<ShotPlan>(shot);
  const set = <K extends keyof ShotPlan>(k: K, v: ShotPlan[K]) => setDraft((d) => ({ ...d, [k]: v }));

  if (!editing) {
    return (
      <div className="min-w-0 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-[19px] font-semibold tracking-tight">{shot.title}</h3>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              <Chip>{SHOT_SIZE_LABELS[shot.shotSize]}</Chip>
              <Chip tone="outline">{shot.cameraHeight} angle</Chip>
              <Chip tone="outline">{shot.durationSec}s</Chip>
              {shot.origin === "edited" ? <Chip tone="outline">Edited</Chip> : null}
              <Chip tone="muted">for “{beat.emotion}”</Chip>
            </div>
          </div>
          <Button size="sm" variant="ghost" onClick={() => { setDraft(shot); setEditing(true); }}>
            <Pencil className="h-3.5 w-3.5" /> Edit
          </Button>
        </div>
        <div>
          <div className="label mb-1">What to film</div>
          <p className="text-[15px] leading-relaxed">{shot.whatToFilm}</p>
        </div>
        <dl className="grid gap-x-5 gap-y-3 text-[13.5px] leading-relaxed sm:grid-cols-2">
          {SPEC_ROWS.map(([k, label]) => (
            <div key={k}>
              <dt className="label mb-0.5">{label}</dt>
              <dd className="text-neutral-200">{String(shot[k])}</dd>
            </div>
          ))}
        </dl>
        <div className="rounded-xl bg-white/[0.04] p-3.5">
          <div className="label mb-1">Why it works</div>
          <p className="text-[13.5px] leading-relaxed text-neutral-200">{shot.psychology}</p>
        </div>
        {shot.props.length || shot.equipment.length ? (
          <div className="flex flex-wrap gap-1.5">
            {shot.equipment.map((e) => <Chip key={`e${e}`} tone="outline">{e}</Chip>)}
            {shot.props.map((p) => <Chip key={`p${p}`} tone="muted">+ {p}</Chip>)}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <form
      className="min-w-0 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ ...draft, durationSec: Math.min(8, Math.max(0.5, Number(draft.durationSec) || 2)) });
        setEditing(false);
      }}
    >
      <div>
        <Label htmlFor="f-title">Title</Label>
        <Input id="f-title" value={draft.title} onChange={(e) => set("title", e.target.value)} />
      </div>
      <div>
        <Label htmlFor="f-what">What to film</Label>
        <Textarea id="f-what" rows={4} value={draft.whatToFilm} onChange={(e) => set("whatToFilm", e.target.value)} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="f-size">Shot size</Label>
          <Select id="f-size" value={draft.shotSize} onChange={(v) => set("shotSize", v as ShotPlan["shotSize"])} options={SHOT_SIZES.map((s) => ({ value: s, label: `${s} · ${SHOT_SIZE_LABELS[s]}` }))} />
        </div>
        <div>
          <Label htmlFor="f-pos">Subject position</Label>
          <Select id="f-pos" value={draft.subjectPosition} onChange={(v) => set("subjectPosition", v as ShotPlan["subjectPosition"])} options={SUBJECT_POSITIONS} />
        </div>
        <div>
          <Label htmlFor="f-height">Camera height</Label>
          <Select id="f-height" value={draft.cameraHeight} onChange={(v) => set("cameraHeight", v as ShotPlan["cameraHeight"])} options={CAMERA_HEIGHTS} />
        </div>
        <div>
          <Label htmlFor="f-light">Light direction</Label>
          <Select id="f-light" value={draft.lightDirection} onChange={(v) => set("lightDirection", v as ShotPlan["lightDirection"])} options={LIGHT_DIRECTIONS} />
        </div>
        <div>
          <Label htmlFor="f-dur">Duration (s)</Label>
          <Input id="f-dur" type="number" step="0.1" min="0.5" max="8" value={draft.durationSec} onChange={(e) => set("durationSec", Number(e.target.value))} />
        </div>
      </div>
      {SPEC_ROWS.map(([k, label]) => (
        <div key={k}>
          <Label htmlFor={`f-${k}`}>{label}</Label>
          <Input id={`f-${k}`} value={String(draft[k])} onChange={(e) => set(k, e.target.value as never)} />
        </div>
      ))}
      <div>
        <Label htmlFor="f-psych">Why it works</Label>
        <Textarea id="f-psych" rows={2} value={draft.psychology} onChange={(e) => set("psychology", e.target.value)} />
      </div>
      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
        <Button type="submit" variant="primary">Save shot</Button>
      </div>
    </form>
  );
}

function References({ project, beat, kind, shot }: { project: Project; beat: Beat; kind: ShotKind; shot: ShotPlan }) {
  const { integrations, toast } = useApp();
  const actions = useBeatActions(project);
  const fileRef = useRef<HTMLInputElement>(null);
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<PexelsPhoto[] | null>(null);
  const [query, setQuery] = useState(shot.imageQuery);
  const [generating, setGenerating] = useState(false);
  const pexels = !!integrations?.pexels.configured;
  const openai = !!integrations?.openaiImages.configured;

  async function search() {
    setSearching(true);
    try {
      const { results } = await searchReferences(query);
      setResults(results);
      if (!results.length) toast("No photos found — try a simpler query");
    } catch (e) {
      toast(e instanceof ApiError ? e.message : "Search failed", "error");
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="space-y-2">
      <div className="label">References</div>
      <div className="grid grid-cols-3 gap-1.5">
        <Button size="sm" className="justify-center px-1" onClick={() => fileRef.current?.click()} title="Upload a reference image">
          <ImagePlus className="h-3.5 w-3.5" /> Upload
        </Button>
        <Button size="sm" className="justify-center px-1" disabled={!pexels} onClick={() => (results ? setResults(null) : search())} title={pexels ? "Find real reference photos on Pexels" : "Set PEXELS_API_KEY to enable"}>
          <Search className="h-3.5 w-3.5" /> Photos
        </Button>
        <Button
          size="sm"
          className="justify-center px-1"
          disabled={!openai}
          loading={generating}
          title={openai ? "Generate an AI framing reference" : "Set OPENAI_API_KEY to enable"}
          onClick={async () => {
            setGenerating(true);
            await actions.generateAiReference(beat, kind);
            setGenerating(false);
          }}
        >
          {!generating ? <Wand2 className="h-3.5 w-3.5" /> : null} AI
        </Button>
      </div>
      {!pexels || !openai ? (
        <p className="text-[11.5px] leading-snug text-mute">
          {!pexels && !openai ? "Photo search and AI references need keys — see Settings. " : !pexels ? "Photo search needs PEXELS_API_KEY. " : "AI references need OPENAI_API_KEY. "}
          The framing diagram is drawn from the shot plan.
        </p>
      ) : null}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            await actions.uploadReference(beat.id, kind, f);
            toast("Reference added");
          }
          e.target.value = "";
        }}
      />
      {results ? (
        <div className="space-y-2 rounded-xl border border-line p-2">
          <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); search(); }}>
            <Input value={query} onChange={(e) => setQuery(e.target.value)} className="h-8 text-[13px]" aria-label="Search query" />
            <Button size="sm" type="submit" loading={searching}>Go</Button>
          </form>
          <div className="grid grid-cols-3 gap-1.5">
            {results.map((p) => (
              <button
                key={p.id}
                className="overflow-hidden rounded-lg border border-transparent hover:border-white"
                onClick={() => { actions.addPexels(beat.id, kind, p); setResults(null); toast("Reference photo added"); }}
                title={`${p.alt} — ${p.photographer}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.thumb} alt={p.alt} className="aspect-[3/4] w-full object-cover" />
              </button>
            ))}
          </div>
          <p className="text-[10.5px] text-mute">Photos provided by Pexels</p>
        </div>
      ) : null}
      {shot.references.length ? (
        <ul className="space-y-1.5">
          {shot.references.map((r) => (
            <li key={r.id} className="flex items-center gap-2 rounded-lg border border-line p-1.5">
              <div className="h-12 w-9 shrink-0 overflow-hidden rounded">
                <RefImage r={r} alt="" />
              </div>
              <div className="min-w-0 flex-1 text-[11.5px] leading-tight">
                <div className="text-neutral-200">{referenceLabel(r)}</div>
                {r.attribution ? (
                  r.attributionUrl ? (
                    <a href={r.attributionUrl} target="_blank" rel="noreferrer" className="truncate text-mute underline-offset-2 hover:underline">{r.attribution}</a>
                  ) : (
                    <div className="truncate text-mute">{r.attribution}</div>
                  )
                ) : null}
              </div>
              <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Remove reference" onClick={() => actions.removeReference(beat.id, kind, r.id)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Regenerate({ aiReady, onRun }: { aiReady: boolean; onRun: (direction?: string) => Promise<void> }) {
  const [direction, setDirection] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="space-y-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await onRun(direction);
        setBusy(false);
        setDirection("");
      }}
    >
      <Label htmlFor="regen">Regenerate this alternative</Label>
      <div className="flex gap-2">
        <Input
          id="regen"
          value={direction}
          onChange={(e) => setDirection(e.target.value)}
          placeholder={aiReady ? "Optional direction — e.g. 'outdoors', 'no face', 'more tension'" : "Built-in director re-stages from the vocabulary"}
          disabled={!aiReady}
        />
        <Button type="submit" loading={busy}>
          {!busy ? <RefreshCw className="h-4 w-4" /> : null} New shot
        </Button>
      </div>
    </form>
  );
}

export function AttachButton({ onFile, capture, label = "Attach footage", variant = "secondary" }: { onFile: (f: File) => Promise<unknown> | void; capture?: boolean; label?: string; variant?: "secondary" | "primary" | "outline" }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => ref.current?.click()} loading={busy}>
        {!busy ? <Upload className="h-4 w-4" /> : null} {label}
      </Button>
      <input
        ref={ref}
        type="file"
        accept="video/*,image/*"
        {...(capture ? { capture: "environment" as const } : {})}
        hidden
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          try {
            await onFile(f);
          } finally {
            setBusy(false);
          }
        }}
      />
    </>
  );
}

function Footage({ shot }: { shot: ShotPlan }) {
  const { media } = useApp();
  const [playing, setPlaying] = useState<string | null>(null);
  const clips = shot.footageIds.map((id) => media.find((m) => m.id === id)).filter((m): m is NonNullable<typeof m> => !!m);
  if (!clips.length) return null;
  const current = clips.find((c) => c.id === playing);
  return (
    <div>
      <div className="label mb-2">Footage for this shot</div>
      <div className="flex gap-2 overflow-x-auto no-scrollbar">
        {clips.map((c) => (
          <button key={c.id} onClick={() => setPlaying(c.id === playing ? null : c.id)} className={cx("relative h-28 w-16 shrink-0 overflow-hidden rounded-lg border", c.id === playing ? "border-white" : "border-line")}>
            <MediaFill item={c} />
            <FilmIcon className="absolute bottom-1 right-1 h-3 w-3 text-white/80" />
          </button>
        ))}
      </div>
      {current ? (
        <div className="mt-3 aspect-[9/16] w-[220px] overflow-hidden rounded-xl bg-black">
          <MediaFill item={current} play controls />
        </div>
      ) : null}
    </div>
  );
}

function LibraryPicker({
  beat,
  matches,
  onPick,
  onClear,
}: {
  beat: Beat;
  matches: ReturnType<typeof rankLibrary>;
  onPick: (id: string, reason: string) => void;
  onClear: () => void;
}) {
  const { media } = useApp();
  const chosen = beat.library ? media.find((m) => m.id === beat.library!.mediaId) : undefined;
  const others = media.filter((m) => m.kind === "video" && !matches.some((x) => x.item.id === m.id));
  return (
    <div className="space-y-5">
      {chosen ? (
        <div className="flex gap-4 rounded-2xl border border-white/80 p-3">
          <div className="aspect-[9/16] w-28 shrink-0 overflow-hidden rounded-lg bg-black">
            <MediaFill item={chosen} play />
          </div>
          <div className="min-w-0 space-y-2">
            <Chip tone="solid">In the storyboard</Chip>
            <div className="truncate text-[14px] font-medium">{chosen.name}</div>
            <p className="text-[13px] leading-relaxed text-dim">{beat.library?.reason}</p>
            <Button size="sm" variant="ghost" onClick={onClear}>Film a new shot instead</Button>
          </div>
        </div>
      ) : null}
      <div>
        <div className="label mb-2">Best matches from your library</div>
        {matches.length ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
            {matches.map((m) => (
              <ClipTile key={m.item.id} item={m.item} sub={m.reason} score={m.score} active={beat.library?.mediaId === m.item.id} onClick={() => onPick(m.item.id, m.reason)} />
            ))}
          </div>
        ) : (
          <p className="text-[13px] text-dim">No strong matches. Tag clips in the library (AI analysis works best) so the director can reuse them.</p>
        )}
      </div>
      {others.length ? (
        <div>
          <div className="label mb-2">All clips</div>
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-5">
            {others.slice(0, 20).map((m) => (
              <ClipTile key={m.id} item={m} active={beat.library?.mediaId === m.id} onClick={() => onPick(m.id, "Chosen manually")} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ClipTile({ item, sub, score, active, onClick }: { item: import("@/lib/types").MediaItem; sub?: string; score?: number; active?: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className={cx("group text-left", active && "opacity-100")}>
      <div className={cx("relative aspect-[9/16] overflow-hidden rounded-lg border bg-black", active ? "border-white" : "border-line group-hover:border-line-strong")}>
        <MediaFill item={item} />
        {score ? <span className="absolute right-1 top-1 rounded bg-black/70 px-1 font-mono text-[9px]">{score.toFixed(1)}</span> : null}
      </div>
      <div className="mt-1 truncate text-[11.5px]">{item.name}</div>
      {sub ? <div className="line-clamp-2 text-[10.5px] leading-tight text-mute">{sub}</div> : null}
    </button>
  );
}
