import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/client";
import { Prisma } from "@/app/generated/prisma/client";
import { getCurrentWorkspaceContext } from "@/lib/workspace-access";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

/** Contacts list: ?q= search, ?tag= filter, ?page= (0-based). */
export async function GET(request: NextRequest) {
  const ctx = await getCurrentWorkspaceContext();
  if (!ctx) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });

  const params = request.nextUrl.searchParams;
  const q = params.get("q")?.trim() ?? "";
  const tag = params.get("tag")?.trim() ?? "";
  const page = Math.max(0, Number(params.get("page") ?? 0) || 0);

  const where: Prisma.ContactWhereInput = {
    workspaceId: ctx.workspaceId,
    ...(tag ? { tags: { has: tag } } : {}),
    ...(q
      ? {
          OR: [
            { username: { contains: q, mode: "insensitive" } },
            { name: { contains: q, mode: "insensitive" } },
            { email: { contains: q, mode: "insensitive" } },
            { phone: { contains: q } },
          ],
        }
      : {}),
  };

  const [total, rows, tagRows, emails, followers] = await Promise.all([
    prisma.contact.count({ where }),
    prisma.contact.findMany({
      where,
      orderBy: { lastSeenAt: "desc" },
      skip: page * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        igsid: true,
        username: true,
        name: true,
        email: true,
        phone: true,
        tags: true,
        isFollower: true,
        firstSeenAt: true,
        lastSeenAt: true,
        lastInboundAt: true,
        automationPausedUntil: true,
        instagramAccount: { select: { username: true } },
      },
    }),
    prisma.$queryRaw<{ tag: string; count: bigint }[]>`
      SELECT unnest(tags) AS tag, COUNT(*) AS count
      FROM "Contact" WHERE "workspaceId" = ${ctx.workspaceId}
      GROUP BY tag ORDER BY count DESC LIMIT 50`,
    prisma.contact.count({ where: { workspaceId: ctx.workspaceId, email: { not: null } } }),
    prisma.contact.count({ where: { workspaceId: ctx.workspaceId, isFollower: true } }),
  ]);

  return NextResponse.json({
    success: true,
    data: {
      contacts: rows,
      total,
      page,
      pageSize: PAGE_SIZE,
      tags: tagRows.map((t) => ({ tag: t.tag, count: Number(t.count) })),
      summary: { emails, followers },
    },
  });
}
