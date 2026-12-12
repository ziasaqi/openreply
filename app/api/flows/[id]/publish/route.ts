import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { Prisma } from "@/app/generated/prisma/client";
import { canManageWorkspace, getCurrentWorkspaceContext } from "@/lib/workspace-access";
import { checkGraph, parseGraph } from "@/lib/flows/graph";

export const dynamic = "force-dynamic";

type RouteProps = { params: Promise<{ id: string }> };

const schema = z.object({ live: z.boolean() });

/**
 * live: true publishes the current draft (it must pass the checks) and turns
 * the automation on. live: false turns it off; people mid-flow stop too.
 */
export async function POST(request: NextRequest, { params }: RouteProps) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  if (!canManageWorkspace(ctx.role)) {
    return NextResponse.json({ success: false, error: "Read-only access" }, { status: 403 });
  }
  const { id } = await params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Invalid request" }, { status: 400 });

  const flow = await prisma.flow.findFirst({ where: { id, workspaceId: ctx.workspaceId }, select: { graph: true } });
  if (!flow) return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });

  if (!parsed.data.live) {
    await prisma.flow.update({ where: { id }, data: { status: "DRAFT" } });
    return NextResponse.json({ success: true, data: { status: "DRAFT" } });
  }

  const graph = parseGraph(flow.graph);
  if (!graph) return NextResponse.json({ success: false, error: "This automation is damaged" }, { status: 400 });
  const issues = checkGraph(graph);
  const errors = issues.filter((i) => i.level === "error");
  if (errors.length > 0) {
    return NextResponse.json(
      { success: false, error: "Fix these before going live", issues },
      { status: 400 }
    );
  }

  const now = new Date();
  await prisma.flow.update({
    where: { id },
    data: {
      status: "LIVE",
      publishedGraph: graph as unknown as Prisma.InputJsonValue,
      publishedAt: now,
    },
  });
  return NextResponse.json({ success: true, data: { status: "LIVE", publishedAt: now, issues } });
}
