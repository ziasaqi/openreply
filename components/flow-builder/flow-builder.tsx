"use client";

/**
 * Full-screen automation builder: step cards on a pannable, zoomable canvas,
 * joined by arrows from each output (button, yes/no, next) to the next step.
 *
 * - Drag a card by its header to move it.
 * - Drag from an output dot to a card to connect; release on empty canvas or
 *   just click the dot to add a new step there.
 * - Click an arrow to select it, then × or Delete to remove it.
 * - Drag empty canvas to pan, scroll/pinch or the buttons to zoom.
 *
 * Changes autosave as a draft; "Set live" / "Publish changes" makes them run.
 */

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { outputHandles } from "@/lib/flows/graph";
import type { FlowEdge, FlowGraph, FlowNode, FlowNodeType } from "@/lib/flows/types";
import Inspector from "./inspector";
import { ADDABLE, NODE_META, makeNode, newId, nodeSummary } from "./node-meta";

export type BuilderIssue = { nodeId?: string; level: "error" | "warning"; message: string };
export type BuilderMetrics = {
  sends: number;
  uniqueContacts: number;
  emails: number;
  phones: number;
  clicks: number;
  byNode: Record<string, { sent: number; clicked: number; failed: number }>;
};

export type BuilderFlow = {
  id: string;
  name: string;
  status: "DRAFT" | "LIVE";
  graph: FlowGraph;
  instagramAccount: { id: string; username: string };
  hasUnpublishedChanges: boolean;
  issues: BuilderIssue[];
  metrics: BuilderMetrics;
  canEdit: boolean;
};

type View = { x: number; y: number; zoom: number };
type Point = { x: number; y: number };
type AddMenu = { from: { nodeId: string; handle: string } | null; world: Point; screen: Point };

const CARD_W = 280;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 1.6;

function edgePath(a: Point, b: Point) {
  if (b.x < a.x + 40) {
    // Loops back to an earlier step: swing out below both cards.
    const drop = Math.max(a.y, b.y) + 140;
    return `M ${a.x} ${a.y} C ${a.x + 120} ${a.y}, ${a.x + 120} ${drop}, ${(a.x + b.x) / 2} ${drop} S ${b.x - 120} ${b.y}, ${b.x} ${b.y}`;
  }
  const dx = Math.max(60, Math.abs(b.x - a.x) / 2);
  return `M ${a.x} ${a.y} C ${a.x + dx} ${a.y}, ${b.x - dx} ${b.y}, ${b.x} ${b.y}`;
}

const CARD_H = 210;

/** Nudge a new card down until it doesn't sit on another one. */
function freeSpot(nodes: FlowNode[], want: Point): Point {
  const p = { x: Math.round(want.x), y: Math.round(want.y) };
  for (let i = 0; i < 30; i++) {
    const hit = nodes.find(
      (n) => Math.abs(n.position.x - p.x) < CARD_W + 20 && p.y < n.position.y + CARD_H && p.y + CARD_H > n.position.y
    );
    if (!hit) return p;
    p.y = hit.position.y + CARD_H + 30;
  }
  return p;
}

export default function FlowBuilder({ initial }: { initial: BuilderFlow }) {
  const readOnly = !initial.canEdit;
  const [graph, setGraph] = useState<FlowGraph>(initial.graph);
  const [name, setName] = useState(initial.name);
  const [status, setStatus] = useState(initial.status);
  const [unpublished, setUnpublished] = useState(initial.hasUnpublishedChanges);
  const [issues, setIssues] = useState<BuilderIssue[]>(initial.issues);
  const [save, setSave] = useState<"saved" | "saving" | "dirty" | "error">("saved");
  const [notice, setNotice] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [view, setView] = useState<View>({ x: 40, y: 40, zoom: 1 });
  const [showMetrics, setShowMetrics] = useState(true);
  const [showIssues, setShowIssues] = useState(false);
  const [addMenu, setAddMenu] = useState<AddMenu | null>(null);
  const [linking, setLinking] = useState<{ nodeId: string; handle: string; to: Point } | null>(null);
  const [anchors, setAnchors] = useState<{ out: Record<string, Point>; in: Record<string, Point> }>({ out: {}, in: {} });

  const canvasRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;
  const graphRef = useRef(graph);
  graphRef.current = graph;
  const firstRender = useRef(true);
  // True from an edit until the save that includes it has finished.
  const dirty = useRef(false);
  const fitted = useRef(false);

  // ─── Coordinates ─────────────────────────────────────────────────────────

  const toWorld = useCallback((clientX: number, clientY: number): Point => {
    const rect = canvasRef.current!.getBoundingClientRect();
    const v = viewRef.current;
    return { x: (clientX - rect.left - v.x) / v.zoom, y: (clientY - rect.top - v.y) / v.zoom };
  }, []);

  // Measure where each output dot and input dot sits, in world coordinates.
  useLayoutEffect(() => {
    const world = worldRef.current;
    if (!world) return;
    const base = world.getBoundingClientRect();
    const z = viewRef.current.zoom;
    const out: Record<string, Point> = {};
    const inn: Record<string, Point> = {};
    world.querySelectorAll<HTMLElement>("[data-out]").forEach((el) => {
      const r = el.getBoundingClientRect();
      out[el.dataset.out!] = { x: (r.left + r.width / 2 - base.left) / z, y: (r.top + r.height / 2 - base.top) / z };
    });
    world.querySelectorAll<HTMLElement>("[data-in]").forEach((el) => {
      const r = el.getBoundingClientRect();
      inn[el.dataset.in!] = { x: (r.left + r.width / 2 - base.left) / z, y: (r.top + r.height / 2 - base.top) / z };
    });
    setAnchors((prev) =>
      JSON.stringify(prev) === JSON.stringify({ out, in: inn }) ? prev : { out, in: inn }
    );
  }, [graph, view.zoom]);

  // Fit the whole flow in view once.
  useLayoutEffect(() => {
    if (fitted.current || !canvasRef.current) return;
    fitted.current = true;
    fitView();
  }, []);

  function fitView() {
    const canvas = canvasRef.current;
    const nodes = graphRef.current.nodes;
    if (!canvas || nodes.length === 0) return;
    const minX = Math.min(...nodes.map((n) => n.position.x));
    const minY = Math.min(...nodes.map((n) => n.position.y));
    const maxX = Math.max(...nodes.map((n) => n.position.x + CARD_W));
    const maxY = Math.max(...nodes.map((n) => n.position.y + 220));
    const { width, height } = canvas.getBoundingClientRect();
    const zoom = Math.min(1, Math.max(MIN_ZOOM, Math.min((width - 80) / (maxX - minX), (height - 120) / (maxY - minY))));
    setView({ zoom, x: (width - (maxX - minX) * zoom) / 2 - minX * zoom, y: 70 - minY * zoom });
  }

  function zoomBy(factor: number, center?: Point) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const c = center ?? { x: rect.width / 2, y: rect.height / 2 };
    setView((v) => {
      const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * factor));
      const k = zoom / v.zoom;
      return { zoom, x: c.x - (c.x - v.x) * k, y: c.y - (c.y - v.y) * k };
    });
  }

  // Wheel: ctrl/pinch zooms, plain wheel pans (like a design tool).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    function onWheel(e: WheelEvent) {
      e.preventDefault();
      const rect = canvas!.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        zoomBy(Math.exp(-e.deltaY * 0.01), { x: e.clientX - rect.left, y: e.clientY - rect.top });
      } else {
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      }
    }
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  // ─── Saving ──────────────────────────────────────────────────────────────

  const persist = useCallback(async (body: { graph?: FlowGraph; name?: string }) => {
    setSave("saving");
    const res = await fetch(`/api/flows/${initial.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (!json?.success) {
      setSave("error");
      setNotice(json?.error ?? "Couldn't save. Check your connection.");
      return false;
    }
    setIssues(json.data.issues);
    setUnpublished(json.data.hasUnpublishedChanges);
    if (body.graph === graphRef.current) dirty.current = false;
    setSave(dirty.current ? "dirty" : "saved");
    return true;
  }, [initial.id]);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (readOnly) return;
    dirty.current = true;
    const timer = setTimeout(() => persist({ graph }), 700);
    return () => clearTimeout(timer);
  }, [graph, persist, readOnly]);

  async function setLive(live: boolean) {
    setNotice(null);
    if ((dirty.current || save !== "saved") && !(await persist({ graph: graphRef.current }))) return;
    const res = await fetch(`/api/flows/${initial.id}/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ live }),
    });
    const json = await res.json().catch(() => null);
    if (!json?.success) {
      if (json?.issues) {
        setIssues(json.issues);
        setShowIssues(true);
      }
      setNotice(json?.error ?? "Couldn't change the status");
      return;
    }
    setStatus(json.data.status);
    setUnpublished(false);
    setNotice(live ? "Live. New comments and DMs now run this flow." : "Turned off.");
  }

  // ─── Graph edits ─────────────────────────────────────────────────────────

  const updateNode = useCallback((node: FlowNode) => {
    setGraph((g) => {
      // Drop arrows from buttons that no longer exist or stopped continuing.
      const handles = new Set(outputHandles(node).map((h) => h.handle));
      return {
        nodes: g.nodes.map((n) => (n.id === node.id ? node : n)),
        edges: g.edges.filter((e) => e.from !== node.id || handles.has(e.fromHandle)),
      };
    });
  }, []);

  function connect(from: string, handle: string, to: string) {
    if (from === to) return;
    setGraph((g) => ({
      nodes: g.nodes,
      edges: [
        ...g.edges.filter((e) => !(e.from === from && e.fromHandle === handle)),
        { id: newId(), from, fromHandle: handle, to },
      ],
    }));
  }

  function addStep(type: Exclude<FlowNodeType, "trigger">, menu: AddMenu) {
    const spot = freeSpot(graphRef.current.nodes, menu.world);
    const node = makeNode(type, spot.x, spot.y);
    setGraph((g) => ({
      nodes: [...g.nodes, node],
      edges: menu.from
        ? [
            ...g.edges.filter((e) => !(e.from === menu.from!.nodeId && e.fromHandle === menu.from!.handle)),
            { id: newId(), from: menu.from.nodeId, fromHandle: menu.from.handle, to: node.id },
          ]
        : g.edges,
    }));
    setAddMenu(null);
    setSelected(node.id);
  }

  function deleteNode(id: string) {
    const node = graph.nodes.find((n) => n.id === id);
    if (!node || node.type === "trigger") return;
    setGraph((g) => ({
      nodes: g.nodes.filter((n) => n.id !== id),
      edges: g.edges.filter((e) => e.from !== id && e.to !== id),
    }));
    setSelected(null);
  }

  function duplicateNode(id: string) {
    const node = graph.nodes.find((n) => n.id === id);
    if (!node || node.type === "trigger") return;
    const copy = JSON.parse(JSON.stringify(node)) as FlowNode;
    copy.id = newId();
    copy.position = { x: node.position.x + 40, y: node.position.y + 40 };
    if (copy.type === "message") copy.data.buttons = copy.data.buttons.map((b) => ({ ...b, id: newId() }));
    setGraph((g) => ({ ...g, nodes: [...g.nodes, copy] }));
    setSelected(copy.id);
  }

  function deleteEdge(id: string) {
    setGraph((g) => ({ ...g, edges: g.edges.filter((e) => e.id !== id) }));
    setSelectedEdge(null);
  }

  // Delete / Backspace removes the selected arrow or step.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (readOnly || tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedEdge) deleteEdge(selectedEdge);
        else if (selected) deleteNode(selected);
      }
      if (e.key === "Escape") {
        setAddMenu(null);
        setSelectedEdge(null);
        setSelected(null);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // ─── Pointer interactions ────────────────────────────────────────────────

  function startPan(e: React.PointerEvent) {
    if (e.button !== 0) return;
    setAddMenu(null);
    setSelected(null);
    setSelectedEdge(null);
    const start = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    function move(ev: PointerEvent) {
      setView((v) => ({ ...v, x: start.vx + ev.clientX - start.x, y: start.vy + ev.clientY - start.y }));
    }
    function up() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function startDrag(e: React.PointerEvent, node: FlowNode) {
    if (e.button !== 0) return;
    e.stopPropagation();
    setSelected(node.id);
    setSelectedEdge(null);
    setAddMenu(null);
    if (readOnly) return;
    const start = { x: e.clientX, y: e.clientY, nx: node.position.x, ny: node.position.y };
    function move(ev: PointerEvent) {
      const z = viewRef.current.zoom;
      const x = Math.round(start.nx + (ev.clientX - start.x) / z);
      const y = Math.round(start.ny + (ev.clientY - start.y) / z);
      setGraph((g) => ({ ...g, nodes: g.nodes.map((n) => (n.id === node.id ? { ...n, position: { x, y } } : n)) }));
    }
    function up() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function startLink(e: React.PointerEvent, nodeId: string, handle: string) {
    if (e.button !== 0 || readOnly) return;
    e.stopPropagation();
    const origin = { x: e.clientX, y: e.clientY };
    let moved = false;
    setLinking({ nodeId, handle, to: toWorld(e.clientX, e.clientY) });
    function move(ev: PointerEvent) {
      if (Math.hypot(ev.clientX - origin.x, ev.clientY - origin.y) > 4) moved = true;
      setLinking({ nodeId, handle, to: toWorld(ev.clientX, ev.clientY) });
    }
    function up(ev: PointerEvent) {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setLinking(null);
      const target = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>(
        "[data-node]"
      );
      if (moved && target?.dataset.node && target.dataset.node !== nodeId) {
        const targetNode = graphRef.current.nodes.find((n) => n.id === target.dataset.node);
        if (targetNode && targetNode.type !== "trigger") connect(nodeId, handle, target.dataset.node);
        return;
      }
      // A click, or a drop on empty canvas: offer a new step right there.
      const rect = canvasRef.current!.getBoundingClientRect();
      const world = moved
        ? toWorld(ev.clientX, ev.clientY)
        : (() => {
            const from = graphRef.current.nodes.find((n) => n.id === nodeId)!;
            return { x: from.position.x + CARD_W + 80, y: toWorld(ev.clientX, ev.clientY).y - 30 };
          })();
      setAddMenu({ from: { nodeId, handle }, world, screen: { x: ev.clientX - rect.left, y: ev.clientY - rect.top } });
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  // ─── Render helpers ──────────────────────────────────────────────────────

  const errorNodes = useMemo(
    () => new Set(issues.filter((i) => i.level === "error" && i.nodeId).map((i) => i.nodeId!)),
    [issues]
  );
  const errorCount = issues.filter((i) => i.level === "error").length;
  const selectedNode = graph.nodes.find((n) => n.id === selected) ?? null;
  const m = initial.metrics;
  const ctr = m.sends ? Math.round((m.clicks / m.sends) * 100) : 0;
  const connected = new Set(graph.edges.map((e) => `${e.from}:${e.fromHandle}`));

  function renderNode(node: FlowNode) {
    const meta = NODE_META[node.type];
    const stats = initial.metrics.byNode[node.id];
    const outs = outputHandles(node);
    const isSel = selected === node.id;
    return (
      <div
        key={node.id}
        data-node={node.id}
        className={`absolute rounded-2xl border bg-background shadow-sm transition-shadow ${
          isSel ? "border-accent shadow-lg ring-2 ring-accent/30" : errorNodes.has(node.id) ? "border-error/60" : "border-border hover:shadow-md"
        }`}
        style={{ left: node.position.x, top: node.position.y, width: CARD_W }}
        onPointerDown={(e) => {
          e.stopPropagation();
          setSelected(node.id);
          setSelectedEdge(null);
          setAddMenu(null);
        }}
      >
        {node.type !== "trigger" && (
          <span
            data-in={node.id}
            className="absolute -left-1.5 top-5 h-3 w-3 rounded-full border-2 border-background bg-zinc-400"
          />
        )}
        <div
          onPointerDown={(e) => startDrag(e, node)}
          className={`flex cursor-grab items-center gap-2 rounded-t-2xl px-4 py-2.5 text-xs font-semibold uppercase tracking-wide active:cursor-grabbing ${meta.header}`}
        >
          <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
          {meta.title}
          {errorNodes.has(node.id) && <span className="ml-auto text-error">Needs a fix</span>}
        </div>

        <div className="space-y-2 px-4 py-3">
          {node.type === "message" ? (
            <div className="whitespace-pre-wrap rounded-xl bg-surface px-3 py-2 text-sm leading-snug line-clamp-6">
              {node.data.text || <span className="text-muted">Empty message. Click to write it.</span>}
            </div>
          ) : node.type === "trigger" && node.data.triggers[0]?.kind === "comment" && node.data.triggers[0].postIds.length > 0 ? (
            <>
              <div className="flex gap-1.5">
                {node.data.triggers[0].postIds.slice(0, 4).map((id) => {
                  const thumb = (node.data.triggers[0] as { postThumbs?: Record<string, string> }).postThumbs?.[id];
                  return thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={id} src={thumb} alt="" className="h-12 w-9 rounded object-cover" />
                  ) : (
                    <span key={id} className="h-12 w-9 rounded bg-surface" />
                  );
                })}
              </div>
              <p className="text-sm text-muted">{nodeSummary(node)}</p>
            </>
          ) : (
            <p className="text-sm text-muted line-clamp-4">{nodeSummary(node)}</p>
          )}

          {node.type === "message" &&
            node.data.buttons
              .filter((b) => b.kind === "url")
              .map((b) => (
                <div key={b.id} className="rounded-lg border border-border px-3 py-1.5 text-center text-sm font-medium text-sky-700">
                  {b.title || "Button"} ↗
                </div>
              ))}
        </div>

        <div className="border-t border-border py-1">
          {outs.map((o) => {
            const key = `${node.id}:${o.handle}`;
            const isButton = o.handle.startsWith("btn:");
            const isOpen = !connected.has(key);
            return (
              <div key={o.handle} className="relative flex items-center justify-end gap-2 px-4 py-1.5 text-sm">
                <span
                  className={
                    isButton
                      ? "flex-1 rounded-lg border border-border px-3 py-1 text-center font-medium text-sky-700"
                      : o.handle === "yes"
                        ? "font-medium text-success"
                        : o.handle === "no"
                          ? "font-medium text-error"
                          : "text-muted"
                  }
                >
                  {o.label}
                </span>
                <span
                  data-out={key}
                  onPointerDown={(e) => startLink(e, node.id, o.handle)}
                  title={readOnly ? undefined : isOpen ? "Click to add the next step, or drag to a step" : "Drag to reconnect"}
                  className={`absolute -right-2 flex h-4 w-4 items-center justify-center rounded-full border-2 border-background ${
                    readOnly ? "bg-zinc-400" : "cursor-crosshair bg-accent hover:scale-125"
                  } transition-transform`}
                >
                  {isOpen && !readOnly && <span className="text-[10px] font-bold leading-none text-white">+</span>}
                </span>
              </div>
            );
          })}
        </div>

        {showMetrics && stats && (node.type === "message" || node.type === "collect") && (
          <div className="flex gap-3 border-t border-border px-4 py-2 text-xs text-muted">
            <span>
              Sent <b className="text-foreground">{stats.sent}</b>
            </span>
            {stats.clicked > 0 && (
              <span>
                CTR <b className="text-foreground">{stats.sent ? Math.round((stats.clicked / stats.sent) * 100) : 0}%</b>
              </span>
            )}
            {stats.failed > 0 && (
              <span className="text-error">
                Failed <b>{stats.failed}</b>
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  function renderEdge(edge: FlowEdge) {
    const a = anchors.out[`${edge.from}:${edge.fromHandle}`];
    const b = anchors.in[edge.to];
    if (!a || !b) return null;
    const isSel = selectedEdge === edge.id;
    const d = edgePath(a, b);
    return (
      <g key={edge.id}>
        <path
          d={d}
          stroke="transparent"
          strokeWidth={14}
          fill="none"
          className="pointer-events-auto cursor-pointer"
          onPointerDown={(e) => {
            e.stopPropagation();
            setSelectedEdge(edge.id);
            setSelected(null);
            setAddMenu(null);
          }}
        />
        <path
          d={d}
          fill="none"
          stroke={isSel ? "var(--color-accent)" : "#a1a1aa"}
          strokeWidth={isSel ? 2.5 : 2}
          markerEnd={isSel ? "url(#arrow-sel)" : "url(#arrow)"}
        />
      </g>
    );
  }

  const selectedEdgeMid = (() => {
    const edge = graph.edges.find((e) => e.id === selectedEdge);
    if (!edge) return null;
    const a = anchors.out[`${edge.from}:${edge.fromHandle}`];
    const b = anchors.in[edge.to];
    if (!a || !b) return null;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, id: edge.id };
  })();

  // ─── Layout ──────────────────────────────────────────────────────────────

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-background">
      {/* Top bar */}
      <header className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-2.5">
        <Link href="/automations" className="rounded-lg px-2 py-1 text-sm text-muted hover:bg-surface hover:text-foreground">
          ← Automations
        </Link>
        <input
          value={name}
          disabled={readOnly}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name !== initial.name && persist({ name: name.trim() })}
          className="min-w-0 max-w-xs flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 font-semibold outline-none hover:border-border focus:border-accent/50"
        />
        <span
          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
            status === "LIVE" ? "bg-success/10 text-success" : "bg-surface-hover text-muted"
          }`}
        >
          {status === "LIVE" ? "● LIVE" : "Draft"}
        </span>
        <span className="text-xs text-muted">
          @{initial.instagramAccount.username} ·{" "}
          {readOnly ? "View only" : save === "saving" ? "Saving…" : save === "dirty" ? "Unsaved" : save === "error" ? "Not saved" : "Saved"}
        </span>

        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => setShowMetrics((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 text-sm ${showMetrics ? "border-accent/40 bg-accent/5 text-accent" : "border-border hover:bg-surface"}`}
          >
            Key metrics
          </button>
          {!readOnly && status === "LIVE" && unpublished && (
            <button onClick={() => setLive(true)} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
              Publish changes
            </button>
          )}
          {!readOnly &&
            (status === "LIVE" ? (
              <button onClick={() => setLive(false)} className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-surface">
                Turn off
              </button>
            ) : (
              <button onClick={() => setLive(true)} className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white hover:bg-accent-hover">
                Set live
              </button>
            ))}
        </div>
      </header>

      {notice && (
        <div className="flex items-center gap-3 border-b border-border bg-surface px-4 py-2 text-sm">
          {notice}
          <button onClick={() => setNotice(null)} className="ml-auto text-muted hover:text-foreground">
            ×
          </button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1">
        {/* Canvas */}
        <div
          ref={canvasRef}
          onPointerDown={startPan}
          className="relative flex-1 cursor-default touch-none overflow-hidden bg-surface select-none"
          style={{
            backgroundImage: "radial-gradient(circle, #d4d4d8 1px, transparent 1px)",
            backgroundSize: `${20 * view.zoom}px ${20 * view.zoom}px`,
            backgroundPosition: `${view.x}px ${view.y}px`,
          }}
        >
          <div
            ref={worldRef}
            className="absolute left-0 top-0 origin-top-left"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
          >
            <svg className="pointer-events-none absolute left-0 top-0 overflow-visible" width={1} height={1}>
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M0,0 L10,5 L0,10 z" fill="#a1a1aa" />
                </marker>
                <marker id="arrow-sel" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                  <path d="M0,0 L10,5 L0,10 z" fill="var(--color-accent)" />
                </marker>
              </defs>
              {graph.edges.map(renderEdge)}
              {linking && anchors.out[`${linking.nodeId}:${linking.handle}`] && (
                <path
                  d={edgePath(anchors.out[`${linking.nodeId}:${linking.handle}`], linking.to)}
                  fill="none"
                  stroke="var(--color-accent)"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                />
              )}
            </svg>
            {graph.nodes.map(renderNode)}
            {selectedEdgeMid && !readOnly && (
              <button
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => deleteEdge(selectedEdgeMid.id)}
                className="absolute flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-error text-sm font-bold text-white shadow"
                style={{ left: selectedEdgeMid.x, top: selectedEdgeMid.y }}
                aria-label="Remove arrow"
              >
                ×
              </button>
            )}
          </div>

          {/* Add-step menu */}
          {addMenu && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute z-10 w-64 rounded-xl border border-border bg-background p-1.5 shadow-xl"
              style={{
                left: Math.min(addMenu.screen.x + 8, (canvasRef.current?.clientWidth ?? 800) - 270),
                top: Math.min(addMenu.screen.y, (canvasRef.current?.clientHeight ?? 600) - 330),
              }}
            >
              <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold uppercase tracking-wide text-muted">Next step</p>
              {ADDABLE.map((type) => (
                <button
                  key={type}
                  onClick={() => addStep(type, addMenu)}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-surface"
                >
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${NODE_META[type].dot}`} />
                  <span>
                    <span className="block text-sm font-medium">{NODE_META[type].title}</span>
                    <span className="block text-xs text-muted">{NODE_META[type].description}</span>
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Key metrics */}
          {showMetrics && (
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="absolute left-4 top-3 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-xl border border-border bg-background px-4 py-2 text-sm shadow-sm"
            >
              {(
                [
                  ["Sends", m.sends],
                  ["Unique contacts", m.uniqueContacts],
                  ["Button CTR", `${ctr}%`],
                  ["Emails", m.emails],
                  ["Phones", m.phones],
                ] as const
              ).map(([label, value]) => (
                <span key={label} className="whitespace-nowrap">
                  <span className="text-muted">{label}</span> <b className="tabular-nums">{value}</b>
                </span>
              ))}
            </div>
          )}

          {/* Zoom + add */}
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute bottom-4 left-4 flex items-center gap-1 rounded-xl border border-border bg-background p-1 shadow-sm"
          >
            {!readOnly && (
              <button
                onClick={() => {
                  const rect = canvasRef.current!.getBoundingClientRect();
                  setAddMenu({
                    from: null,
                    world: toWorld(rect.left + rect.width / 2 - 140, rect.top + rect.height / 2 - 80),
                    screen: { x: 12, y: rect.height - 340 },
                  });
                }}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-accent hover:bg-surface"
              >
                + Add step
              </button>
            )}
            <button onClick={() => zoomBy(1 / 1.2)} className="rounded-lg px-2.5 py-1.5 text-sm hover:bg-surface" aria-label="Zoom out">
              −
            </button>
            <span className="w-12 text-center text-xs tabular-nums text-muted">{Math.round(view.zoom * 100)}%</span>
            <button onClick={() => zoomBy(1.2)} className="rounded-lg px-2.5 py-1.5 text-sm hover:bg-surface" aria-label="Zoom in">
              +
            </button>
            <button onClick={fitView} className="rounded-lg px-2.5 py-1.5 text-sm hover:bg-surface">
              Fit
            </button>
          </div>

          {/* Issues */}
          {issues.length > 0 && (
            <div onPointerDown={(e) => e.stopPropagation()} className="absolute bottom-4 left-1/2 -translate-x-1/2">
              {showIssues && (
                <ul className="mb-2 max-h-56 w-96 space-y-1 overflow-y-auto rounded-xl border border-border bg-background p-3 text-sm shadow-lg">
                  {issues.map((issue, i) => (
                    <li key={i}>
                      <button
                        onClick={() => issue.nodeId && setSelected(issue.nodeId)}
                        className={`text-left ${issue.level === "error" ? "text-error" : "text-warning"} ${issue.nodeId ? "hover:underline" : ""}`}
                      >
                        {issue.level === "error" ? "●" : "▲"} {issue.message}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <button
                onClick={() => setShowIssues((v) => !v)}
                className={`mx-auto block rounded-full px-3 py-1.5 text-xs font-semibold shadow-sm ${
                  errorCount ? "bg-error text-white" : "bg-warning/15 text-warning"
                }`}
              >
                {errorCount ? `${errorCount} to fix before going live` : `${issues.length} suggestion${issues.length > 1 ? "s" : ""}`}
              </button>
            </div>
          )}
        </div>

        {/* Inspector */}
        {selectedNode && (
          <div className="absolute inset-y-0 right-0 z-20 flex sm:static">
            <Inspector
              key={selectedNode.id}
              node={selectedNode}
              instagramAccountId={initial.instagramAccount.id}
              readOnly={readOnly}
              onChange={updateNode}
              onDelete={() => deleteNode(selectedNode.id)}
              onDuplicate={() => duplicateNode(selectedNode.id)}
              onClose={() => setSelected(null)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
