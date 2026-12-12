/**
 * Flow engine — walks a person through a published flow, one step at a time.
 *
 * Everything outside the engine (database, Instagram, the queue) comes in
 * through FlowDeps, so the runtime binds it to Prisma/Meta and the tests bind
 * it to in-memory fakes.
 *
 * Instagram rules the engine follows:
 * - A comment gets exactly one private reply. The run's first message uses it;
 *   later messages go to the person's DMs, which only works once they have
 *   replied or tapped a button (that is why flows wait on buttons).
 * - `is_user_follow_business` is only answered after the person has tapped a
 *   button, and a brand-new follow takes ~20–70 s to show. A "no" on a repeat
 *   tap (they say they now follow) is re-checked after a delay first.
 */

import {
  decodeButtonPayload,
  encodeButtonPayload,
  getNode,
  matchCommentTrigger,
  matchDmTrigger,
  nextNodeId,
  normalizeEmail,
  normalizePhone,
  renderText,
} from "./graph";
import type { FlowGraph, FlowNode, MessageNode, RunState } from "./types";

// ─── Ports ──────────────────────────────────────────────────────────────────

export type FlowRecord = {
  id: string;
  workspaceId: string;
  instagramAccountId: string;
  live: boolean;
  graph: FlowGraph;
};

export type FlowContact = {
  id: string;
  igsid: string;
  username: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
  tags: string[];
  fields: Record<string, string>;
  isFollower: boolean | null;
  automationPausedUntil: Date | null;
};

export type FlowRunRecord = {
  id: string;
  flowId: string;
  contactId: string;
  status: "ACTIVE" | "WAITING" | "DONE" | "FAILED";
  currentNodeId: string | null;
  commentId: string | null;
  state: RunState;
  updatedAt: Date;
};

export type ContactPatch = Partial<
  Pick<FlowContact, "email" | "phone" | "tags" | "fields" | "isFollower">
> & { followCheckedAt?: Date };

export type RunPatch = Partial<Pick<FlowRunRecord, "status" | "currentNodeId" | "state">>;

export interface FlowStore {
  getFlow(flowId: string): Promise<FlowRecord | null>;
  getContact(contactId: string): Promise<FlowContact | null>;
  updateContact(contactId: string, patch: ContactPatch): Promise<FlowContact>;
  /** Null when a run for this flow and trigger already exists. */
  createRun(input: {
    flowId: string;
    contactId: string;
    triggerRef: string;
    commentId: string | null;
  }): Promise<FlowRunRecord | null>;
  getRun(runId: string): Promise<FlowRunRecord | null>;
  updateRun(runId: string, patch: RunPatch): Promise<void>;
  /** The contact's most recent run that is waiting for a typed answer. */
  findRunAwaitingInput(contactId: string): Promise<FlowRunRecord | null>;
  logEvent(event: {
    flowId: string;
    nodeId?: string | null;
    contactId?: string | null;
    type: string;
    detail?: string | null;
  }): Promise<void>;
}

export type SendButton =
  | { type: "postback"; title: string; payload: string }
  | { type: "url"; title: string; url: string };

export type Recipient = { userId: string } | { commentId: string; postId?: string };

export interface FlowMessenger {
  send(input: { recipient: Recipient; text: string; buttons: SendButton[] }): Promise<void>;
  publicReply(input: { commentId: string; postId?: string; text: string }): Promise<void>;
  /** true / false, or null when Instagram won't say. */
  followStatus(userId: string): Promise<boolean | null>;
}

export type FlowStepJob = {
  runId: string;
  nodeId: string;
  /** "run": execute nodeId. "recheck": evaluate the follow check at nodeId again. */
  mode: "run" | "recheck";
  attempt?: number;
};

export interface FlowDeps {
  store: FlowStore;
  messenger: FlowMessenger;
  schedule(job: FlowStepJob, delayMs: number): Promise<void>;
  now(): Date;
  random(): number;
  /** Delays before re-checking a "no" follow answer, in ms. */
  followRecheckDelaysMs: number[];
}

const MAX_STEPS_PER_PASS = 40;
const INPUT_TIMEOUT_MS = 24 * 60 * 60 * 1000;

// ─── Entry points ───────────────────────────────────────────────────────────

function isPaused(contact: FlowContact, now: Date) {
  return Boolean(contact.automationPausedUntil && contact.automationPausedUntil > now);
}

/**
 * A comment came in. Starts the first live flow whose comment trigger matches.
 * Returns the flow id it started, or null.
 */
export async function startFromComment(
  deps: FlowDeps,
  input: {
    flows: FlowRecord[];
    contact: FlowContact;
    commentId: string;
    commentText: string;
    mediaId: string;
    originalMediaId?: string;
  }
): Promise<string | null> {
  if (isPaused(input.contact, deps.now())) return null;
  for (const flow of input.flows) {
    if (!flow.live) continue;
    const match = matchCommentTrigger(flow.graph, {
      text: input.commentText,
      mediaId: input.mediaId,
      originalMediaId: input.originalMediaId,
    });
    if (!match) continue;

    const run = await deps.store.createRun({
      flowId: flow.id,
      contactId: input.contact.id,
      triggerRef: `comment:${input.commentId}`,
      commentId: input.commentId,
    });
    // Already started by an earlier delivery of the same comment.
    if (!run) return flow.id;

    await deps.store.logEvent({
      flowId: flow.id,
      contactId: input.contact.id,
      type: "STARTED",
      detail: match.keyword,
    });

    const triggerId = flow.graph.nodes.find((n) => n.type === "trigger")?.id;
    const first = triggerId ? nextNodeId(flow.graph, triggerId, "next") : null;
    await executeFrom(deps, flow, run, input.contact, first, {});

    // The public reply goes out after the DM, so the DM arrives first.
    if (match.trigger.publicReplies.length > 0) {
      const pool = match.trigger.publicReplies.filter((r) => r.trim());
      if (pool.length > 0) {
        const chosen = pool[Math.floor(deps.random() * pool.length)];
        try {
          await deps.messenger.publicReply({
            commentId: input.commentId,
            postId: input.mediaId,
            text: renderText(chosen, input.contact),
          });
        } catch (error) {
          await deps.store.logEvent({
            flowId: flow.id,
            contactId: input.contact.id,
            type: "FAILED",
            detail: `Public reply: ${errorText(error)}`,
          });
        }
      }
    }

    return flow.id;
  }
  return null;
}

/**
 * A DM came in. First it answers a question the person was asked (collect
 * step); otherwise it starts the first live flow whose DM trigger matches.
 * Returns true when a flow handled the message.
 */
export async function handleIncomingMessage(
  deps: FlowDeps,
  input: { flows: FlowRecord[]; contact: FlowContact; messageId: string; text: string }
): Promise<boolean> {
  if (isPaused(input.contact, deps.now())) return false;

  if (await answerPendingQuestion(deps, input.contact, input.text)) return true;

  for (const flow of input.flows) {
    if (!flow.live) continue;
    const match = matchDmTrigger(flow.graph, input.text);
    if (!match) continue;
    const run = await deps.store.createRun({
      flowId: flow.id,
      contactId: input.contact.id,
      triggerRef: `message:${input.messageId}`,
      commentId: null,
    });
    if (!run) return true;
    await deps.store.logEvent({
      flowId: flow.id,
      contactId: input.contact.id,
      type: "STARTED",
      detail: match.keyword,
    });
    const triggerId = flow.graph.nodes.find((n) => n.type === "trigger")?.id;
    const first = triggerId ? nextNodeId(flow.graph, triggerId, "next") : null;
    await executeFrom(deps, flow, run, input.contact, first, {});
    return true;
  }
  return false;
}

/** A button in a flow message was tapped. Returns true if it was a flow button. */
export async function handleButtonTap(
  deps: FlowDeps,
  input: { payload: string; senderIgsid: string }
): Promise<boolean> {
  const decoded = decodeButtonPayload(input.payload);
  if (!decoded) return false;

  const run = await deps.store.getRun(decoded.runId);
  if (!run) return true;
  const flow = await deps.store.getFlow(run.flowId);
  const contact = await deps.store.getContact(run.contactId);
  if (!flow || !flow.live || !contact || contact.igsid !== input.senderIgsid) return true;
  if (isPaused(contact, deps.now())) return true;

  await deps.store.logEvent({
    flowId: flow.id,
    nodeId: decoded.nodeId,
    contactId: contact.id,
    type: "CLICKED",
    detail: decoded.buttonId,
  });

  const target = nextNodeId(flow.graph, decoded.nodeId, `btn:${decoded.buttonId}`);
  const state: RunState = { ...run.state, awaitingInput: undefined };
  await executeFrom(deps, flow, { ...run, state }, contact, target, { fromButton: true });
  return true;
}

/** A delayed step (delay node or follow re-check) is due. */
export async function resumeStep(deps: FlowDeps, job: FlowStepJob): Promise<void> {
  const run = await deps.store.getRun(job.runId);
  if (!run || run.status === "DONE" || run.status === "FAILED") return;
  const flow = await deps.store.getFlow(run.flowId);
  const contact = await deps.store.getContact(run.contactId);
  if (!flow || !flow.live || !contact) return;
  if (isPaused(contact, deps.now())) return;

  if (job.mode === "recheck") {
    await executeFrom(deps, flow, run, contact, job.nodeId, {
      fromButton: true,
      recheckAttempt: job.attempt ?? 1,
      skipVisitCount: true,
    });
    return;
  }
  await executeFrom(deps, flow, run, contact, job.nodeId, {});
}

// ─── Execution ──────────────────────────────────────────────────────────────

type ExecOptions = {
  /** The step was reached by a button tap (the person is in the chat). */
  fromButton?: boolean;
  /** This pass is a delayed follow re-check; number of re-checks so far. */
  recheckAttempt?: number;
  /** Don't count this as a new visit (a re-check of the same visit). */
  skipVisitCount?: boolean;
};

function errorText(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

async function finish(deps: FlowDeps, run: FlowRunRecord, state: RunState, status: "DONE" | "FAILED") {
  await deps.store.updateRun(run.id, { status, currentNodeId: null, state });
}

async function executeFrom(
  deps: FlowDeps,
  flow: FlowRecord,
  run: FlowRunRecord,
  contactIn: FlowContact,
  startId: string | null,
  options: ExecOptions
): Promise<void> {
  let contact = contactIn;
  const state: RunState = { ...run.state, visits: { ...(run.state.visits ?? {}) } };
  let nodeId = startId;
  let opts = options;

  for (let step = 0; step < MAX_STEPS_PER_PASS; step++) {
    const node: FlowNode | undefined = getNode(flow.graph, nodeId);
    if (!node) {
      await finish(deps, run, state, "DONE");
      return;
    }
    if (!opts.skipVisitCount) {
      state.visits![node.id] = (state.visits![node.id] ?? 0) + 1;
    }

    let next: string | null = null;

    switch (node.type) {
      case "trigger":
        next = nextNodeId(flow.graph, node.id, "next");
        break;

      case "message": {
        const sent = await sendMessageNode(deps, flow, run, contact, node, state);
        if (!sent) {
          await finish(deps, run, state, "FAILED");
          return;
        }
        if (node.data.buttons.some((b) => b.kind === "next")) {
          // Wait for a tap. "Then" still runs, e.g. a follow-up after a delay.
          const then = nextNodeId(flow.graph, node.id, "next");
          await deps.store.updateRun(run.id, { status: "WAITING", currentNodeId: node.id, state });
          if (then) {
            await deps.schedule({ runId: run.id, nodeId: then, mode: "run" }, 0);
          }
          return;
        }
        next = nextNodeId(flow.graph, node.id, "next");
        break;
      }

      case "condition": {
        let result: boolean;
        if (node.data.check === "follows") {
          const status = await deps.messenger.followStatus(contact.igsid);
          if (typeof status === "boolean") {
            contact = await deps.store.updateContact(contact.id, {
              isFollower: status,
              followCheckedAt: deps.now(),
            });
          }
          result = status === null ? node.data.unknownAs === "yes" : status;

          // They were told to follow, tapped "I'm following", and it still
          // reads "no": Instagram may not show the new follow yet. Look again
          // after a delay before answering "no". Works for a loop back to this
          // check and for a separate second check.
          const toldToFollow = Boolean(state.followSaidNo) || (state.visits![node.id] ?? 0) > 1;
          const rechecks = opts.recheckAttempt ?? 0;
          if (
            !result &&
            status !== null &&
            opts.fromButton &&
            toldToFollow &&
            rechecks < deps.followRecheckDelaysMs.length
          ) {
            await deps.store.updateRun(run.id, { status: "WAITING", currentNodeId: node.id, state });
            await deps.schedule(
              { runId: run.id, nodeId: node.id, mode: "recheck", attempt: rechecks + 1 },
              deps.followRecheckDelaysMs[rechecks]
            );
            return;
          }
          await deps.store.logEvent({
            flowId: flow.id,
            nodeId: node.id,
            contactId: contact.id,
            type: result ? "FOLLOW_YES" : "FOLLOW_NO",
            detail: status === null ? "unknown" : null,
          });
          if (!result) state.followSaidNo = true;
        } else if (node.data.check === "has_tag") {
          result = contact.tags.includes((node.data.tag ?? "").trim());
        } else if (node.data.check === "has_email") {
          result = Boolean(contact.email);
        } else {
          result = Boolean(contact.phone);
        }
        next = nextNodeId(flow.graph, node.id, result ? "yes" : "no");
        break;
      }

      case "action": {
        const tags = new Set(contact.tags);
        for (const t of node.data.addTags) tags.add(t.trim());
        for (const t of node.data.removeTags) tags.delete(t.trim());
        const fields = { ...contact.fields };
        for (const [key, value] of Object.entries(node.data.setFields ?? {})) {
          fields[key] = renderText(value, contact);
        }
        contact = await deps.store.updateContact(contact.id, { tags: [...tags], fields });
        next = nextNodeId(flow.graph, node.id, "next");
        break;
      }

      case "delay": {
        const after = nextNodeId(flow.graph, node.id, "next");
        if (!after) {
          await finish(deps, run, state, "DONE");
          return;
        }
        await deps.store.updateRun(run.id, { status: "WAITING", currentNodeId: node.id, state });
        await deps.schedule({ runId: run.id, nodeId: after, mode: "run" }, node.data.minutes * 60_000);
        return;
      }

      case "collect": {
        const ok = await sendText(deps, flow, run, contact, node.id, node.data.prompt, state);
        if (!ok) {
          await finish(deps, run, state, "FAILED");
          return;
        }
        state.awaitingInput = node.id;
        await deps.store.updateRun(run.id, { status: "WAITING", currentNodeId: node.id, state });
        return;
      }

      case "randomizer": {
        const branch = deps.random() * 100 < node.data.splitA ? "a" : "b";
        next = nextNodeId(flow.graph, node.id, branch);
        break;
      }
    }

    nodeId = next;
    opts = {};
  }

  // A loop with no wait in it (e.g. condition → action → same condition).
  await deps.store.logEvent({
    flowId: flow.id,
    contactId: contact.id,
    type: "FAILED",
    detail: "Stopped: too many steps without waiting (check for a loop)",
  });
  await finish(deps, run, state, "FAILED");
}

/** Where the next message goes: the comment's private reply first, then DMs. */
function recipientFor(run: FlowRunRecord, contact: FlowContact, state: RunState): Recipient {
  if (run.commentId && !state.privateReplyUsed) {
    state.privateReplyUsed = true;
    return { commentId: run.commentId };
  }
  return { userId: contact.igsid };
}

async function sendMessageNode(
  deps: FlowDeps,
  flow: FlowRecord,
  run: FlowRunRecord,
  contact: FlowContact,
  node: MessageNode,
  state: RunState
): Promise<boolean> {
  const buttons: SendButton[] = node.data.buttons.slice(0, 3).map((b) =>
    b.kind === "url"
      ? { type: "url", title: b.title.slice(0, 20), url: b.url ?? "" }
      : { type: "postback", title: b.title.slice(0, 20), payload: encodeButtonPayload(run.id, node.id, b.id) }
  );
  return deliver(deps, flow, run, contact, node.id, renderText(node.data.text, contact), buttons, state);
}

async function sendText(
  deps: FlowDeps,
  flow: FlowRecord,
  run: FlowRunRecord,
  contact: FlowContact,
  nodeId: string,
  text: string,
  state: RunState
) {
  return deliver(deps, flow, run, contact, nodeId, renderText(text, contact), [], state);
}

async function deliver(
  deps: FlowDeps,
  flow: FlowRecord,
  run: FlowRunRecord,
  contact: FlowContact,
  nodeId: string,
  text: string,
  buttons: SendButton[],
  state: RunState
): Promise<boolean> {
  const before = state.privateReplyUsed;
  const recipient = recipientFor(run, contact, state);
  try {
    await deps.messenger.send({ recipient, text, buttons });
    await deps.store.logEvent({ flowId: flow.id, nodeId, contactId: contact.id, type: "SENT" });
    return true;
  } catch (error) {
    state.privateReplyUsed = before;
    await deps.store.logEvent({
      flowId: flow.id,
      nodeId,
      contactId: contact.id,
      type: "FAILED",
      detail: errorText(error).slice(0, 500),
    });
    return false;
  }
}

/** Answer a collect step the person was asked. True when the message was used. */
async function answerPendingQuestion(deps: FlowDeps, contactIn: FlowContact, text: string): Promise<boolean> {
  const run = await deps.store.findRunAwaitingInput(contactIn.id);
  if (!run || !run.state.awaitingInput) return false;
  if (deps.now().getTime() - run.updatedAt.getTime() > INPUT_TIMEOUT_MS) {
    await finish(deps, run, { ...run.state, awaitingInput: undefined }, "DONE");
    return false;
  }
  const flow = await deps.store.getFlow(run.flowId);
  const node = flow ? getNode(flow.graph, run.state.awaitingInput) : undefined;
  if (!flow || !flow.live || !node || node.type !== "collect") return false;

  let contact = contactIn;
  const state: RunState = { ...run.state };
  let value: string | null;
  if (node.data.field === "email") value = normalizeEmail(text);
  else if (node.data.field === "phone") value = normalizePhone(text);
  else value = text.trim() ? text.trim().slice(0, 500) : null;

  if (!value) {
    await sendText(deps, flow, run, contact, node.id, node.data.retryText || node.data.prompt, state);
    await deps.store.updateRun(run.id, { state });
    return true;
  }

  if (node.data.field === "email") {
    contact = await deps.store.updateContact(contact.id, { email: value });
    await deps.store.logEvent({ flowId: flow.id, nodeId: node.id, contactId: contact.id, type: "EMAIL" });
  } else if (node.data.field === "phone") {
    contact = await deps.store.updateContact(contact.id, { phone: value });
    await deps.store.logEvent({ flowId: flow.id, nodeId: node.id, contactId: contact.id, type: "PHONE" });
  } else {
    const key = (node.data.fieldKey || "answer").trim();
    contact = await deps.store.updateContact(contact.id, { fields: { ...contact.fields, [key]: value } });
  }

  state.awaitingInput = undefined;
  await executeFrom(deps, flow, { ...run, state }, contact, nextNodeId(flow.graph, node.id, "next"), {
    fromButton: true,
  });
  return true;
}
