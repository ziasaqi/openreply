/**
 * Prisma implementation of the engine's FlowStore, plus contact upkeep that
 * runs on every inbound comment, message and button tap.
 */

import { prisma } from "@/lib/db/client";
import { Prisma } from "@/app/generated/prisma/client";
import { parseGraph } from "./graph";
import type {
  ContactPatch,
  FlowContact,
  FlowRecord,
  FlowRunRecord,
  FlowStore,
  RunPatch,
} from "./engine";
import type { RunState } from "./types";

type ContactRow = {
  id: string;
  igsid: string;
  username: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
  tags: string[];
  fields: Prisma.JsonValue;
  isFollower: boolean | null;
  automationPausedUntil: Date | null;
};

function toFields(value: Prisma.JsonValue): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === "string") out[k] = v;
    else if (typeof v === "number" || typeof v === "boolean") out[k] = String(v);
  }
  return out;
}

export function toContact(row: ContactRow): FlowContact {
  return {
    id: row.id,
    igsid: row.igsid,
    username: row.username,
    name: row.name,
    email: row.email,
    phone: row.phone,
    tags: row.tags,
    fields: toFields(row.fields),
    isFollower: row.isFollower,
    automationPausedUntil: row.automationPausedUntil,
  };
}

function toRun(row: {
  id: string;
  flowId: string;
  contactId: string;
  status: FlowRunRecord["status"];
  currentNodeId: string | null;
  commentId: string | null;
  state: Prisma.JsonValue;
  updatedAt: Date;
}): FlowRunRecord {
  const state =
    row.state && typeof row.state === "object" && !Array.isArray(row.state)
      ? (row.state as unknown as RunState)
      : {};
  return { ...row, state };
}

function toFlow(row: {
  id: string;
  workspaceId: string;
  instagramAccountId: string;
  status: "DRAFT" | "LIVE";
  publishedGraph: Prisma.JsonValue | null;
}): FlowRecord | null {
  const graph = parseGraph(row.publishedGraph);
  if (!graph) return null;
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    instagramAccountId: row.instagramAccountId,
    live: row.status === "LIVE",
    graph,
  };
}

const FLOW_SELECT = {
  id: true,
  workspaceId: true,
  instagramAccountId: true,
  status: true,
  publishedGraph: true,
} as const;

/** Live flows for one connected account, oldest first (first match wins). */
export async function loadLiveFlows(instagramAccountDbId: string): Promise<FlowRecord[]> {
  const rows = await prisma.flow.findMany({
    where: { instagramAccountId: instagramAccountDbId, status: "LIVE" },
    select: FLOW_SELECT,
    orderBy: { createdAt: "asc" },
  });
  return rows.map(toFlow).filter((f): f is FlowRecord => f !== null);
}

/**
 * Create or refresh the contact for someone who just interacted.
 * `inbound` marks a DM or button tap, which opens Instagram's 24-hour window.
 */
export async function touchContact(input: {
  workspaceId: string;
  instagramAccountId: string;
  igsid: string;
  username?: string | null;
  inbound?: boolean;
}): Promise<FlowContact> {
  const now = new Date();
  const row = await prisma.contact.upsert({
    where: {
      instagramAccountId_igsid: {
        instagramAccountId: input.instagramAccountId,
        igsid: input.igsid,
      },
    },
    create: {
      workspaceId: input.workspaceId,
      instagramAccountId: input.instagramAccountId,
      igsid: input.igsid,
      username: input.username ?? null,
      lastSeenAt: now,
      lastInboundAt: input.inbound ? now : null,
    },
    update: {
      lastSeenAt: now,
      ...(input.username ? { username: input.username } : {}),
      ...(input.inbound ? { lastInboundAt: now } : {}),
    },
  });
  return toContact(row);
}

export const prismaFlowStore: FlowStore = {
  async getFlow(flowId) {
    const row = await prisma.flow.findUnique({ where: { id: flowId }, select: FLOW_SELECT });
    return row ? toFlow(row) : null;
  },

  async getContact(contactId) {
    const row = await prisma.contact.findUnique({ where: { id: contactId } });
    return row ? toContact(row) : null;
  },

  async updateContact(contactId, patch: ContactPatch) {
    const row = await prisma.contact.update({
      where: { id: contactId },
      data: {
        ...(patch.email !== undefined ? { email: patch.email } : {}),
        ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
        ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
        ...(patch.fields !== undefined ? { fields: patch.fields } : {}),
        ...(patch.isFollower !== undefined ? { isFollower: patch.isFollower } : {}),
        ...(patch.followCheckedAt !== undefined ? { followCheckedAt: patch.followCheckedAt } : {}),
      },
    });
    return toContact(row);
  },

  async createRun(input) {
    try {
      const row = await prisma.flowRun.create({
        data: {
          flowId: input.flowId,
          contactId: input.contactId,
          triggerRef: input.triggerRef,
          commentId: input.commentId,
          status: "ACTIVE",
          state: {},
        },
      });
      return toRun(row);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return null;
      }
      throw error;
    }
  },

  async getRun(runId) {
    const row = await prisma.flowRun.findUnique({ where: { id: runId } });
    return row ? toRun(row) : null;
  },

  async updateRun(runId, patch: RunPatch) {
    await prisma.flowRun.update({
      where: { id: runId },
      data: {
        ...(patch.status ? { status: patch.status } : {}),
        ...(patch.currentNodeId !== undefined ? { currentNodeId: patch.currentNodeId } : {}),
        ...(patch.state ? { state: patch.state as Prisma.InputJsonValue } : {}),
      },
    });
  },

  async findRunAwaitingInput(contactId) {
    const rows = await prisma.flowRun.findMany({
      where: { contactId, status: "WAITING" },
      orderBy: { updatedAt: "desc" },
      take: 10,
    });
    const row = rows.find((r) => {
      const state = r.state as { awaitingInput?: string } | null;
      return Boolean(state && typeof state === "object" && state.awaitingInput);
    });
    return row ? toRun(row) : null;
  },

  async logEvent(event) {
    await prisma.flowEvent.create({
      data: {
        flowId: event.flowId,
        nodeId: event.nodeId ?? null,
        contactId: event.contactId ?? null,
        type: event.type,
        detail: event.detail ?? null,
      },
    });
  },
};
