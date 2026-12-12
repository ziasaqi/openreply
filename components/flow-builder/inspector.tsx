"use client";

/**
 * Right-hand panel: edits the selected step. Every change calls onChange with
 * the whole updated node; the builder saves it.
 */

import { useState } from "react";
import PostPicker from "@/components/post-picker";
import type {
  CommentTrigger,
  FlowNode,
  MessageButton,
  Trigger,
} from "@/lib/flows/types";
import { NODE_META, newId } from "./node-meta";

type Props = {
  node: FlowNode;
  instagramAccountId: string;
  readOnly: boolean;
  onChange: (node: FlowNode) => void;
  onDelete: () => void;
  onDuplicate: () => void;
  onClose: () => void;
};

const input =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-accent/60 disabled:opacity-60";
const labelCls = "mb-1 block text-xs font-semibold uppercase tracking-wide text-muted";

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <span className={labelCls}>{label}</span>
      {children}
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

/** Comma/Enter separated chips. */
function ChipInput({
  values,
  onChange,
  placeholder,
  disabled,
}: {
  values: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState("");
  function commit() {
    const parts = draft
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length) onChange([...new Set([...values, ...parts])].slice(0, 20));
    setDraft("");
  }
  return (
    <div className="flex flex-wrap gap-1.5 rounded-lg border border-border bg-background p-2">
      {values.map((v) => (
        <span key={v} className="flex items-center gap-1 rounded-md bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent">
          {v}
          {!disabled && (
            <button onClick={() => onChange(values.filter((x) => x !== v))} className="hover:text-error" aria-label={`Remove ${v}`}>
              ×
            </button>
          )}
        </span>
      ))}
      <input
        value={draft}
        disabled={disabled}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            commit();
          }
          if (e.key === "Backspace" && !draft && values.length) onChange(values.slice(0, -1));
        }}
        onBlur={commit}
        placeholder={values.length ? "" : placeholder}
        className="min-w-24 flex-1 bg-transparent text-sm outline-none"
      />
    </div>
  );
}

function Placeholders() {
  return (
    <p className="text-xs text-muted">
      Insert: <code>{"{first_name}"}</code> <code>{"{username}"}</code> <code>{"{email}"}</code>{" "}
      <code>{"{phone}"}</code>
    </p>
  );
}

// ─── Trigger ────────────────────────────────────────────────────────────────

function TriggerEditor({
  trigger,
  onChange,
  instagramAccountId,
  disabled,
}: {
  trigger: Trigger;
  onChange: (t: Trigger) => void;
  instagramAccountId: string;
  disabled: boolean;
}) {
  const [picking, setPicking] = useState(false);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded-lg bg-surface p-1">
        {(["comment", "dm"] as const).map((kind) => (
          <button
            key={kind}
            disabled={disabled}
            onClick={() =>
              kind === trigger.kind
                ? undefined
                : onChange(
                    kind === "dm"
                      ? { kind: "dm", keywords: trigger.keywords, anyKeyword: trigger.anyKeyword }
                      : {
                          kind: "comment",
                          keywords: trigger.keywords,
                          anyKeyword: trigger.anyKeyword,
                          postIds: [],
                          anyPost: false,
                          publicReplies: [],
                        }
                  )
            }
            className={`rounded-md px-3 py-1.5 text-sm ${trigger.kind === kind ? "bg-background font-medium shadow-sm" : "text-muted"}`}
          >
            {kind === "comment" ? "Post or reel comments" : "Direct message"}
          </button>
        ))}
      </div>

      {trigger.kind === "comment" && (
        <Field label="Which post or reel">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              disabled={disabled}
              checked={trigger.anyPost}
              onChange={(e) => onChange({ ...trigger, anyPost: e.target.checked })}
            />
            Any post or reel
          </label>
          {!trigger.anyPost && (
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap gap-2">
                {trigger.postIds.map((id) => (
                  <div key={id} className="relative h-16 w-12 overflow-hidden rounded-md border border-border bg-surface">
                    {trigger.postThumbs?.[id] ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={trigger.postThumbs[id]} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <span className="block p-1 text-[10px] text-muted">{id.slice(-6)}</span>
                    )}
                    {!disabled && (
                      <button
                        onClick={() => {
                          const thumbs = { ...(trigger.postThumbs ?? {}) };
                          delete thumbs[id];
                          onChange({ ...trigger, postIds: trigger.postIds.filter((p) => p !== id), postThumbs: thumbs });
                        }}
                        className="absolute right-0.5 top-0.5 rounded bg-black/60 px-1 text-[10px] text-white"
                        aria-label="Remove post"
                      >
                        ×
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {!disabled && (
                <button onClick={() => setPicking(true)} className="text-sm font-medium text-accent hover:underline">
                  + Select a post or reel
                </button>
              )}
            </div>
          )}
        </Field>
      )}

      <Field label="Keywords" hint="Matches if the message contains any of these. Not case-sensitive.">
        <label className="mb-2 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            disabled={disabled}
            checked={trigger.anyKeyword}
            onChange={(e) => onChange({ ...trigger, anyKeyword: e.target.checked })}
          />
          Any word
        </label>
        {!trigger.anyKeyword && (
          <ChipInput
            disabled={disabled}
            values={trigger.keywords}
            onChange={(keywords) => onChange({ ...trigger, keywords })}
            placeholder="e.g. LINK, guide"
          />
        )}
      </Field>

      {trigger.kind === "comment" && (
        <Field
          label="Public reply under the comment"
          hint="One is picked at random each time, so replies don't look automated. Leave empty for none."
        >
          <div className="space-y-2">
            {trigger.publicReplies.map((reply, i) => (
              <div key={i} className="flex gap-2">
                <input
                  disabled={disabled}
                  value={reply}
                  onChange={(e) => {
                    const next = [...trigger.publicReplies];
                    next[i] = e.target.value;
                    onChange({ ...trigger, publicReplies: next });
                  }}
                  className={input}
                />
                {!disabled && (
                  <button
                    onClick={() => onChange({ ...trigger, publicReplies: trigger.publicReplies.filter((_, j) => j !== i) })}
                    className="px-2 text-muted hover:text-error"
                    aria-label="Remove reply"
                  >
                    ×
                  </button>
                )}
              </div>
            ))}
            {!disabled && trigger.publicReplies.length < 10 && (
              <button
                onClick={() => onChange({ ...trigger, publicReplies: [...trigger.publicReplies, ""] })}
                className="text-sm font-medium text-accent hover:underline"
              >
                + Add a reply
              </button>
            )}
          </div>
        </Field>
      )}

      {picking && trigger.kind === "comment" && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4" onClick={() => setPicking(false)}>
          <div className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-background p-5" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-semibold">Select a post or reel</h3>
              <button onClick={() => setPicking(false)} className="text-muted hover:text-foreground">
                Close
              </button>
            </div>
            <PostPicker
              selectedPostId={null}
              instagramAccountId={instagramAccountId}
              onSelect={(postId, _url, thumbUrl) => {
                const t = trigger as CommentTrigger;
                onChange({
                  ...t,
                  postIds: [...new Set([...t.postIds, postId])],
                  postThumbs: { ...(t.postThumbs ?? {}), ...(thumbUrl ? { [postId]: thumbUrl } : {}) },
                });
                setPicking(false);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Message ────────────────────────────────────────────────────────────────

function ButtonsEditor({
  buttons,
  onChange,
  disabled,
}: {
  buttons: MessageButton[];
  onChange: (b: MessageButton[]) => void;
  disabled: boolean;
}) {
  function update(i: number, patch: Partial<MessageButton>) {
    const next = buttons.map((b, j) => (j === i ? { ...b, ...patch } : b));
    onChange(next);
  }
  return (
    <div className="space-y-2">
      {buttons.map((b, i) => (
        <div key={b.id} className="space-y-2 rounded-lg border border-border p-2.5">
          <div className="flex gap-2">
            <input
              disabled={disabled}
              value={b.title}
              maxLength={20}
              onChange={(e) => update(i, { title: e.target.value })}
              placeholder="Button text"
              className={input}
            />
            {!disabled && (
              <button onClick={() => onChange(buttons.filter((_, j) => j !== i))} className="px-2 text-muted hover:text-error" aria-label="Remove button">
                ×
              </button>
            )}
          </div>
          <div className="flex items-center gap-3 text-xs">
            <label className="flex items-center gap-1">
              <input type="radio" disabled={disabled} checked={b.kind === "next"} onChange={() => update(i, { kind: "next", url: undefined })} />
              Continue the flow
            </label>
            <label className="flex items-center gap-1">
              <input type="radio" disabled={disabled} checked={b.kind === "url"} onChange={() => update(i, { kind: "url", url: b.url ?? "https://" })} />
              Open a link
            </label>
            <span className="ml-auto text-muted">{b.title.length}/20</span>
          </div>
          {b.kind === "url" && (
            <input
              disabled={disabled}
              value={b.url ?? ""}
              onChange={(e) => update(i, { url: e.target.value })}
              placeholder="https://"
              className={input}
            />
          )}
        </div>
      ))}
      {!disabled && buttons.length < 3 && (
        <button
          onClick={() => onChange([...buttons, { id: newId(), title: "", kind: "next" }])}
          className="text-sm font-medium text-accent hover:underline"
        >
          + Add button
        </button>
      )}
    </div>
  );
}

// ─── Panel ──────────────────────────────────────────────────────────────────

export default function Inspector({ node, instagramAccountId, readOnly, onChange, onDelete, onDuplicate, onClose }: Props) {
  const meta = NODE_META[node.type];
  const d = readOnly;

  let body: React.ReactNode = null;
  switch (node.type) {
    case "trigger": {
      const trigger = node.data.triggers[0];
      body = trigger ? (
        <TriggerEditor
          trigger={trigger}
          disabled={d}
          instagramAccountId={instagramAccountId}
          onChange={(t) => onChange({ ...node, data: { triggers: [t] } })}
        />
      ) : null;
      break;
    }
    case "message":
      body = (
        <div className="space-y-4">
          <Field label="Message">
            <textarea
              disabled={d}
              rows={6}
              value={node.data.text}
              maxLength={1000}
              onChange={(e) => onChange({ ...node, data: { ...node.data, text: e.target.value } })}
              className={input}
            />
            <Placeholders />
          </Field>
          <Field
            label="Buttons"
            hint="Instagram allows 3. A comment's first message needs a “continue” button before later steps can reach them."
          >
            <ButtonsEditor
              disabled={d}
              buttons={node.data.buttons}
              onChange={(buttons) => onChange({ ...node, data: { ...node.data, buttons } })}
            />
          </Field>
        </div>
      );
      break;
    case "condition":
      body = (
        <div className="space-y-4">
          <Field label="Check">
            <select
              disabled={d}
              value={node.data.check}
              onChange={(e) => onChange({ ...node, data: { ...node.data, check: e.target.value as typeof node.data.check } })}
              className={input}
            >
              <option value="follows">Follows my account</option>
              <option value="has_tag">Has a tag</option>
              <option value="has_email">Has given their email</option>
              <option value="has_phone">Has given their phone</option>
            </select>
          </Field>
          {node.data.check === "has_tag" && (
            <Field label="Tag">
              <input
                disabled={d}
                value={node.data.tag ?? ""}
                onChange={(e) => onChange({ ...node, data: { ...node.data, tag: e.target.value } })}
                className={input}
              />
            </Field>
          )}
          {node.data.check === "follows" && (
            <>
              <p className="rounded-lg bg-surface p-3 text-xs text-muted">
                Instagram only answers this after the person taps a button, so put a message with a
                “continue” button before it. If they tap “I&apos;m following” but Instagram still says no,
                OpenReply looks again after 20 and 40 seconds before asking them again.
              </p>
              <Field label="If Instagram won't say">
                <select
                  disabled={d}
                  value={node.data.unknownAs ?? "no"}
                  onChange={(e) => onChange({ ...node, data: { ...node.data, unknownAs: e.target.value as "yes" | "no" } })}
                  className={input}
                >
                  <option value="no">Treat as not following (strict)</option>
                  <option value="yes">Let them through</option>
                </select>
              </Field>
            </>
          )}
        </div>
      );
      break;
    case "action":
      body = (
        <div className="space-y-4">
          <Field label="Add tags">
            <ChipInput
              disabled={d}
              values={node.data.addTags}
              onChange={(addTags) => onChange({ ...node, data: { ...node.data, addTags } })}
              placeholder="e.g. lead"
            />
          </Field>
          <Field label="Remove tags">
            <ChipInput
              disabled={d}
              values={node.data.removeTags}
              onChange={(removeTags) => onChange({ ...node, data: { ...node.data, removeTags } })}
              placeholder="e.g. cold"
            />
          </Field>
        </div>
      );
      break;
    case "delay":
      body = (
        <Field label="Wait" hint="Up to 23 hours, so the next message lands inside Instagram's 24-hour window.">
          <div className="flex gap-2">
            <input
              disabled={d}
              type="number"
              min={1}
              max={1380}
              value={node.data.minutes}
              onChange={(e) =>
                onChange({ ...node, data: { minutes: Math.min(1380, Math.max(1, Number(e.target.value) || 1)) } })
              }
              className={input}
            />
            <span className="self-center text-sm text-muted">minutes</span>
          </div>
        </Field>
      );
      break;
    case "collect":
      body = (
        <div className="space-y-4">
          <Field label="Ask for">
            <select
              disabled={d}
              value={node.data.field}
              onChange={(e) => onChange({ ...node, data: { ...node.data, field: e.target.value as typeof node.data.field } })}
              className={input}
            >
              <option value="email">Email</option>
              <option value="phone">Phone number</option>
              <option value="text">Any answer (saved to a field)</option>
            </select>
          </Field>
          {node.data.field === "text" && (
            <Field label="Save to field">
              <input
                disabled={d}
                value={node.data.fieldKey ?? ""}
                placeholder="e.g. goal"
                onChange={(e) => onChange({ ...node, data: { ...node.data, fieldKey: e.target.value } })}
                className={input}
              />
            </Field>
          )}
          <Field label="Question">
            <textarea
              disabled={d}
              rows={3}
              value={node.data.prompt}
              onChange={(e) => onChange({ ...node, data: { ...node.data, prompt: e.target.value } })}
              className={input}
            />
            <Placeholders />
          </Field>
          <Field label="If the answer isn't valid">
            <textarea
              disabled={d}
              rows={2}
              value={node.data.retryText}
              onChange={(e) => onChange({ ...node, data: { ...node.data, retryText: e.target.value } })}
              className={input}
            />
          </Field>
        </div>
      );
      break;
    case "randomizer":
      body = (
        <Field label={`Split: A ${node.data.splitA}% · B ${100 - node.data.splitA}%`}>
          <input
            disabled={d}
            type="range"
            min={1}
            max={99}
            value={node.data.splitA}
            onChange={(e) => onChange({ ...node, data: { splitA: Number(e.target.value) } })}
            className="w-full accent-[var(--color-accent)]"
          />
        </Field>
      );
      break;
  }

  return (
    <aside className="flex h-full w-full flex-col border-l border-border bg-background sm:w-96">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <span className={`h-2.5 w-2.5 rounded-full ${meta.dot}`} />
        <h2 className="font-semibold">{meta.title}</h2>
        <button onClick={onClose} className="ml-auto text-sm text-muted hover:text-foreground">
          Close
        </button>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">{body}</div>
      {node.type !== "trigger" && !readOnly && (
        <div className="flex gap-2 border-t border-border p-3">
          <button onClick={onDuplicate} className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-surface">
            Duplicate
          </button>
          <button onClick={onDelete} className="rounded-lg border border-border px-3 py-1.5 text-sm text-error hover:bg-error/5">
            Delete step
          </button>
        </div>
      )}
    </aside>
  );
}
