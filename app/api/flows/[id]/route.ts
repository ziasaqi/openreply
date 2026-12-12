import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { Prisma } from "@/app/generated/prisma/client";
import { canManageWorkspace, getCurrentWorkspaceContext } from "@/lib/workspace-access";
import { getFlowMetrics } from "@/lib/flows/metrics";
import { checkGraph, flowGraphSchema, parseGraph } from "@/lib/flows/graph";

export const dynamic = "force-dynamic";

type RouteProps = { params: Promise<{ id: string }> };

async function loadFlow(id: string, workspaceId: string) {
  return prisma.flow.findFirst({
    where: { id, workspaceId },
    select: {
      id: true,
      name: true,
      status: true,
      graph: true,
      publishedGraph: true,
      publishedAt: true,
      updatedAt: true,
      instagramAccount: { select: { id: true, username: true } },
    },
  });
}

export async function GET(_request: NextRequest, { params }: RouteProps) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const flow = await loadFlow(id, ctx.workspaceId);
  if (!flow) return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });

  const graph = parseGraph(flow.graph);
  const metrics = await getFlowMetrics([flow.id]);
  return NextResponse.json({
    success: true,
    data: {
      id: flow.id,
      name: flow.name,
      status: flow.status,
      publishedAt: flow.publishedAt,
      updatedAt: flow.updatedAt,
      instagramAccount: flow.instagramAccount,
      graph,
      // The draft differs from what is running: the editor shows "Unpublished changes".
      hasUnpublishedChanges:
        flow.status === "LIVE" && JSON.stringify(flow.graph) !== JSON.stringify(flow.publishedGraph),
      issues: graph ? checkGraph(graph) : [],
      metrics: metrics[flow.id],
      canEdit: canManageWorkspace(ctx.role),
    },
  });
}

const updateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  graph: flowGraphSchema.optional(),
});

/** Save the draft (name and/or graph). Doesn't change what's live. */
export async function PUT(request: NextRequest, { params }: RouteProps) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  if (!canManageWorkspace(ctx.role)) {
    return NextResponse.json({ success: false, error: "Read-only access" }, { status: 403 });
  }
  const { id } = await params;
  const parsed = updateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: "Invalid flow", details: parsed.error.issues.slice(0, 5) },
      { status: 400 }
    );
  }
  const existing = await loadFlow(id, ctx.workspaceId);
  if (!existing) return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });

  const updated = await prisma.flow.update({
    where: { id },
    data: {
      ...(parsed.data.name ? { name: parsed.data.name } : {}),
      ...(parsed.data.graph ? { graph: parsed.data.graph as unknown as Prisma.InputJsonValue } : {}),
    },
    select: { updatedAt: true, graph: true, publishedGraph: true, status: true },
  });
  const graph = parseGraph(updated.graph);
  return NextResponse.json({
    success: true,
    data: {
      updatedAt: updated.updatedAt,
      issues: graph ? checkGraph(graph) : [],
      hasUnpublishedChanges:
        updated.status === "LIVE" && JSON.stringify(updated.graph) !== JSON.stringify(updated.publishedGraph),
    },
  });
}

export async function DELETE(_request: NextRequest, { params }: RouteProps) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  if (!canManageWorkspace(ctx.role)) {
    return NextResponse.json({ success: false, error: "Read-only access" }, { status: 403 });
  }
  const { id } = await params;
  const result = await prisma.flow.deleteMany({ where: { id, workspaceId: ctx.workspaceId } });
  if (result.count === 0) return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });
  return NextResponse.json({ success: true });
}
