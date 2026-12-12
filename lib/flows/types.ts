/**
 * Automation flow graph — the shape stored in Flow.graph / Flow.publishedGraph
 * and edited on the canvas.
 *
 * A flow starts at its single trigger node. Each node has named output
 * handles; an edge joins one handle to the next node. Handles per node type:
 *   trigger    "next"
 *   message    "next" (runs right after sending) and "btn:<buttonId>" per
 *              button that continues the flow
 *   condition  "yes" / "no"
 *   action     "next"
 *   delay      "next"
 *   collect    "next" (after a valid answer)
 *   randomizer "a" / "b"
 */

export type Position = { x: number; y: number };

export type CommentTrigger = {
  kind: "comment";
  /** Specific posts or reels. Ignored when anyPost is set. */
  postIds: string[];
  /** Thumbnails for the editor only. */
  postThumbs?: Record<string, string>;
  anyPost: boolean;
  keywords: string[];
  /** Fire on every comment, whatever it says. */
  anyKeyword: boolean;
  /** Public replies under the comment; one is picked at random. */
  publicReplies: string[];
};

export type DmTrigger = {
  kind: "dm";
  keywords: string[];
  anyKeyword: boolean;
};

export type Trigger = CommentTrigger | DmTrigger;

export type MessageButton = {
  id: string;
  title: string;
  /** "next" continues the flow on tap; "url" opens a link. */
  kind: "next" | "url";
  url?: string;
};

export type TriggerNode = {
  id: string;
  type: "trigger";
  position: Position;
  data: { triggers: Trigger[] };
};

export type MessageNode = {
  id: string;
  type: "message";
  position: Position;
  data: {
    text: string;
    /** Up to 3 buttons (Instagram's limit). */
    buttons: MessageButton[];
  };
};

export type ConditionCheck = "follows" | "has_tag" | "has_email" | "has_phone";

export type ConditionNode = {
  id: string;
  type: "condition";
  position: Position;
  data: {
    check: ConditionCheck;
    tag?: string;
    /**
     * When Instagram won't say whether someone follows: "no" asks them again
     * (strict, like ManyChat); "yes" lets them through.
     */
    unknownAs?: "yes" | "no";
  };
};

export type ActionNode = {
  id: string;
  type: "action";
  position: Position;
  data: {
    addTags: string[];
    removeTags: string[];
    /** Set custom fields: { key: value }. */
    setFields?: Record<string, string>;
  };
};

export type DelayNode = {
  id: string;
  type: "delay";
  position: Position;
  data: { minutes: number };
};

export type CollectNode = {
  id: string;
  type: "collect";
  position: Position;
  data: {
    field: "email" | "phone" | "text";
    /** Where a "text" answer is stored (custom field key). */
    fieldKey?: string;
    prompt: string;
    retryText: string;
  };
};

export type RandomizerNode = {
  id: string;
  type: "randomizer";
  position: Position;
  /** Percent of people sent down "a"; the rest go down "b". */
  data: { splitA: number };
};

export type FlowNode =
  | TriggerNode
  | MessageNode
  | ConditionNode
  | ActionNode
  | DelayNode
  | CollectNode
  | RandomizerNode;

export type FlowNodeType = FlowNode["type"];

export type FlowEdge = {
  id: string;
  from: string;
  fromHandle: string;
  to: string;
};

export type FlowGraph = {
  nodes: FlowNode[];
  edges: FlowEdge[];
};

/** Engine state saved on FlowRun.state. */
export type RunState = {
  /** How often each node has run in this run (loops back to a follow check). */
  visits?: Record<string, number>;
  /** The run's comment has had its one private reply. */
  privateReplyUsed?: boolean;
  /** Waiting for a typed answer to this collect node. */
  awaitingInput?: string;
  /**
   * A follow check in this run already said "not following". A later "no"
   * after they tap a button (claiming they follow now) is re-checked first.
   */
  followSaidNo?: boolean;
};
