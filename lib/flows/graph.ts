/**
 * Pure helpers for flow graphs: validation, navigation, trigger matching,
 * button payloads and answer checks. No database or network here, so all of
 * it is unit-tested directly.
 */

import { z } from "zod";
import { matchKeywords } from "@/lib/utils/keyword-matcher";
import type {
  CommentTrigger,
  DmTrigger,
  FlowGraph,
  FlowNode,
  TriggerNode,
} from "./types";

// ─── Schema ─────────────────────────────────────────────────────────────────

const position = z.object({ x: z.number(), y: z.number() });
const text = (max: number) => z.string().max(max);

const commentTrigger = z.object({
  kind: z.literal("comment"),
  postIds: z.array(z.string().min(1)).max(50),
  postThumbs: z.record(z.string(), z.string()).optional(),
  anyPost: z.boolean(),
  keywords: z.array(text(50).min(1)).max(20),
  anyKeyword: z.boolean(),
  publicReplies: z.array(text(1000)).max(10),
});

const dmTrigger = z.object({
  kind: z.literal("dm"),
  keywords: z.array(text(50).min(1)).max(20),
  anyKeyword: z.boolean(),
});

const button = z.object({
  id: z.string().min(1).max(40),
  title: text(20),
  kind: z.enum(["next", "url"]),
  url: z.string().max(2000).optional(),
});

const node = z.discriminatedUnion("type", [
  z.object({
    id: z.string().min(1).max(40),
    type: z.literal("trigger"),
    position,
    data: z.object({
      triggers: z.array(z.discriminatedUnion("kind", [commentTrigger, dmTrigger])).max(10),
    }),
  }),
  z.object({
    id: z.string().min(1).max(40),
    type: z.literal("message"),
    position,
    data: z.object({ text: text(1000), buttons: z.array(button).max(3) }),
  }),
  z.object({
    id: z.string().min(1).max(40),
    type: z.literal("condition"),
    position,
    data: z.object({
      check: z.enum(["follows", "has_tag", "has_email", "has_phone"]),
      tag: text(50).optional(),
      unknownAs: z.enum(["yes", "no"]).optional(),
    }),
  }),
  z.object({
    id: z.string().min(1).max(40),
    type: z.literal("action"),
    position,
    data: z.object({
      addTags: z.array(text(50).min(1)).max(20),
      removeTags: z.array(text(50).min(1)).max(20),
      setFields: z.record(z.string().max(50), text(500)).optional(),
    }),
  }),
  z.object({
    id: z.string().min(1).max(40),
    type: z.literal("delay"),
    position,
    // Up to 23 h: past Instagram's 24-hour window a message can't be sent.
    data: z.object({ minutes: z.number().int().min(1).max(23 * 60) }),
  }),
  z.object({
    id: z.string().min(1).max(40),
    type: z.literal("collect"),
    position,
    data: z.object({
      field: z.enum(["email", "phone", "text"]),
      fieldKey: text(50).optional(),
      prompt: text(1000),
      retryText: text(1000),
    }),
  }),
  z.object({
    id: z.string().min(1).max(40),
    type: z.literal("randomizer"),
    position,
    data: z.object({ splitA: z.number().int().min(0).max(100) }),
  }),
]);

export const flowGraphSchema = z.object({
  nodes: z.array(node).max(200),
  edges: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        from: z.string().min(1),
        fromHandle: z.string().min(1).max(60),
        to: z.string().min(1),
      })
    )
    .max(400),
});

/** Parse stored or submitted JSON into a graph; null when it isn't one. */
export function parseGraph(value: unknown): FlowGraph | null {
  const result = flowGraphSchema.safeParse(value);
  return result.success ? (result.data as FlowGraph) : null;
}

// ─── Navigation ─────────────────────────────────────────────────────────────

export function getNode(graph: FlowGraph, id: string | null | undefined): FlowNode | undefined {
  if (!id) return undefined;
  return graph.nodes.find((n) => n.id === id);
}

export function getTriggerNode(graph: FlowGraph): TriggerNode | undefined {
  return graph.nodes.find((n): n is TriggerNode => n.type === "trigger");
}

/** The node an output handle leads to, if it is connected. */
export function nextNodeId(graph: FlowGraph, fromId: string, handle: string): string | null {
  const edge = graph.edges.find((e) => e.from === fromId && e.fromHandle === handle);
  return edge && getNode(graph, edge.to) ? edge.to : null;
}

/** Output handles a node offers, in display order. */
export function outputHandles(node: FlowNode): { handle: string; label: string }[] {
  switch (node.type) {
    case "trigger":
    case "action":
    case "delay":
      return [{ handle: "next", label: "Next step" }];
    case "collect":
      return [{ handle: "next", label: "After a valid answer" }];
    case "condition":
      return [
        { handle: "yes", label: "Yes" },
        { handle: "no", label: "No" },
      ];
    case "randomizer":
      return [
        { handle: "a", label: `A · ${node.data.splitA}%` },
        { handle: "b", label: `B · ${100 - node.data.splitA}%` },
      ];
    case "message":
      return [
        ...node.data.buttons
          .filter((b) => b.kind === "next")
          .map((b) => ({ handle: `btn:${b.id}`, label: b.title || "Button" })),
        { handle: "next", label: "Then (no tap needed)" },
      ];
  }
}

// ─── Trigger matching ───────────────────────────────────────────────────────

function keywordHit(text: string, keywords: string[], anyKeyword: boolean) {
  if (anyKeyword) return { matched: true, keyword: null as string | null };
  if (keywords.length === 0) return { matched: false, keyword: null };
  const result = matchKeywords(text, keywords, true);
  return { matched: result.matched, keyword: result.matchedKeyword ?? null };
}

/** The comment trigger in a graph that fires for this comment, if any. */
export function matchCommentTrigger(
  graph: FlowGraph,
  comment: { text: string; mediaId: string; originalMediaId?: string }
): { trigger: CommentTrigger; keyword: string | null } | null {
  const triggerNode = getTriggerNode(graph);
  if (!triggerNode) return null;
  for (const trigger of triggerNode.data.triggers) {
    if (trigger.kind !== "comment") continue;
    const onPost =
      trigger.anyPost ||
      trigger.postIds.includes(comment.mediaId) ||
      (comment.originalMediaId ? trigger.postIds.includes(comment.originalMediaId) : false);
    if (!onPost) continue;
    const hit = keywordHit(comment.text, trigger.keywords, trigger.anyKeyword);
    if (hit.matched) return { trigger, keyword: hit.keyword };
  }
  return null;
}

/** The DM trigger in a graph that fires for this message, if any. */
export function matchDmTrigger(
  graph: FlowGraph,
  messageText: string
): { trigger: DmTrigger; keyword: string | null } | null {
  const triggerNode = getTriggerNode(graph);
  if (!triggerNode) return null;
  for (const trigger of triggerNode.data.triggers) {
    if (trigger.kind !== "dm") continue;
    const hit = keywordHit(messageText, trigger.keywords, trigger.anyKeyword);
    if (hit.matched) return { trigger, keyword: hit.keyword };
  }
  return null;
}

// ─── Button payloads ────────────────────────────────────────────────────────

const PAYLOAD_PREFIX = "flow:";

export function encodeButtonPayload(runId: string, nodeId: string, buttonId: string) {
  return `${PAYLOAD_PREFIX}${runId}:${nodeId}:${buttonId}`;
}

export function isFlowPayload(payload: string) {
  return payload.startsWith(PAYLOAD_PREFIX);
}

export function decodeButtonPayload(
  payload: string
): { runId: string; nodeId: string; buttonId: string } | null {
  if (!isFlowPayload(payload)) return null;
  const parts = payload.slice(PAYLOAD_PREFIX.length).split(":");
  if (parts.length !== 3 || parts.some((p) => !p)) return null;
  const [runId, nodeId, buttonId] = parts;
  return { runId, nodeId, buttonId };
}

// ─── Answers ────────────────────────────────────────────────────────────────

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function normalizeEmail(input: string): string | null {
  const value = input.trim().toLowerCase();
  return EMAIL_RE.test(value) && value.length <= 254 ? value : null;
}

/** Digits with an optional leading +, 7 to 15 digits (E.164 range). */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  if (!/^[+\d][\d\s().-]*$/.test(trimmed)) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return (trimmed.startsWith("+") ? "+" : "") + digits;
}

// ─── Text ───────────────────────────────────────────────────────────────────

/** Fill {username}, {first_name}, {email}, {phone} and custom {field} placeholders. */
export function renderText(
  template: string,
  contact: {
    username?: string | null;
    name?: string | null;
    email?: string | null;
    phone?: string | null;
    fields?: Record<string, string>;
  }
): string {
  const firstName = contact.name?.trim().split(/\s+/)[0] || contact.username || "";
  const values: Record<string, string> = {
    ...(contact.fields ?? {}),
    username: contact.username ?? "",
    first_name: firstName,
    email: contact.email ?? "",
    phone: contact.phone ?? "",
  };
  return template.replace(/\{([a-z0-9_]+)\}/gi, (match, key: string) =>
    key in values ? values[key] : match
  );
}

// ─── Publish checks ─────────────────────────────────────────────────────────

export type GraphIssue = { nodeId?: string; level: "error" | "warning"; message: string };

/** Problems that stop a flow from going live (errors) or are worth a look (warnings). */
export function checkGraph(graph: FlowGraph): GraphIssue[] {
  const issues: GraphIssue[] = [];
  const triggers = graph.nodes.filter((n) => n.type === "trigger");
  if (triggers.length !== 1) {
    issues.push({ level: "error", message: "A flow needs exactly one trigger." });
    return issues;
  }
  const trigger = triggers[0] as TriggerNode;
  if (trigger.data.triggers.length === 0) {
    issues.push({ nodeId: trigger.id, level: "error", message: "Add at least one trigger." });
  }
  for (const t of trigger.data.triggers) {
    if (!t.anyKeyword && t.keywords.length === 0) {
      issues.push({
        nodeId: trigger.id,
        level: "error",
        message: "Add a keyword, or choose any comment / any message.",
      });
    }
    if (t.kind === "comment" && !t.anyPost && t.postIds.length === 0) {
      issues.push({ nodeId: trigger.id, level: "error", message: "Pick a post or reel, or choose any post." });
    }
  }
  if (!nextNodeId(graph, trigger.id, "next")) {
    issues.push({ nodeId: trigger.id, level: "error", message: "Connect the trigger to a first step." });
  }

  for (const n of graph.nodes) {
    if (n.type === "message") {
      if (!n.data.text.trim()) {
        issues.push({ nodeId: n.id, level: "error", message: "A message is empty." });
      }
      for (const b of n.data.buttons) {
        if (!b.title.trim()) {
          issues.push({ nodeId: n.id, level: "error", message: "A button has no title." });
        }
        if (b.kind === "url" && !/^https?:\/\/\S+$/i.test(b.url ?? "")) {
          issues.push({ nodeId: n.id, level: "error", message: `Button "${b.title}" needs a full link (https://…).` });
        }
      }
    }
    if (n.type === "collect" && !n.data.prompt.trim()) {
      issues.push({ nodeId: n.id, level: "error", message: "The question is empty." });
    }
    if (n.type === "condition" && n.data.check === "has_tag" && !n.data.tag?.trim()) {
      issues.push({ nodeId: n.id, level: "error", message: "Choose which tag to check." });
    }
  }

  // Instagram allows a comment's private reply and nothing more until the
  // person answers. A message sent straight after the first one would fail.
  const first = getNode(graph, nextNodeId(graph, trigger.id, "next"));
  const commentStart = trigger.data.triggers.some((t) => t.kind === "comment");
  if (commentStart && first?.type === "message") {
    const hasTapButton = first.data.buttons.some((b) => b.kind === "next");
    const thenId = nextNodeId(graph, first.id, "next");
    if (!hasTapButton && thenId) {
      issues.push({
        nodeId: first.id,
        level: "warning",
        message:
          "Instagram only lets you send one message to a commenter until they reply. Add a button to this first message so the flow can continue when they tap it.",
      });
    }
  }
  return issues;
}
