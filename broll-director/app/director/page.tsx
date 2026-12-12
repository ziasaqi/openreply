"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, Clapperboard, Square } from "lucide-react";
import { useApp } from "@/lib/store";
import { Button, Chip, EmptyState, Input, Notice, PageHeader, Segmented, Textarea, cx } from "@/components/ui";
import { ArcChart } from "@/components/arc-chart";
import { BeatIntel } from "@/components/beat-intel";
import { directWithAI, ApiError, type DirectProgress } from "@/lib/api";
import { directOffline } from "@/lib/engine/direct";
import { narrationSeconds, segmentScript, wordCount } from "@/lib/engine/analyze";
import { applyDirection } from "@/lib/hydrate";
import { libraryDigest } from "@/lib/library-match";
import { formatSeconds } from "@/lib/timeline";

type Engine = "claude" | "offline";

export default function DirectorPage() {
  const { active, createProject, updateProject, profile, media, integrations, toast } = useApp();
  const router = useRouter();
  const [script, setScript] = useState(active?.script ?? "");
  const [title, setTitle] = useState(active?.title ?? "");
  const [engine, setEngine] = useState<Engine>("claude");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<DirectProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [lastActive, setLastActive] = useState(active?.id);

  // Reset the editor when the active project changes.
  if (active?.id !== lastActive) {
    setLastActive(active?.id);
    setScript(active?.script ?? "");
    setTitle(active?.title ?? "");
    setError(null);
  }

  useEffect(() => () => abortRef.current?.abort(), []);

  const aiReady = !!integrations?.ai.configured;
  const useClaude = aiReady && engine === "claude";
  const words = wordCount(script);
  const estBeats = script.trim() ? segmentScript(script).length : 0;
  const estSeconds = script.trim() ? segmentScript(script).reduce((s, b) => s + narrationSeconds(b), 0) : 0;

  async function direct() {
    setError(null);
    const text = script.trim();
    if (text.length < 20) {
      setError("Paste a script of at least a couple of sentences.");
      return;
    }
    let project = active;
    if (!project) project = await createProject(title.trim() || "Untitled", text);
    if (project.beats.length && !confirm("Re-directing replaces the current storyboard (filmed marks and references on these shots will be lost). Continue?")) return;

    const t = title.trim() || project.title;
    updateProject(project.id, (p) => ({ ...p, script: text, title: t }));
    setBusy(true);
    setProgress({ stage: "thinking", beats: 0, chars: 0 });
    try {
      if (useClaude) {
        const ctrl = new AbortController();
        abortRef.current = ctrl;
        const { data, model } = await directWithAI(
          { script: text, title: t, profile, library: libraryDigest(media) },
          setProgress,
          ctrl.signal,
        );
        updateProject(project.id, (p) => applyDirection({ ...p, title: t }, data, "claude", media, model));
        toast(`Directed ${data.beats.length} beats with Claude`);
      } else {
        const out = directOffline(text, profile);
        updateProject(project.id, (p) => applyDirection({ ...p, title: t }, out, "offline", media));
        toast(`Drafted ${out.beats.length} beats with the built-in director`);
      }
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "Something went wrong.";
      if (!(e instanceof ApiError && e.code === "aborted")) setError(msg);
    } finally {
      setBusy(false);
      setProgress(null);
      abortRef.current = null;
    }
  }

  const directed = active && active.beats.length > 0;

  return (
    <div className="animate-fade-up">
      <PageHeader eyebrow="Director" title={active?.title ?? "New story"} />

      <section className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="space-y-3">
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Working title" aria-label="Title" />
          <Textarea
            value={script}
            onChange={(e) => setScript(e.target.value)}
            placeholder={"Paste your script here.\n\nOne idea per line works best — the director splits it into storytelling beats by emotion, not by word count."}
            className="min-h-[300px] font-[450] md:min-h-[380px]"
            aria-label="Script"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1.5 font-mono text-[11.5px] text-mute">
              <span>{words} words</span>·<span>~{formatSeconds(estSeconds)}</span>·<span>~{estBeats} beats</span>
            </div>
            <div className="flex items-center gap-2">
              {busy && useClaude ? (
                <Button variant="ghost" size="sm" onClick={() => abortRef.current?.abort()}>
                  <Square className="h-3 w-3" /> Stop
                </Button>
              ) : null}
              <Button variant="primary" size="lg" onClick={direct} loading={busy} disabled={!script.trim()}>
                {!busy ? <Clapperboard className="h-4 w-4" /> : null}
                {busy ? "Directing…" : directed ? "Re-direct script" : "Direct this script"}
              </Button>
            </div>
          </div>
          {error ? (
            <Notice
              tone="warn"
              action={
                useClaude ? (
                  <Button size="sm" onClick={() => { setEngine("offline"); setError(null); }}>
                    Use built-in director
                  </Button>
                ) : undefined
              }
            >
              {error}
            </Notice>
          ) : null}
        </div>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-line bg-panel p-4">
            <div className="label mb-3">Engine</div>
            {aiReady ? (
              <>
                <Segmented
                  ariaLabel="Director engine"
                  value={engine}
                  onChange={setEngine}
                  options={[
                    { value: "claude", label: "Claude" },
                    { value: "offline", label: "Built-in" },
                  ]}
                />
                <p className="mt-3 text-[13px] leading-relaxed text-dim">
                  {engine === "claude"
                    ? `${integrations!.ai.model} · ${integrations!.ai.effort} effort. Reads meaning, plans the arc, writes every shot. Usually 1–3 minutes.`
                    : "Instant, rule-based draft from the scene vocabulary. Good for a first pass offline."}
                </p>
              </>
            ) : (
              <>
                <div className="text-[14px] font-medium">Built-in director (rule-based)</div>
                <p className="mt-1.5 text-[13px] leading-relaxed text-dim">
                  Claude isn&apos;t connected, so scripts are drafted with the built-in scene vocabulary — it detects emotion and structure with
                  rules, not true understanding.{" "}
                  <Link href="/settings" className="text-fg underline underline-offset-2">
                    Connect Claude
                  </Link>{" "}
                  for real script intelligence.
                </p>
              </>
            )}
          </div>
          {busy && progress ? <DirectingProgress progress={progress} claude={useClaude} /> : null}
          <div className="rounded-2xl border border-line p-4">
            <div className="label mb-2">Directing for</div>
            <div className="text-[14px] font-medium">{profile.niche}</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {profile.equipment.map((e) => (
                <Chip key={e} tone="outline">{e}</Chip>
              ))}
              {profile.filmsAlone ? <Chip tone="outline">Films alone</Chip> : null}
              {media.length ? <Chip tone="outline">{media.length} library clips</Chip> : null}
            </div>
            <Link href="/profile" className="mt-3 inline-block text-[12.5px] text-dim underline-offset-2 hover:text-fg hover:underline">
              Edit creator profile
            </Link>
          </div>
        </aside>
      </section>

      {directed ? (
        <section className="mt-12 space-y-8">
          {active.analysis ? (
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-2xl border border-line bg-panel p-5 md:col-span-2">
                <div className="mb-3 flex items-center justify-between">
                  <div className="label">Emotional arc</div>
                  <EngineBadge kind={active.engine?.kind} model={active.engine?.model} />
                </div>
                <ArcChart beats={active.beats} motif={active.analysis.visualMotif} />
              </div>
              <Insight label="Logline" body={active.analysis.logline} />
              <Insight label="Hook" body={active.analysis.hookStrategy} />
              <Insight label="Throughline" body={active.analysis.throughline} />
              <Insight
                label="Visual motif"
                body={`${active.analysis.visualMotif.object} — ${active.analysis.visualMotif.meaning}`}
                foot={`Planted in beat ${active.analysis.visualMotif.plantBeat} · pays off in beat ${active.analysis.visualMotif.payoffBeat}`}
              />
            </div>
          ) : null}

          <div>
            <div className="mb-4 flex items-end justify-between">
              <div>
                <div className="label mb-1">Script intelligence</div>
                <h2 className="text-[20px] font-semibold tracking-tight">{active.beats.length} storytelling beats</h2>
              </div>
              <Button variant="primary" onClick={() => router.push("/storyboard")}>
                Storyboard <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
            <ol className="space-y-3">
              {active.beats.map((b, i) => (
                <li key={b.id}>
                  <BeatIntel beat={b} index={i} />
                </li>
              ))}
            </ol>
          </div>
        </section>
      ) : !busy ? (
        <div className="mt-12">
          <EmptyState title="Nothing directed yet" body="Paste a script above and press Direct. Every beat gets its emotional intention, narrative purpose and three alternative shots." />
        </div>
      ) : null}
    </div>
  );
}

function Insight({ label, body, foot }: { label: string; body: string; foot?: string }) {
  return (
    <div className="rounded-2xl border border-line p-5">
      <div className="label mb-2">{label}</div>
      <p className="text-[14.5px] leading-relaxed">{body}</p>
      {foot ? <p className="mt-2 font-mono text-[11px] text-mute">{foot}</p> : null}
    </div>
  );
}

export function EngineBadge({ kind, model }: { kind?: string; model?: string }) {
  if (!kind) return null;
  return (
    <Chip tone="outline" title={model}>
      {kind === "claude" ? `Directed by Claude${model ? ` · ${model}` : ""}` : kind === "example" ? "Hand-directed example" : "Built-in director draft"}
    </Chip>
  );
}

const STAGES = ["Reading the script for meaning", "Mapping the emotional arc", "Planting a visual motif", "Writing shots"];

function DirectingProgress({ progress, claude }: { progress: DirectProgress; claude: boolean }) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);
  const stage = progress.stage === "writing" ? 3 : Math.min(2, Math.floor(tick / 12));
  return (
    <div className="rounded-2xl border border-line-strong bg-panel p-4" aria-live="polite">
      <div className="flex items-center gap-3">
        <span className="relative flex h-3 w-3">
          <span className="absolute inset-0 rounded-full bg-white" style={{ animation: "pulse-ring 1.4s ease-out infinite" }} />
          <span className="relative h-3 w-3 rounded-full bg-white" />
        </span>
        <span className="text-[14px] font-medium">{claude ? STAGES[stage] : "Drafting"}</span>
        <span className="ml-auto font-mono text-[11px] text-mute">{tick}s</span>
      </div>
      {claude ? (
        <ol className="mt-3 space-y-1.5">
          {STAGES.map((s, i) => (
            <li key={s} className={cx("flex items-center gap-2 text-[12.5px]", i < stage ? "text-dim" : i === stage ? "text-fg" : "text-mute")}>
              <span className={cx("h-1 w-1 rounded-full", i <= stage ? "bg-white" : "bg-neutral-700")} />
              {s}
              {i === 3 && progress.beats > 0 ? <span className="font-mono text-[11px]">· beat {progress.beats}</span> : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}
