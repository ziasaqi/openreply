import { describe, it, expect, beforeEach } from "vitest";
import {
  checkGraph,
  decodeButtonPayload,
  encodeButtonPayload,
  matchCommentTrigger,
  matchDmTrigger,
  normalizeEmail,
  normalizePhone,
  parseGraph,
  renderText,
} from "@/lib/flows/graph";
import {
  handleButtonTap,
  handleIncomingMessage,
  resumeStep,
  startFromComment,
  type FlowContact,
  type FlowDeps,
  type FlowRecord,
  type FlowRunRecord,
  type FlowStepJob,
  type SendButton,
  type Recipient,
} from "@/lib/flows/engine";
import type { FlowGraph } from "@/lib/flows/types";
import { templateGraph } from "@/lib/flows/templates";

// ─── The "alex" flow: comment → button → follow check → link / follow prompt ──

const P = { x: 0, y: 0 };
function followGateGraph(): FlowGraph {
  return {
    nodes: [
      {
        id: "t",
        type: "trigger",
        position: P,
        data: {
          triggers: [
            {
              kind: "comment",
              postIds: ["post1"],
              anyPost: false,
              keywords: ["link"],
              anyKeyword: false,
              publicReplies: ["Sent you a DM {username}!"],
            },
          ],
        },
      },
      {
        id: "m1",
        type: "message",
        position: P,
        data: {
          text: "Hey {username}! Tap below and I'll send it",
          buttons: [{ id: "b1", title: "Send me the link", kind: "next" }],
        },
      },
      { id: "c", type: "condition", position: P, data: { check: "follows" } },
      {
        id: "m2",
        type: "message",
        position: P,
        data: {
          text: "Here you go",
          buttons: [{ id: "u", title: "Open", kind: "url", url: "https://example.com" }],
        },
      },
      {
        id: "m3",
        type: "message",
        position: P,
        data: {
          text: "Follow me first, then tap",
          buttons: [{ id: "b2", title: "I'm following", kind: "next" }],
        },
      },
    ],
    edges: [
      { id: "e1", from: "t", fromHandle: "next", to: "m1" },
      { id: "e2", from: "m1", fromHandle: "btn:b1", to: "c" },
      { id: "e3", from: "c", fromHandle: "yes", to: "m2" },
      { id: "e4", from: "c", fromHandle: "no", to: "m3" },
      { id: "e5", from: "m3", fromHandle: "btn:b2", to: "c" },
    ],
  };
}

// ─── In-memory fakes ─────────────────────────────────────────────────────────

type Sent = { recipient: Recipient; text: string; buttons: SendButton[] };

function makeWorld(graph: FlowGraph) {
  const flow: FlowRecord = { id: "f1", workspaceId: "w", instagramAccountId: "acc", live: true, graph };
  const contacts = new Map<string, FlowContact>();
  const runs = new Map<string, FlowRunRecord>();
  const events: { type: string; nodeId?: string | null; detail?: string | null }[] = [];
  const sent: Sent[] = [];
  const publicReplies: string[] = [];
  const scheduled: { job: FlowStepJob; delayMs: number }[] = [];
  const follow = { value: false as boolean | null };
  let runSeq = 0;

  const contact: FlowContact = {
    id: "c1",
    igsid: "user1",
    username: "sam",
    name: null,
    email: null,
    phone: null,
    tags: [],
    fields: {},
    isFollower: null,
    automationPausedUntil: null,
  };
  contacts.set(contact.id, contact);

  const deps: FlowDeps = {
    now: () => new Date("2026-12-12T12:00:00Z"),
    random: () => 0,
    followRecheckDelaysMs: [20000, 40000],
    async schedule(job, delayMs) {
      scheduled.push({ job, delayMs });
    },
    messenger: {
      async send(input) {
        sent.push(input);
      },
      async publicReply({ text }) {
        publicReplies.push(text);
      },
      async followStatus() {
        return follow.value;
      },
    },
    store: {
      async getFlow(id) {
        return id === flow.id ? flow : null;
      },
      async getContact(id) {
        return contacts.get(id) ?? null;
      },
      async updateContact(id, patch) {
        const next = { ...contacts.get(id)!, ...patch } as FlowContact;
        contacts.set(id, next);
        return next;
      },
      async createRun(input) {
        for (const r of runs.values()) {
          if (r.flowId === input.flowId && (r as FlowRunRecord & { triggerRef: string }).triggerRef === input.triggerRef)
            return null;
        }
        const run = {
          id: `r${++runSeq}`,
          flowId: input.flowId,
          contactId: input.contactId,
          status: "ACTIVE" as const,
          currentNodeId: null,
          commentId: input.commentId,
          state: {},
          updatedAt: deps.now(),
          triggerRef: input.triggerRef,
        };
        runs.set(run.id, run);
        return run;
      },
      async getRun(id) {
        return runs.get(id) ?? null;
      },
      async updateRun(id, patch) {
        runs.set(id, { ...runs.get(id)!, ...patch, updatedAt: deps.now() });
      },
      async findRunAwaitingInput(contactId) {
        return [...runs.values()].find((r) => r.contactId === contactId && r.state.awaitingInput) ?? null;
      },
      async logEvent(e) {
        events.push(e);
      },
    },
  };

  return { flow, deps, contacts, runs, events, sent, publicReplies, scheduled, follow, contact };
}

function comment(world: ReturnType<typeof makeWorld>, text = "LINK please", commentId = "cm1") {
  return startFromComment(world.deps, {
    flows: [world.flow],
    contact: world.contacts.get("c1")!,
    commentId,
    commentText: text,
    mediaId: "post1",
  });
}

function tap(world: ReturnType<typeof makeWorld>, index: number, buttonId: string) {
  const button = world.sent[index].buttons.find(
    (b): b is Extract<SendButton, { type: "postback" }> =>
      b.type === "postback" && decodeButtonPayload(b.payload)?.buttonId === buttonId
  );
  if (!button) throw new Error(`no button ${buttonId} on message ${index}`);
  return handleButtonTap(world.deps, { payload: button.payload, senderIgsid: "user1" });
}

// ─── Graph helpers ───────────────────────────────────────────────────────────

describe("flow graph helpers", () => {
  it("accepts a valid graph and rejects junk", () => {
    expect(parseGraph(followGateGraph())).not.toBeNull();
    expect(parseGraph({ nodes: [{ id: "x", type: "bogus" }], edges: [] })).toBeNull();
    expect(parseGraph(null)).toBeNull();
  });

  it("matches comment triggers by post and keyword, including ad comments", () => {
    const g = followGateGraph();
    expect(matchCommentTrigger(g, { text: "link pls", mediaId: "post1" })?.keyword).toBe("link");
    expect(matchCommentTrigger(g, { text: "link pls", mediaId: "other" })).toBeNull();
    expect(matchCommentTrigger(g, { text: "hello", mediaId: "post1" })).toBeNull();
    expect(
      matchCommentTrigger(g, { text: "LINK", mediaId: "ad-media", originalMediaId: "post1" })
    ).not.toBeNull();
  });

  it("matches DM triggers", () => {
    const g: FlowGraph = {
      nodes: [
        {
          id: "t",
          type: "trigger",
          position: P,
          data: { triggers: [{ kind: "dm", keywords: ["guide"], anyKeyword: false }] },
        },
      ],
      edges: [],
    };
    expect(matchDmTrigger(g, "can I get the guide?")).not.toBeNull();
    expect(matchDmTrigger(g, "hi")).toBeNull();
  });

  it("round-trips button payloads", () => {
    const payload = encodeButtonPayload("run1", "m1", "b1");
    expect(decodeButtonPayload(payload)).toEqual({ runId: "run1", nodeId: "m1", buttonId: "b1" });
    expect(decodeButtonPayload("reveal:abc")).toBeNull();
    expect(decodeButtonPayload("flow:a:b")).toBeNull();
  });

  it("checks email and phone answers", () => {
    expect(normalizeEmail("  Sam@Example.COM ")).toBe("sam@example.com");
    expect(normalizeEmail("not an email")).toBeNull();
    expect(normalizePhone("+46 70-123 45 67")).toBe("+46701234567");
    expect(normalizePhone("12")).toBeNull();
    expect(normalizePhone("call me")).toBeNull();
  });

  it("fills placeholders and leaves unknown ones", () => {
    expect(renderText("Hi {first_name} / {username} {nope}", { username: "sam", name: "Sam Lee" })).toBe(
      "Hi Sam / sam {nope}"
    );
  });

  it("passes the follow-gate flow and flags common mistakes", () => {
    expect(checkGraph(followGateGraph()).filter((i) => i.level === "error")).toEqual([]);

    const broken = followGateGraph();
    broken.edges = broken.edges.filter((e) => e.from !== "t");
    expect(checkGraph(broken).some((i) => i.message.includes("Connect the trigger"))).toBe(true);

    const noButton = followGateGraph();
    (noButton.nodes[1] as { data: { buttons: unknown[] } }).data.buttons = [];
    noButton.edges.push({ id: "x", from: "m1", fromHandle: "next", to: "m2" });
    expect(checkGraph(noButton).some((i) => i.level === "warning")).toBe(true);
  });
});

// ─── Engine ─────────────────────────────────────────────────────────────────

describe("flow engine: follow gate", () => {
  let world: ReturnType<typeof makeWorld>;
  beforeEach(() => {
    world = makeWorld(followGateGraph());
  });

  it("replies publicly and sends the first message as the comment's private reply", async () => {
    expect(await comment(world)).toBe("f1");
    expect(world.publicReplies).toEqual(["Sent you a DM sam!"]);
    expect(world.sent).toHaveLength(1);
    expect(world.sent[0].recipient).toEqual({ commentId: "cm1" });
    expect(world.sent[0].text).toBe("Hey sam! Tap below and I'll send it");
    expect(world.sent[0].buttons[0].type).toBe("postback");
    expect([...world.runs.values()][0].status).toBe("WAITING");
  });

  it("sends the DM before the public reply, so the DM arrives first", async () => {
    const order: string[] = [];
    const send = world.deps.messenger.send;
    const reply = world.deps.messenger.publicReply;
    world.deps.messenger.send = async (i) => (order.push("dm"), send(i));
    world.deps.messenger.publicReply = async (i) => (order.push("public"), reply(i));
    await comment(world);
    expect(order).toEqual(["dm", "public"]);
  });

  it("ignores comments that don't match and never starts the same comment twice", async () => {
    expect(await comment(world, "nice reel")).toBeNull();
    await comment(world);
    await comment(world);
    expect(world.runs.size).toBe(1);
    expect(world.sent).toHaveLength(1);
  });

  it("sends the link straight away to someone who already follows", async () => {
    await comment(world);
    world.follow.value = true;
    await tap(world, 0, "b1");
    expect(world.sent[1].recipient).toEqual({ userId: "user1" });
    expect(world.sent[1].text).toBe("Here you go");
    expect(world.sent[1].buttons[0]).toEqual({ type: "url", title: "Open", url: "https://example.com" });
    expect(world.contacts.get("c1")!.isFollower).toBe(true);
    expect(world.events.some((e) => e.type === "FOLLOW_YES")).toBe(true);
  });

  it("asks a non-follower to follow, then re-checks after they say they did", async () => {
    await comment(world);
    world.follow.value = false;
    await tap(world, 0, "b1");
    expect(world.sent[1].text).toBe("Follow me first, then tap");

    // "I'm following" — Instagram still says no, so wait and look again.
    await tap(world, 1, "b2");
    expect(world.sent).toHaveLength(2);
    expect(world.scheduled).toEqual([
      { job: { runId: "r1", nodeId: "c", mode: "recheck", attempt: 1 }, delayMs: 20000 },
    ]);

    // 20 s later the follow shows up.
    world.follow.value = true;
    await resumeStep(world.deps, world.scheduled[0].job);
    expect(world.sent[2].text).toBe("Here you go");
  });

  it("prompts again once every re-check still says no", async () => {
    await comment(world);
    world.follow.value = false;
    await tap(world, 0, "b1");
    await tap(world, 1, "b2");
    await resumeStep(world.deps, world.scheduled[0].job);
    expect(world.scheduled[1]).toEqual({
      job: { runId: "r1", nodeId: "c", mode: "recheck", attempt: 2 },
      delayMs: 40000,
    });
    await resumeStep(world.deps, world.scheduled[1].job);
    expect(world.sent[2].text).toBe("Follow me first, then tap");
    expect(world.events.filter((e) => e.type === "FOLLOW_NO")).toHaveLength(2);
  });

  it("treats an unknown follow status as no by default (strict)", async () => {
    await comment(world);
    world.follow.value = null;
    await tap(world, 0, "b1");
    expect(world.sent[1].text).toBe("Follow me first, then tap");
    expect(world.scheduled).toHaveLength(0);
  });

  it("ignores a tap from someone else and taps on flows that are switched off", async () => {
    await comment(world);
    const payload = (world.sent[0].buttons[0] as { payload: string }).payload;
    await handleButtonTap(world.deps, { payload, senderIgsid: "intruder" });
    expect(world.sent).toHaveLength(1);
    world.flow.live = false;
    await handleButtonTap(world.deps, { payload, senderIgsid: "user1" });
    expect(world.sent).toHaveLength(1);
  });

  it("leaves paused contacts alone (live chat takeover)", async () => {
    world.contacts.set("c1", { ...world.contact, automationPausedUntil: new Date("2026-12-13T00:00:00Z") });
    expect(await comment(world)).toBeNull();
    expect(world.sent).toHaveLength(0);
  });

  it("keeps the private reply unused when the send fails", async () => {
    world.deps.messenger.send = async () => {
      throw new Error("Meta said no");
    };
    await comment(world);
    const run = [...world.runs.values()][0];
    expect(run.status).toBe("FAILED");
    expect(run.state.privateReplyUsed).toBeFalsy();
    expect(world.events.some((e) => e.type === "FAILED" && e.detail === "Meta said no")).toBe(true);
  });
});

describe("flow engine: other steps", () => {
  function dmGraph(steps: FlowGraph["nodes"], edges: FlowGraph["edges"]): FlowGraph {
    return {
      nodes: [
        {
          id: "t",
          type: "trigger",
          position: P,
          data: { triggers: [{ kind: "dm", keywords: ["guide"], anyKeyword: false }] },
        },
        ...steps,
      ],
      edges,
    };
  }

  function dm(world: ReturnType<typeof makeWorld>, text: string, id = "mid1") {
    return handleIncomingMessage(world.deps, {
      flows: [world.flow],
      contact: world.contacts.get("c1")!,
      messageId: id,
      text,
    });
  }

  it("collects an email, retries on a bad answer, then continues", async () => {
    const world = makeWorld(
      dmGraph(
        [
          {
            id: "q",
            type: "collect",
            position: P,
            data: { field: "email", prompt: "What's your email?", retryText: "That doesn't look right" },
          },
          { id: "thanks", type: "message", position: P, data: { text: "Thanks! Sent to {email}", buttons: [] } },
        ],
        [
          { id: "e1", from: "t", fromHandle: "next", to: "q" },
          { id: "e2", from: "q", fromHandle: "next", to: "thanks" },
        ]
      )
    );
    expect(await dm(world, "send me the guide")).toBe(true);
    expect(world.sent[0]).toMatchObject({ recipient: { userId: "user1" }, text: "What's your email?" });

    expect(await dm(world, "nope", "mid2")).toBe(true);
    expect(world.sent[1].text).toBe("That doesn't look right");

    expect(await dm(world, "Sam@Example.com", "mid3")).toBe(true);
    expect(world.contacts.get("c1")!.email).toBe("sam@example.com");
    expect(world.sent[2].text).toBe("Thanks! Sent to sam@example.com");
    expect(world.events.some((e) => e.type === "EMAIL")).toBe(true);
    expect([...world.runs.values()][0].status).toBe("DONE");
  });

  it("does nothing for a DM that matches no trigger", async () => {
    const world = makeWorld(dmGraph([], []));
    expect(await dm(world, "hello")).toBe(false);
  });

  it("schedules a delay and resumes after it", async () => {
    const world = makeWorld(
      dmGraph(
        [
          { id: "d", type: "delay", position: P, data: { minutes: 30 } },
          { id: "m", type: "message", position: P, data: { text: "Later!", buttons: [] } },
        ],
        [
          { id: "e1", from: "t", fromHandle: "next", to: "d" },
          { id: "e2", from: "d", fromHandle: "next", to: "m" },
        ]
      )
    );
    await dm(world, "guide");
    expect(world.sent).toHaveLength(0);
    expect(world.scheduled).toEqual([{ job: { runId: "r1", nodeId: "m", mode: "run" }, delayMs: 30 * 60_000 }]);
    await resumeStep(world.deps, world.scheduled[0].job);
    expect(world.sent[0].text).toBe("Later!");
  });

  it("tags contacts and branches on tags and the randomizer", async () => {
    const world = makeWorld(
      dmGraph(
        [
          { id: "a", type: "action", position: P, data: { addTags: ["lead"], removeTags: [] } },
          { id: "c", type: "condition", position: P, data: { check: "has_tag", tag: "lead" } },
          { id: "r", type: "randomizer", position: P, data: { splitA: 50 } },
          { id: "ya", type: "message", position: P, data: { text: "A", buttons: [] } },
          { id: "yb", type: "message", position: P, data: { text: "B", buttons: [] } },
        ],
        [
          { id: "e1", from: "t", fromHandle: "next", to: "a" },
          { id: "e2", from: "a", fromHandle: "next", to: "c" },
          { id: "e3", from: "c", fromHandle: "yes", to: "r" },
          { id: "e4", from: "r", fromHandle: "a", to: "ya" },
          { id: "e5", from: "r", fromHandle: "b", to: "yb" },
        ]
      )
    );
    await dm(world, "guide");
    expect(world.contacts.get("c1")!.tags).toEqual(["lead"]);
    expect(world.sent.map((s) => s.text)).toEqual(["A"]); // random() is 0 → branch A
  });

  it("stops a loop that never waits", async () => {
    const world = makeWorld(
      dmGraph(
        [{ id: "a", type: "action", position: P, data: { addTags: ["x"], removeTags: [] } }],
        [
          { id: "e1", from: "t", fromHandle: "next", to: "a" },
          { id: "e2", from: "a", fromHandle: "next", to: "a" },
        ]
      )
    );
    await dm(world, "guide");
    expect([...world.runs.values()][0].status).toBe("FAILED");
    expect(world.events.some((e) => e.detail?.includes("loop"))).toBe(true);
  });
});

describe("flow engine: follow-gate template with a 'not following' message", () => {
  function templateWorld() {
    const graph = templateGraph("follow-gate");
    const trigger = graph.nodes[0];
    if (trigger.type === "trigger" && trigger.data.triggers[0].kind === "comment") {
      trigger.data.triggers[0].postIds = ["post1"];
    }
    for (const n of graph.nodes) {
      if (n.type === "message") for (const b of n.data.buttons) if (b.kind === "url") b.url = "https://example.com";
    }
    return makeWorld(graph);
  }
  const notFollowing = (t: string) => t.startsWith("Hmm, it looks like you're not following");

  it("passes the publish checks as shipped (once a post and link are set)", () => {
    const world = templateWorld();
    expect(checkGraph(world.flow.graph).filter((i) => i.level === "error")).toEqual([]);
  });

  it("someone who taps “I'm following” without following gets the custom message, never the link", async () => {
    const world = templateWorld();
    await comment(world);
    world.follow.value = false;
    await tap(world, 0, "send");
    expect(world.sent[1].text).toMatch(/^Almost there/);

    await tap(world, 1, "following"); // lies
    expect(world.scheduled[0]).toMatchObject({ job: { nodeId: "follows-again", mode: "recheck", attempt: 1 } });
    await resumeStep(world.deps, world.scheduled[0].job);
    await resumeStep(world.deps, world.scheduled[1].job);
    expect(notFollowing(world.sent[2].text)).toBe(true);

    await tap(world, 2, "following-now"); // lies again
    for (let i = 2; i < world.scheduled.length; i++) await resumeStep(world.deps, world.scheduled[i].job);
    expect(world.scheduled).toHaveLength(4); // both re-checks ran again
    expect(notFollowing(world.sent[3].text)).toBe(true);
    expect(world.sent.some((s) => s.text.startsWith("Here you go"))).toBe(false);
  });

  it("someone who really followed gets the link once Instagram catches up", async () => {
    const world = templateWorld();
    await comment(world);
    world.follow.value = false;
    await tap(world, 0, "send");
    await tap(world, 1, "following");
    world.follow.value = true; // shows up 20 s later
    await resumeStep(world.deps, world.scheduled[0].job);
    expect(world.sent[2].text).toMatch(/^Here you go/);
    expect(world.sent.some((s) => notFollowing(s.text))).toBe(false);
  });

  it("a follower gets the link on the first tap, with no waiting", async () => {
    const world = templateWorld();
    await comment(world);
    world.follow.value = true;
    await tap(world, 0, "send");
    expect(world.sent[1].text).toMatch(/^Here you go/);
    expect(world.scheduled).toHaveLength(0);
  });
});
