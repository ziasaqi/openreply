"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Copy, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useApp } from "@/lib/store";
import { Button, Chip, EmptyState, PageHeader, Progress, Sheet, Input } from "@/components/ui";
import { ShotVisual } from "@/components/shot-visual";
import { selectedShot } from "@/lib/hydrate";
import { buildFilmingPlan } from "@/lib/filming";
import { buildTimeline, formatSeconds } from "@/lib/timeline";
import type { Project } from "@/lib/types";

export default function ProjectsPage() {
  const { projects, setActive, activeId, createProject, restoreExample } = useApp();
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState("");

  const open = (p: Project) => {
    setActive(p.id);
    router.push(p.beats.length ? "/storyboard" : "/director");
  };

  return (
    <div className="animate-fade-up">
      <PageHeader
        eyebrow="Studio"
        title="Projects"
        actions={
          <>
            {!projects.some((p) => p.isExample) ? (
              <Button variant="ghost" size="sm" onClick={async () => { await restoreExample(); router.push("/storyboard"); }}>
                <RotateCcw className="h-3.5 w-3.5" /> Example project
              </Button>
            ) : null}
            <Button variant="primary" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> New project
            </Button>
          </>
        }
      >
        <p className="mt-2 max-w-xl text-[14px] leading-relaxed text-dim">
          Paste a script. Get a shot-by-shot visual story — what to film, how to frame it, and why it works.
        </p>
      </PageHeader>

      {projects.length === 0 ? (
        <EmptyState
          title="No projects yet"
          body="Start with a script, or open the example to see a finished storyboard."
          action={
            <div className="flex gap-2">
              <Button variant="primary" onClick={() => setCreating(true)}>New project</Button>
              <Button onClick={async () => { await restoreExample(); router.push("/storyboard"); }}>Open example</Button>
            </div>
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => (
            <ProjectCard key={p.id} project={p} active={p.id === activeId} onOpen={() => open(p)} />
          ))}
        </div>
      )}

      <Sheet open={creating} onOpenChange={setCreating} title="New project" side="center" description="You'll paste the script on the next screen.">
        <form
          className="space-y-4 p-5"
          onSubmit={async (e) => {
            e.preventDefault();
            await createProject(title.trim() || "Untitled", "");
            setCreating(false);
            setTitle("");
            router.push("/director");
          }}
        >
          <Input autoFocus placeholder="Working title, e.g. 'Why I almost quit'" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Project title" />
          <Button type="submit" variant="primary" className="w-full justify-center">
            Create and write script
          </Button>
        </form>
      </Sheet>
    </div>
  );
}

function ProjectCard({ project, active, onOpen }: { project: Project; active: boolean; onOpen: () => void }) {
  const { deleteProject, duplicateProject, toast } = useApp();
  const plan = buildFilmingPlan(project);
  const t = buildTimeline(project);
  const thumbs = project.beats.slice(0, 4);
  const updated = new Date(project.updatedAt);

  return (
    <article className="group overflow-hidden rounded-2xl border border-line bg-panel transition-colors hover:border-line-strong">
      <button onClick={onOpen} className="block w-full text-left" aria-label={`Open ${project.title}`}>
        <div className="grid h-44 grid-cols-4 gap-px bg-line">
          {thumbs.length ? (
            thumbs.map((b) => (
              <div key={b.id} className="h-44 overflow-hidden bg-ink">
                <ShotVisual beat={b} shot={selectedShot(b)} className="!aspect-auto h-full rounded-none" badge={false} />
              </div>
            ))
          ) : (
            <div className="col-span-4 flex items-center justify-center bg-ink text-[13px] text-mute">Script not directed yet</div>
          )}
        </div>
        <div className="space-y-3 p-4">
          <div className="flex items-start justify-between gap-3">
            <h2 className="line-clamp-2 text-[15px] font-semibold leading-snug">{project.title}</h2>
            {active ? <Chip tone="solid">Active</Chip> : null}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {project.isExample ? <Chip tone="outline">Example</Chip> : null}
            {project.engine ? (
              <Chip>{project.engine.kind === "claude" ? "Claude" : project.engine.kind === "example" ? "Hand-directed" : "Built-in director"}</Chip>
            ) : null}
            <Chip tone="muted">{project.beats.length} beats</Chip>
            {project.beats.length ? <Chip tone="muted">{formatSeconds(t.durationFrames / t.fps)}</Chip> : null}
          </div>
          {plan.total ? (
            <div>
              <div className="mb-1.5 flex justify-between text-[12px] text-dim">
                <span>Filmed</span>
                <span className="font-mono">
                  {plan.filmed}/{plan.total}
                </span>
              </div>
              <Progress value={plan.filmed / plan.total} />
            </div>
          ) : null}
        </div>
      </button>
      <div className="flex items-center justify-between border-t border-line px-3 py-2">
        <span className="pl-1 text-[12px] text-mute">Edited {updated.toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" aria-label="Duplicate" onClick={async () => { await duplicateProject(project.id); toast("Project duplicated"); }}>
            <Copy className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Delete"
            onClick={async () => {
              if (confirm(`Delete "${project.title}"? This can't be undone.`)) {
                await deleteProject(project.id);
                toast("Project deleted");
              }
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </article>
  );
}
