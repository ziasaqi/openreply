/**
 * Starting points for new automations, laid out left to right on the canvas.
 */

import type { FlowGraph } from "./types";

export type FlowTemplateId = "blank" | "follow-gate" | "comment-link" | "collect-email";

export const FLOW_TEMPLATES: { id: FlowTemplateId; name: string; description: string }[] = [
  {
    id: "follow-gate",
    name: "Comment → follow → link",
    description:
      "Someone comments a keyword, gets a DM with a button, and only receives the link once Instagram confirms they follow you. Anyone who taps “I'm following” without following gets a separate message.",
  },
  {
    id: "comment-link",
    name: "Comment → link",
    description: "Someone comments a keyword and gets your link in their DMs, plus a public reply.",
  },
  {
    id: "collect-email",
    name: "DM keyword → collect email",
    description: "Someone DMs a keyword, you ask for their email, save it, and send the freebie.",
  },
  { id: "blank", name: "Start from scratch", description: "Just a trigger. Build the rest yourself." },
];

export function templateGraph(id: FlowTemplateId): FlowGraph {
  const commentTrigger = {
    kind: "comment" as const,
    postIds: [],
    anyPost: false,
    keywords: ["LINK"],
    anyKeyword: false,
    publicReplies: ["Sent you a DM 📩", "Check your DMs!", "Just sent it over 🙌"],
  };

  switch (id) {
    case "follow-gate":
      return {
        nodes: [
          { id: "trigger", type: "trigger", position: { x: 40, y: 200 }, data: { triggers: [commentTrigger] } },
          {
            id: "opening",
            type: "message",
            position: { x: 400, y: 160 },
            data: {
              text: "Hey {first_name}! Thanks for the comment 🙌 Tap below and I'll send it over.",
              buttons: [{ id: "send", title: "Send me the link", kind: "next" }],
            },
          },
          {
            id: "follows",
            type: "condition",
            position: { x: 760, y: 200 },
            data: { check: "follows", unknownAs: "no" },
          },
          {
            id: "link",
            type: "message",
            position: { x: 1100, y: 60 },
            data: {
              text: "Here you go 👇",
              buttons: [{ id: "open", title: "Open link", kind: "url", url: "https://" }],
            },
          },
          {
            id: "ask-follow",
            type: "message",
            position: { x: 1100, y: 340 },
            data: {
              text: "Almost there! Follow my account first, then tap the button and I'll send it right away.",
              buttons: [{ id: "following", title: "I'm following ✅", kind: "next" }],
            },
          },
          {
            id: "follows-again",
            type: "condition",
            position: { x: 1460, y: 380 },
            data: { check: "follows", unknownAs: "no" },
          },
          {
            id: "not-following",
            type: "message",
            position: { x: 1820, y: 480 },
            data: {
              text: "Hmm, it looks like you're not following yet 👀 Follow my account, then tap below and the link is yours.",
              buttons: [{ id: "following-now", title: "Now I'm following", kind: "next" }],
            },
          },
        ],
        edges: [
          { id: "e-trigger", from: "trigger", fromHandle: "next", to: "opening" },
          { id: "e-send", from: "opening", fromHandle: "btn:send", to: "follows" },
          { id: "e-yes", from: "follows", fromHandle: "yes", to: "link" },
          { id: "e-no", from: "follows", fromHandle: "no", to: "ask-follow" },
          { id: "e-claim", from: "ask-follow", fromHandle: "btn:following", to: "follows-again" },
          { id: "e-yes-again", from: "follows-again", fromHandle: "yes", to: "link" },
          { id: "e-no-again", from: "follows-again", fromHandle: "no", to: "not-following" },
          { id: "e-retry", from: "not-following", fromHandle: "btn:following-now", to: "follows-again" },
        ],
      };

    case "comment-link":
      return {
        nodes: [
          { id: "trigger", type: "trigger", position: { x: 40, y: 160 }, data: { triggers: [commentTrigger] } },
          {
            id: "link",
            type: "message",
            position: { x: 400, y: 140 },
            data: {
              text: "Hey {first_name}! Here's the link you asked for 👇",
              buttons: [{ id: "open", title: "Open link", kind: "url", url: "https://" }],
            },
          },
        ],
        edges: [{ id: "e-trigger", from: "trigger", fromHandle: "next", to: "link" }],
      };

    case "collect-email":
      return {
        nodes: [
          {
            id: "trigger",
            type: "trigger",
            position: { x: 40, y: 160 },
            data: { triggers: [{ kind: "dm", keywords: ["GUIDE"], anyKeyword: false }] },
          },
          {
            id: "ask",
            type: "collect",
            position: { x: 400, y: 140 },
            data: {
              field: "email",
              prompt: "Happy to send it! What's the best email for you?",
              retryText: "Hmm, that doesn't look like an email. Could you check it and send it again?",
            },
          },
          {
            id: "tag",
            type: "action",
            position: { x: 760, y: 160 },
            data: { addTags: ["lead"], removeTags: [] },
          },
          {
            id: "thanks",
            type: "message",
            position: { x: 1100, y: 140 },
            data: {
              text: "Thanks {first_name}! It's on its way to {email} 📬",
              buttons: [],
            },
          },
        ],
        edges: [
          { id: "e-trigger", from: "trigger", fromHandle: "next", to: "ask" },
          { id: "e-ask", from: "ask", fromHandle: "next", to: "tag" },
          { id: "e-tag", from: "tag", fromHandle: "next", to: "thanks" },
        ],
      };

    case "blank":
    default:
      return {
        nodes: [{ id: "trigger", type: "trigger", position: { x: 80, y: 160 }, data: { triggers: [commentTrigger] } }],
        edges: [],
      };
  }
}
