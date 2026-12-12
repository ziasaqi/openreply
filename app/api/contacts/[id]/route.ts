import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { canManageWorkspace, getCurrentWorkspaceContext } from "@/lib/workspace-access";

export const dynamic = "force-dynamic";

type RouteProps = { params: Promise<{ id: string }> };

const schema = z.object({
  tags: z.array(z.string().trim().min(1).max(50)).max(50).optional(),
  /** Pause automations for this person for N hours (live chat), or 0 to resume. */
  pauseHours: z.number().int().min(0).max(24 * 30).optional(),
});

export async function PATCH(request: NextRequest, { params }: RouteProps) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  if (!canManageWorkspace(ctx.role)) {
    return NextResponse.json({ success: false, error: "Read-only access" }, { status: 403 });
  }
  const { id } = await params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ success: false, error: "Invalid request" }, { status: 400 });

  const contact = await prisma.contact.findFirst({ where: { id, workspaceId: ctx.workspaceId }, select: { id: true } });
  if (!contact) return NextResponse.json({ success: false, error: "Not found" }, { status: 404 });

  const { tags, pauseHours } = parsed.data;
  const updated = await prisma.contact.update({
    where: { id },
    data: {
      ...(tags ? { tags: [...new Set(tags)] } : {}),
      ...(pauseHours !== undefined
        ? { automationPausedUntil: pauseHours > 0 ? new Date(Date.now() + pauseHours * 3_600_000) : null }
        : {}),
    },
    select: { id: true, tags: true, automationPausedUntil: true },
  });
  return NextResponse.json({ success: true, data: updated });
}
