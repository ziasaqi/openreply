"use client";

import { useState } from "react";
import { Download, FileJson, FileSpreadsheet, FileText } from "lucide-react";
import { useApp } from "@/lib/store";
import { exportCsv, exportJson, exportMarkdown, slugify } from "@/lib/export";
import { downloadText } from "@/lib/media";
import type { Project } from "@/lib/types";
import { Button, Sheet } from "./ui";

export function ExportMenu({ project }: { project: Project }) {
  const { media, toast } = useApp();
  const [open, setOpen] = useState(false);
  const base = slugify(project.title) || "storyboard";

  const run = (kind: "json" | "csv" | "md") => {
    if (kind === "json") downloadText(`${base}.json`, JSON.stringify(exportJson(project, media), null, 2), "application/json");
    if (kind === "csv") downloadText(`${base}.csv`, exportCsv(project, media), "text/csv");
    if (kind === "md") downloadText(`${base}.md`, exportMarkdown(project, media), "text/markdown");
    toast(`Exported ${kind.toUpperCase()}`);
    setOpen(false);
  };

  const items = [
    { kind: "md" as const, icon: FileText, title: "Markdown", body: "Human-readable shot list, filming plan and edit notes. Paste into Notion or send to an editor." },
    { kind: "csv" as const, icon: FileSpreadsheet, title: "CSV", body: "One row per beat with timecodes, shot specs and status. Opens in Sheets, Excel or Numbers." },
    { kind: "json" as const, icon: FileJson, title: "JSON", body: "Structured storyboard + frame-accurate timeline, tracks and markers with DaVinci Resolve mapping hints." },
  ];

  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <Download className="h-4 w-4" /> Export
      </Button>
      <Sheet open={open} onOpenChange={setOpen} title="Export" description="Storyboard and editing instructions" side="center">
        <div className="flex flex-col gap-2 p-4">
          {items.map(({ kind, icon: Icon, title, body }) => (
            <button
              key={kind}
              onClick={() => run(kind)}
              className="flex items-start gap-3 rounded-xl border border-line bg-panel p-3.5 text-left transition-colors hover:border-line-strong hover:bg-raised"
            >
              <Icon className="mt-0.5 h-5 w-5 shrink-0 text-dim" />
              <span>
                <span className="block text-[14.5px] font-medium">{title}</span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-dim">{body}</span>
              </span>
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}
