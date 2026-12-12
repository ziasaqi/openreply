"use client";

import Link from "next/link";
import { useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Check, GripVertical } from "lucide-react";
import { useApp } from "@/lib/store";
import { selectedShot } from "@/lib/hydrate";
import { buildTimeline, framesToTimecode } from "@/lib/timeline";
import { buildFilmingPlan } from "@/lib/filming";
import { SHOT_KIND_LABELS, SHOT_SIZE_LABELS } from "@/lib/schema";
import type { Beat, Project } from "@/lib/types";
import { Button, Chip, EmptyState, PageHeader, Progress, Segmented, cx } from "@/components/ui";
import { ShotVisual } from "@/components/shot-visual";
import { BeatSheet } from "@/components/beat-sheet";
import { SequencePlayer } from "@/components/sequence-player";
import { TimelineView } from "@/components/timeline-view";
import { ExportMenu } from "@/components/export-menu";
import { EngineBadge } from "../director/page";
import { rollLabel } from "@/components/beat-intel";

type Tab = "board" | "sequence" | "timeline";

export default function StoryboardPage() {
  const { active } = useApp();
  const [tab, setTab] = useState<Tab>("board");
  const [openBeat, setOpenBeat] = useState<string | null>(null);

  if (!active) {
    return <EmptyState title="No active project" body="Pick a project or create one to see its storyboard." action={<Link href="/projects"><Button variant="primary">Projects</Button></Link>} />;
  }
  if (!active.beats.length) {
    return <EmptyState title="Not directed yet" body="Paste a script in the Director to generate the storyboard." action={<Link href="/director"><Button variant="primary">Open Director</Button></Link>} />;
  }

  const plan = buildFilmingPlan(active);

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow={<span className="flex items-center gap-2">Storyboard</span>}
        title={active.title}
        actions={<ExportMenu project={active} />}
      >
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <EngineBadge kind={active.engine?.kind} model={active.engine?.model} />
          {plan.total ? (
            <span className="flex items-center gap-2 text-[12.5px] text-dim">
              <span className="font-mono">{plan.filmed}/{plan.total} filmed</span>
              <Progress value={plan.filmed / plan.total} className="w-20" />
            </span>
          ) : null}
        </div>
      </PageHeader>

      <div className="sticky top-12 z-20 -mx-4 mb-5 bg-ink/85 px-4 py-2 backdrop-blur-xl md:top-0 md:mx-0 md:px-0">
        <Segmented
          ariaLabel="Storyboard view"
          value={tab}
          onChange={setTab}
          className="max-w-md"
          options={[
            { value: "board", label: "Board" },
            { value: "sequence", label: "Sequence" },
            { value: "timeline", label: "Timeline" },
          ]}
        />
      </div>

      {tab === "board" ? <Board project={active} onOpen={setOpenBeat} /> : null}
      {tab === "sequence" ? <SequencePlayer project={active} onOpenBeat={(id) => { setTab("board"); setOpenBeat(id); }} /> : null}
      {tab === "timeline" ? <TimelineView project={active} onOpenBeat={setOpenBeat} /> : null}

      <BeatSheet project={active} beatId={openBeat} onClose={() => setOpenBeat(null)} />
    </div>
  );
}

function Board({ project, onOpen }: { project: Project; onOpen: (id: string) => void }) {
  const { updateProject, media } = useApp();
  const t = buildTimeline(project, media);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const pos = (id: string | number) => project.beats.findIndex((b) => b.id === id) + 1;
  const onDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    updateProject(project.id, (p) => {
      const from = p.beats.findIndex((b) => b.id === active.id);
      const to = p.beats.findIndex((b) => b.id === over.id);
      return { ...p, beats: arrayMove(p.beats, from, to) };
    });
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{
        announcements: {
          onDragStart: ({ active }) => `Picked up beat ${pos(active.id)}.`,
          onDragOver: ({ active, over }) => (over ? `Beat ${pos(active.id)} is over position ${pos(over.id)}.` : `Beat ${pos(active.id)} is no longer over a position.`),
          onDragEnd: ({ active, over }) => (over ? `Beat ${pos(active.id)} moved to position ${pos(over.id)}.` : `Beat ${pos(active.id)} dropped.`),
          onDragCancel: ({ active }) => `Cancelled. Beat ${pos(active.id)} stays in place.`,
        },
      }}
    >
      <SortableContext items={project.beats.map((b) => b.id)} strategy={verticalListSortingStrategy}>
        <ol className="grid gap-3 lg:grid-cols-2">
          {project.beats.map((b, i) => (
            <SortableBeat key={b.id} beat={b} index={i} tc={framesToTimecode(t.segments[i].startFrame, t.fps).slice(3)} onOpen={() => onOpen(b.id)} />
          ))}
        </ol>
      </SortableContext>
      <p className="mt-4 text-[12px] text-mute">Drag the handle to rearrange scenes · tap a scene to switch alternatives, edit or regenerate.</p>
    </DndContext>
  );
}

function SortableBeat({ beat, index, tc, onOpen }: { beat: Beat; index: number; tc: string; onOpen: () => void }) {
  const { media } = useApp();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: beat.id });
  const shot = selectedShot(beat);
  const lib = beat.selected === "library" && beat.library ? media.find((m) => m.id === beat.library!.mediaId) : undefined;
  const filmed = beat.selected === "library" || shot.status === "filmed";

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cx("relative", isDragging && "z-10")}
    >
      <div className={cx("flex gap-3 rounded-2xl border bg-panel p-2.5 transition-colors md:gap-4 md:p-3", isDragging ? "border-white shadow-2xl" : "border-line hover:border-line-strong")}>
        <button onClick={onOpen} className="w-[104px] shrink-0 md:w-[132px]" aria-label={`Open beat ${index + 1}`}>
          <ShotVisual beat={beat} shot={shot} badge={false} />
        </button>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-mute">{String(index + 1).padStart(2, "0")} · {tc}</span>
            {filmed ? (
              <span className="flex items-center gap-1 text-[11px] text-fg"><Check className="h-3 w-3" /> {beat.selected === "library" ? "Library" : "Filmed"}</span>
            ) : null}
            <button
              {...attributes}
              {...listeners}
              aria-label={`Drag to reorder beat ${index + 1}`}
              className="ml-auto -mr-1 flex h-7 w-7 cursor-grab touch-none items-center justify-center rounded-md text-mute hover:bg-white/5 hover:text-fg active:cursor-grabbing"
            >
              <GripVertical className="h-4 w-4" />
            </button>
          </div>
          <button onClick={onOpen} className="mt-1 flex min-w-0 flex-1 flex-col text-left">
            <p className="line-clamp-3 text-[13.5px] leading-snug text-dim">“{beat.text}”</p>
            <h3 className="mt-2 line-clamp-1 text-[15px] font-semibold tracking-tight">{lib ? lib.name : shot.title}</h3>
            <p className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-mute">{lib ? beat.library?.reason : shot.whatToFilm}</p>
            <div className="mt-auto flex flex-wrap gap-1 pt-2">
              <Chip tone={beat.selected === "library" ? "solid" : "default"}>{beat.selected === "library" ? "Your footage" : SHOT_KIND_LABELS[beat.selected]}</Chip>
              {beat.selected !== "library" ? <Chip tone="outline">{SHOT_SIZE_LABELS[shot.shotSize]}</Chip> : null}
              <Chip tone="outline">{rollLabel(beat.rollType)}</Chip>
              <Chip tone="muted">{beat.emotion}</Chip>
            </div>
          </button>
        </div>
      </div>
    </li>
  );
}
