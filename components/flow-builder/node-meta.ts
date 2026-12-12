import type { FlowNode, FlowNodeType } from "@/lib/flows/types";

/** Short random id, safe inside button payloads and queue job ids. */
export function newId() {
  return Math.random().toString(36).slice(2, 10);
}

export const NODE_META: Record<
  FlowNodeType,
  { title: string; dot: string; header: string; description: string }
> = {
  trigger: { title: "When…", dot: "bg-accent", header: "bg-accent/10 text-accent", description: "What starts the flow" },
  message: { title: "Instagram message", dot: "bg-sky-500", header: "bg-sky-500/10 text-sky-700", description: "Text with up to 3 buttons" },
  condition: { title: "Condition", dot: "bg-violet-500", header: "bg-violet-500/10 text-violet-700", description: "Follows you, has a tag, has an email…" },
  action: { title: "Actions", dot: "bg-emerald-500", header: "bg-emerald-500/10 text-emerald-700", description: "Add or remove tags" },
  delay: { title: "Smart delay", dot: "bg-amber-500", header: "bg-amber-500/10 text-amber-700", description: "Wait before the next step" },
  collect: { title: "Collect info", dot: "bg-pink-500", header: "bg-pink-500/10 text-pink-700", description: "Ask for email, phone or an answer" },
  randomizer: { title: "Randomizer", dot: "bg-zinc-500", header: "bg-zinc-500/10 text-zinc-700", description: "Split people A/B" },
};

/** Step types offered by "+ Next step". */
export const ADDABLE: Exclude<FlowNodeType, "trigger">[] = [
  "message",
  "condition",
  "action",
  "delay",
  "collect",
  "randomizer",
];

export function makeNode(type: Exclude<FlowNodeType, "trigger">, x: number, y: number): FlowNode {
  const id = newId();
  const position = { x, y };
  switch (type) {
    case "message":
      return { id, type, position, data: { text: "", buttons: [] } };
    case "condition":
      return { id, type, position, data: { check: "follows", unknownAs: "no" } };
    case "action":
      return { id, type, position, data: { addTags: [], removeTags: [] } };
    case "delay":
      return { id, type, position, data: { minutes: 60 } };
    case "collect":
      return {
        id,
        type,
        position,
        data: {
          field: "email",
          prompt: "What's the best email for you?",
          retryText: "Hmm, that doesn't look like an email. Could you send it again?",
        },
      };
    case "randomizer":
      return { id, type, position, data: { splitA: 50 } };
  }
}

/** One-line summary shown on the card. */
export function nodeSummary(node: FlowNode): string {
  switch (node.type) {
    case "trigger": {
      const t = node.data.triggers[0];
      if (!t) return "No trigger set";
      const words = t.anyKeyword ? "any word" : t.keywords.length ? t.keywords.join(", ") : "no keyword yet";
      if (t.kind === "dm") return `User sends a DM with: ${words}`;
      const where = t.anyPost ? "any post or reel" : t.postIds.length ? `${t.postIds.length} selected post(s)` : "no post selected yet";
      return `User comments on ${where} with: ${words}`;
    }
    case "message":
      return node.data.text || "Empty message";
    case "condition":
      return node.data.check === "follows"
        ? "Follows your account?"
        : node.data.check === "has_tag"
          ? `Has tag “${node.data.tag || "…"}”?`
          : node.data.check === "has_email"
            ? "Has given their email?"
            : "Has given their phone?";
    case "action": {
      const parts = [
        ...node.data.addTags.map((t) => `+ ${t}`),
        ...node.data.removeTags.map((t) => `− ${t}`),
      ];
      return parts.length ? parts.join("  ") : "No actions yet";
    }
    case "delay":
      return node.data.minutes >= 60
        ? `Wait ${Math.floor(node.data.minutes / 60)} h${node.data.minutes % 60 ? ` ${node.data.minutes % 60} min` : ""}`
        : `Wait ${node.data.minutes} min`;
    case "collect":
      return node.data.prompt;
    case "randomizer":
      return `A ${node.data.splitA}% / B ${100 - node.data.splitA}%`;
  }
}
