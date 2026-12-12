"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, Check, ChevronLeft, ChevronRight, Circle, Grid3x3, ListChecks, MapPin, RectangleVertical, Square, Video, X } from "lucide-react";
import { useApp } from "@/lib/store";
import { useBeatActions } from "@/lib/use-beat-actions";
import { buildFilmingPlan, type FilmingItem } from "@/lib/filming";
import { SHOT_KIND_LABELS, SHOT_SIZE_LABELS, type ShotKind } from "@/lib/schema";
import { FramingDiagram } from "@/components/framing";
import { ThirdsGrid, ReelsSafeZone } from "@/components/overlays";
import { ShotVisual } from "@/components/shot-visual";
import { AttachButton } from "@/components/beat-sheet";
import { Button, Chip, EmptyState, Progress, Sheet, cx } from "@/components/ui";

export default function FilmPage() {
  const { active } = useApp();
  const actions = useBeatActions(active);
  const plan = useMemo(() => (active ? buildFilmingPlan(active) : null), [active]);

  const [currentId, setCurrentId] = useState<string | null>(null);
  const [grid, setGrid] = useState(true);
  const [safe, setSafe] = useState(true);
  const [camera, setCamera] = useState(false);
  const [listOpen, setListOpen] = useState(false);

  const order = useMemo(() => plan?.order ?? [], [plan]);
  // Until the user picks a shot, start on the first unfilmed one.
  const startId = useMemo(() => (order.find((o) => o.shot.status !== "filmed") ?? order[0])?.beatId ?? null, [order]);
  const [startedOn, setStartedOn] = useState<string | null>(null);
  if (!currentId && startId && !startedOn) setStartedOn(startId);
  const effectiveId = currentId ?? startedOn ?? startId;
  const idx = Math.max(0, order.findIndex((o) => o.beatId === effectiveId));
  const item: FilmingItem | undefined = order[idx];

  if (!active) {
    return <EmptyState title="No active project" body="Choose a project to film." action={<Link href="/projects"><Button variant="primary">Projects</Button></Link>} />;
  }
  if (!plan || !order.length) {
    return (
      <EmptyState
        icon={<Video className="h-8 w-8" />}
        title={active.beats.length ? "Nothing to film" : "Not directed yet"}
        body={active.beats.length ? "Every beat uses A-roll or footage from your library." : "Direct a script first — the shot list appears here, grouped by location."}
        action={<Link href={active.beats.length ? "/storyboard" : "/director"}><Button variant="primary">{active.beats.length ? "Storyboard" : "Open Director"}</Button></Link>}
      />
    );
  }

  const go = (n: number) => setCurrentId(order[Math.max(0, Math.min(order.length - 1, n))].beatId);
  const nextUnfilmed = () => {
    const after = [...order.slice(idx + 1), ...order.slice(0, idx)].find((o) => o.shot.status !== "filmed");
    if (after) setCurrentId(after.beatId);
  };
  const group = plan.groups.find((g) => g.items.some((x) => x.beatId === item?.beatId));
  const kind = item ? (item.beat.selected as ShotKind) : "cinematic";
  // Live data from the project (the plan item holds a snapshot).
  const beat = active.beats.find((b) => b.id === item?.beatId);
  const shot = beat?.alternatives[kind];

  if (!beat || !shot || !item) return null;
  const filmed = shot.status === "filmed";

  return (
    <div>
      {/* header */}
      <div className="pt-safe sticky top-0 z-30 border-b border-line bg-ink/90 backdrop-blur-xl md:static md:rounded-t-2xl md:border">
        <div className="flex items-center gap-2 px-4 py-2.5">
          <Link href="/storyboard" className="-ml-2 flex h-9 w-9 items-center justify-center rounded-lg text-dim hover:text-fg md:hidden" aria-label="Back to storyboard">
            <X className="h-5 w-5" />
          </Link>
          <button onClick={() => setListOpen(true)} className="min-w-0 flex-1 text-left" aria-label="Open shot list">
            <div className="flex items-center gap-1.5 text-[12px] text-mute">
              <MapPin className="h-3 w-3" />
              <span className="truncate">{group?.location} · {group?.setup}</span>
            </div>
            <div className="truncate text-[14px] font-medium">
              Shot {idx + 1} of {order.length} · {plan.filmed}/{plan.total} filmed
            </div>
          </button>
          <Button size="sm" variant="ghost" onClick={() => setListOpen(true)} aria-label="Shot list">
            <ListChecks className="h-4 w-4" /> <span className="hidden sm:inline">Shot list</span>
          </Button>
        </div>
        <Progress value={plan.total ? plan.filmed / plan.total : 0} className="h-[2px] rounded-none" />
      </div>

      <div className="grid gap-5 px-4 pt-4 md:grid-cols-[minmax(0,400px)_1fr] md:gap-8 md:rounded-b-2xl md:border md:border-t-0 md:border-line md:p-6">
        {/* viewer */}
        <div className="mx-auto w-full max-w-[400px]">
          <div className="relative overflow-hidden rounded-2xl border border-line bg-black">
            {camera ? (
              <LiveCamera
                key={beat.id}
                ghost={<FramingDiagram {...shot} showLabel={false} className="h-full w-full" />}
                targetSec={shot.durationSec}
                onRecorded={async (blob, ext) => {
                  await actions.attachFootage(beat, kind, blob, `${slug(shot.title)}-${Date.now()}.${ext}`);
                }}
                onClose={() => setCamera(false)}
              />
            ) : (
              <ShotVisual beat={beat} shot={shot} play className="rounded-none" />
            )}
            {grid ? <ThirdsGrid /> : null}
            {safe ? <ReelsSafeZone /> : null}
            {filmed && !camera ? (
              <span className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-black">
                <Check className="h-3 w-3" /> Filmed
              </span>
            ) : null}
          </div>

          <div className="mt-3 flex items-center gap-1.5">
            <Toggle on={grid} onClick={() => setGrid((v) => !v)} label="Thirds">
              <Grid3x3 className="h-4 w-4" />
            </Toggle>
            <Toggle on={safe} onClick={() => setSafe((v) => !v)} label="Safe zone">
              <RectangleVertical className="h-4 w-4" />
            </Toggle>
            <Toggle on={camera} onClick={() => setCamera((v) => !v)} label="Live">
              <Camera className="h-4 w-4" />
            </Toggle>
            <span className="ml-auto font-mono text-[12px] text-dim">{shot.durationSec}s</span>
          </div>
        </div>

        {/* instructions */}
        <div className="min-w-0 pb-40 md:pb-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip tone="solid">{SHOT_KIND_LABELS[kind]}</Chip>
            <Chip tone="outline">{SHOT_SIZE_LABELS[shot.shotSize]}</Chip>
            <Chip tone="muted">Beat {item.beatIndex + 1} · {beat.emotion}</Chip>
          </div>
          <h1 className="mt-2 text-[22px] font-semibold leading-tight tracking-tight">{shot.title}</h1>
          <p className="mt-2 text-[15px] leading-relaxed text-fg/90">{shot.whatToFilm}</p>

          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3.5 text-[13px] leading-snug">
            <Spec k="Angle" v={`${shot.cameraAngle} · ${shot.cameraHeight}`} />
            <Spec k="Camera move" v={shot.cameraMovement} />
            <Spec k="Subject" v={shot.subjectMovement} />
            <Spec k="Act it" v={shot.expression} />
            <Spec k="Framing" v={shot.composition} wide />
            <Spec k="Light" v={shot.lighting} wide />
            <Spec k="Rig" v={[shot.setup, ...shot.equipment].filter(Boolean).join(" · ")} />
            <Spec k="Props" v={shot.props.length ? shot.props.join(", ") : "None"} />
            <Spec k="Edit" v={`${shot.durationSec}s · ${shot.transition}`} wide />
          </dl>

          <p className="mt-5 border-l-2 border-line-strong pl-3 text-[13px] leading-relaxed text-dim">
            <span className="text-mute">Line it covers: </span>“{beat.text}”
          </p>
        </div>
      </div>

      {/* action bar */}
      <div className="fixed inset-x-0 bottom-[calc(58px+env(safe-area-inset-bottom))] z-30 border-t border-line bg-ink/95 px-4 py-3 backdrop-blur-xl md:static md:mt-4 md:rounded-2xl md:border">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <Button size="icon" variant="secondary" aria-label="Previous shot" onClick={() => go(idx - 1)} disabled={idx === 0}>
            <ChevronLeft className="h-5 w-5" />
          </Button>
          <Button
            variant={filmed ? "secondary" : "primary"}
            className="flex-1 justify-center"
            onClick={() => {
              actions.patchShot(beat.id, kind, { status: filmed ? "todo" : "filmed" });
              if (!filmed) setTimeout(nextUnfilmed, 250);
            }}
          >
            {filmed ? <Circle className="h-4 w-4" /> : <Check className="h-4 w-4" />}
            {filmed ? "Mark not filmed" : "Mark filmed"}
          </Button>
          <AttachButton capture label="Attach" variant="outline" onFile={(f) => actions.attachFootage(beat, kind, f, f.name)} />
          <Button size="icon" variant="secondary" aria-label="Next shot" onClick={() => go(idx + 1)} disabled={idx === order.length - 1}>
            <ChevronRight className="h-5 w-5" />
          </Button>
        </div>
      </div>

      <Sheet open={listOpen} onOpenChange={setListOpen} title="Shooting order" description="Grouped by location and camera setup — not edit order — so you set up once and move on.">
        <div className="flex flex-col gap-5 p-4">
          {plan.groups.map((g) => {
            const done = g.items.filter((x) => active.beats.find((b) => b.id === x.beatId)?.alternatives[x.beat.selected as ShotKind].status === "filmed").length;
            return (
              <section key={g.key}>
                <div className="mb-2 flex items-baseline gap-2">
                  <h3 className="text-[14px] font-semibold">{g.location}</h3>
                  <span className="truncate text-[12px] text-mute">{g.setup}</span>
                  <span className="ml-auto font-mono text-[11px] text-dim">{done}/{g.items.length}</span>
                </div>
                <ol className="flex flex-col gap-1.5">
                  {g.items.map((x) => {
                    const live = active.beats.find((b) => b.id === x.beatId)!;
                    const s = live.alternatives[live.selected as ShotKind] ?? x.shot;
                    const isCur = x.beatId === beat.id;
                    return (
                      <li key={x.beatId}>
                        <button
                          onClick={() => {
                            setCurrentId(x.beatId);
                            setListOpen(false);
                          }}
                          className={cx("flex w-full items-center gap-3 rounded-xl border p-2 text-left transition-colors", isCur ? "border-white bg-raised" : "border-line bg-panel hover:border-line-strong")}
                        >
                          <div className="w-11 shrink-0">
                            <ShotVisual beat={live} shot={s} badge={false} className="rounded-md" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[13.5px] font-medium">{s.title}</div>
                            <div className="truncate text-[12px] text-mute">Beat {x.beatIndex + 1} · {SHOT_SIZE_LABELS[s.shotSize]} · {s.durationSec}s</div>
                          </div>
                          {s.status === "filmed" ? <Check className="h-4 w-4 shrink-0" /> : <Circle className="h-4 w-4 shrink-0 text-mute" />}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </section>
            );
          })}
        </div>
      </Sheet>
    </div>
  );
}

function Spec({ k, v, wide }: { k: string; v: string; wide?: boolean }) {
  return (
    <div className={cx("min-w-0", wide && "col-span-2")}>
      <dt className="label mb-0.5">{k}</dt>
      <dd className="text-fg/85">{v}</dd>
    </div>
  );
}

function Toggle({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={cx("flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-[12.5px] font-medium transition-colors", on ? "border-white bg-white text-black" : "border-line text-dim hover:text-fg")}
    >
      {children}
      {label}
    </button>
  );
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "shot";
}

function pickMime(): { mime: string; ext: string } | null {
  if (typeof MediaRecorder === "undefined") return null;
  const options = [
    { mime: "video/mp4;codecs=avc1", ext: "mp4" },
    { mime: "video/mp4", ext: "mp4" },
    { mime: "video/webm;codecs=vp9", ext: "webm" },
    { mime: "video/webm", ext: "webm" },
  ];
  return options.find((o) => MediaRecorder.isTypeSupported(o.mime)) ?? null;
}

/**
 * In-browser camera with the framing reference ghosted on top. Useful for
 * lining up a shot; for best quality the native camera (Attach) is better.
 */
function LiveCamera({
  ghost,
  targetSec,
  onRecorded,
  onClose,
}: {
  ghost: React.ReactNode;
  targetSec: number;
  onRecorded: (b: Blob, ext: string) => Promise<void>;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);
  const [error, setError] = useState<string | null>(() =>
    typeof navigator !== "undefined" && !navigator.mediaDevices?.getUserMedia
      ? "This browser can't open the camera here (it needs HTTPS). Use Attach to record with your phone's camera app."
      : null,
  );
  const [recording, setRecording] = useState(false);
  const [saving, setSaving] = useState(false);
  const [secs, setSecs] = useState(0);
  const [ghostOn, setGhostOn] = useState(true);
  const [facing, setFacing] = useState<"environment" | "user">("environment");

  useEffect(() => {
    let cancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) return;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: facing, width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: true })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        streamRef.current = s;
        if (videoRef.current) videoRef.current.srcObject = s;
      })
      .catch((e: Error) => setError(e.name === "NotAllowedError" ? "Camera permission was denied. Allow camera access in your browser settings, or use Attach." : `Couldn't open the camera (${e.message}).`));
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [facing]);

  useEffect(() => {
    if (!recording) return;
    const start = Date.now();
    const id = setInterval(() => setSecs((Date.now() - start) / 1000), 100);
    return () => clearInterval(id);
  }, [recording]);

  const start = useCallback(() => {
    const fmt = pickMime();
    if (!streamRef.current || !fmt) {
      setError("Recording isn't supported in this browser. Use Attach instead.");
      return;
    }
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(streamRef.current, { mimeType: fmt.mime });
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      setSaving(true);
      try {
        await onRecorded(new Blob(chunks, { type: fmt.mime.split(";")[0] }), fmt.ext);
      } finally {
        setSaving(false);
      }
    };
    rec.start(250);
    recRef.current = rec;
    setSecs(0);
    setRecording(true);
  }, [onRecorded]);

  const stop = () => {
    recRef.current?.stop();
    recRef.current = null;
    setRecording(false);
  };

  return (
    <div className="relative aspect-[9/16] bg-black">
      {error ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-[13.5px] text-dim">
          <Camera className="h-6 w-6" />
          {error}
          <Button size="sm" variant="outline" onClick={onClose}>Show reference</Button>
        </div>
      ) : (
        <>
          <video ref={videoRef} autoPlay muted playsInline className={cx("h-full w-full object-cover", facing === "user" && "-scale-x-100")} />
          {ghostOn ? <div className="pointer-events-none absolute inset-0 opacity-35 mix-blend-screen">{ghost}</div> : null}
          <div className="absolute inset-x-0 bottom-3 z-10 flex items-center justify-center gap-4">
            <button onClick={() => setGhostOn((v) => !v)} aria-pressed={ghostOn} className="rounded-full bg-black/60 px-3 py-1.5 text-[11.5px] font-medium backdrop-blur">
              Ghost {ghostOn ? "on" : "off"}
            </button>
            <button
              onClick={recording ? stop : start}
              disabled={saving}
              aria-label={recording ? "Stop recording" : "Start recording"}
              className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white/90 disabled:opacity-50"
            >
              {recording ? <Square className="h-6 w-6 fill-red-500 text-red-500" /> : <span className="h-12 w-12 rounded-full bg-red-500" />}
            </button>
            <button onClick={() => setFacing((f) => (f === "user" ? "environment" : "user"))} disabled={recording} className="rounded-full bg-black/60 px-3 py-1.5 text-[11.5px] font-medium backdrop-blur disabled:opacity-40">
              Flip
            </button>
          </div>
          {recording || saving ? (
            <div className="absolute left-1/2 top-3 z-10 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 font-mono text-[12px] backdrop-blur">
              {saving ? "Saving…" : (
                <span className={cx(secs >= targetSec && "text-emerald-300")}>
                  ● {secs.toFixed(1)}s / {targetSec}s
                </span>
              )}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
