import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { canManageWorkspace, getCurrentWorkspaceContext } from "@/lib/workspace-access";
import { getFlowMetrics } from "@/lib/flows/metrics";
import { templateGraph, type FlowTemplateId } from "@/lib/flows/templates";
import { getTriggerNode, parseGraph } from "@/lib/flows/graph";

export const dynamic = "force-dynamic";

function unauthorized() {
  return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
}

/** Automations list with their key metrics. */
export async function GET() {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return unauthorized();

  const flows = await prisma.flow.findMany({
    where: { workspaceId: ctx.workspaceId },
    orderBy: { updatedAt: "desc" },
    select: {
      id: true,
      name: true,
      status: true,
      graph: true,
      publishedAt: true,
      updatedAt: true,
      instagramAccount: { select: { id: true, username: true } },
    },
  });
  const metrics = await getFlowMetrics(flows.map((f) => f.id));

  return NextResponse.json({
    success: true,
    data: flows.map((f) => {
      const graph = parseGraph(f.graph);
      const trigger = graph ? getTriggerNode(graph) : undefined;
      return {
        id: f.id,
        name: f.name,
        status: f.status,
        publishedAt: f.publishedAt,
        updatedAt: f.updatedAt,
        instagramAccount: f.instagramAccount,
        triggers: trigger?.data.triggers ?? [],
        steps: graph ? graph.nodes.length - 1 : 0,
        metrics: metrics[f.id],
      };
    }),
  });
}

const createSchema = z.object({
  name: z.string().trim().min(1).max(100),
  instagramAccountId: z.string().min(1),
  template: z.enum(["blank", "follow-gate", "comment-link", "collect-email"]).default("blank"),
});

export async function POST(request: NextRequest) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return unauthorized();
  if (!canManageWorkspace(ctx.role)) {
    return NextResponse.json({ success: false, error: "Only owners and admins can create automations" }, { status: 403 });
  }

  const parsed = createSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "Invalid automation" }, { status: 400 });
  }
  const account = await prisma.instagramAccount.findFirst({
    where: { id: parsed.data.instagramAccountId, workspaceId: ctx.workspaceId },
    select: { id: true },
  });
  if (!account) {
    return NextResponse.json({ success: false, error: "Instagram account not found" }, { status: 404 });
  }

  const flow = await prisma.flow.create({
    data: {
      workspaceId: ctx.workspaceId,
      instagramAccountId: account.id,
      name: parsed.data.name,
      graph: templateGraph(parsed.data.template as FlowTemplateId),
    },
    select: { id: true },
  });
  return NextResponse.json({ success: true, data: flow }, { status: 201 });
}
