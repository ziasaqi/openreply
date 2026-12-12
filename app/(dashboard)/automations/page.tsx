"use client";

/**
 * Automations list: every visual flow with its trigger, status and key numbers.
 * "New automation" picks an account and a starting template, then opens the
 * full-screen builder.
 */

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Trigger as FlowTrigger } from "@/lib/flows/types";

type FlowRow = {
  id: string;
  name: string;
  status: "DRAFT" | "LIVE";
  updatedAt: string;
  instagramAccount: { id: string; username: string };
  triggers: FlowTrigger[];
  steps: number;
  metrics: { sends: number; uniqueContacts: number; emails: number; phones: number; clicks: number };
};

type Account = { id: string; username: string };

const TEMPLATES = [
  {
    id: "follow-gate",
    name: "Comment → follow → link",
    text: "They only get the link once Instagram confirms they follow. Tapping “I'm following” without following gets your own “not following” message.",
  },
  { id: "comment-link", name: "Comment → link", text: "They comment a keyword and get your link in DMs." },
  { id: "collect-email", name: "DM keyword → email", text: "They DM a keyword, you ask for their email and save it." },
  { id: "blank", name: "Start from scratch", text: "Just a trigger. Build the rest on the canvas." },
] as const;

function triggerSummary(triggers: FlowTrigger[]) {
  const t = triggers[0];
  if (!t) return "No trigger";
  const words = t.anyKeyword ? "any word" : t.keywords.map((k) => `"${k}"`).join(", ") || "no keyword";
  if (t.kind === "dm") return `DM with ${words}`;
  const where = t.anyPost ? "any post" : t.postIds.length === 1 ? "1 post" : `${t.postIds.length} posts`;
  return `Comment ${words} on ${where}`;
}

export default function AutomationsPage() {
  const router = useRouter();
  const [flows, setFlows] = useState<FlowRow[] | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [accountId, setAccountId] = useState("");
  const [template, setTemplate] = useState<(typeof TEMPLATES)[number]["id"]>("follow-gate");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [flowRes, accRes] = await Promise.all([fetch("/api/flows"), fetch("/api/instagram/accounts")]);
    const flowJson = await flowRes.json().catch(() => null);
    const accJson = await accRes.json().catch(() => null);
    if (!flowJson?.success) {
      setError(flowJson?.error ?? "Couldn't load automations");
      setFlows([]);
    } else setFlows(flowJson.data);
    const list: Account[] = accJson?.data?.instagramAccounts ?? [];
    setAccounts(list);
    setAccountId((current) => current || accJson?.data?.selectedInstagramAccountId || list[0]?.id || "");
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch
    load();
  }, [load]);

  async function create() {
    if (!name.trim() || !accountId) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/flows", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim(), instagramAccountId: accountId, template }),
    });
    const json = await res.json().catch(() => null);
    setBusy(false);
    if (!json?.success) {
      setError(json?.error ?? "Couldn't create the automation");
      return;
    }
    router.push(`/automations/${json.data.id}`);
  }

  async function setLive(flow: FlowRow, live: boolean) {
    const res = await fetch(`/api/flows/${flow.id}/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ live }),
    });
    const json = await res.json().catch(() => null);
    if (!json?.success) {
      setError(
        json?.issues?.length
          ? `${flow.name}: ${json.issues.filter((i: { level: string }) => i.level === "error").map((i: { message: string }) => i.message).join(" · ")}`
          : json?.error ?? "Couldn't change the status"
      );
      return;
    }
    load();
  }

  async function remove(flow: FlowRow) {
    if (!window.confirm(`Delete "${flow.name}"? Its stats go too. This can't be undone.`)) return;
    await fetch(`/api/flows/${flow.id}`, { method: "DELETE" });
    load();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Automations</h1>
          <p className="mt-1 text-sm text-muted">
            Visual flows: a trigger, then messages, buttons, follow checks, tags and questions.
          </p>
        </div>
        <button
          onClick={() => setCreating(true)}
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
        >
          + New automation
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-error/30 bg-error/5 px-4 py-3 text-sm text-error">{error}</div>
      )}

      <div className="overflow-hidden rounded-xl border border-border bg-background">
        <table className="w-full text-sm">
          <thead className="border-b border-border bg-surface text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="hidden px-4 py-3 font-medium md:table-cell">Trigger</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="hidden px-4 py-3 text-right font-medium sm:table-cell">Runs</th>
              <th className="hidden px-4 py-3 text-right font-medium sm:table-cell">Sent</th>
              <th className="hidden px-4 py-3 text-right font-medium lg:table-cell">CTR</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {flows === null && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-muted">
                  Loading…
                </td>
              </tr>
            )}
            {flows?.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center">
                  <p className="font-medium">No automations yet</p>
                  <p className="mt-1 text-muted">Start with &ldquo;Comment → follow → link&rdquo;, the classic follow gate.</p>
                </td>
              </tr>
            )}
            {flows?.map((flow) => {
              const ctr = flow.metrics.sends ? Math.round((flow.metrics.clicks / flow.metrics.sends) * 100) : 0;
              return (
                <tr key={flow.id} className="border-b border-border last:border-0 hover:bg-surface">
                  <td className="px-4 py-3">
                    <Link href={`/automations/${flow.id}`} className="font-medium hover:text-accent">
                      {flow.name}
                    </Link>
                    <div className="text-xs text-muted">
                      @{flow.instagramAccount.username} · {flow.steps} steps
                    </div>
                  </td>
                  <td className="hidden px-4 py-3 text-muted md:table-cell">{triggerSummary(flow.triggers)}</td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => setLive(flow, flow.status !== "LIVE")}
                      title={flow.status === "LIVE" ? "Turn off" : "Go live"}
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        flow.status === "LIVE"
                          ? "bg-success/10 text-success"
                          : "bg-surface-hover text-muted hover:text-foreground"
                      }`}
                    >
                      {flow.status === "LIVE" ? "● LIVE" : "Draft"}
                    </button>
                  </td>
                  <td className="hidden px-4 py-3 text-right tabular-nums sm:table-cell">{flow.metrics.uniqueContacts}</td>
                  <td className="hidden px-4 py-3 text-right tabular-nums sm:table-cell">{flow.metrics.sends}</td>
                  <td className="hidden px-4 py-3 text-right tabular-nums lg:table-cell">{ctr}%</td>
                  <td className="px-4 py-3 text-right">
                    <Link href={`/automations/${flow.id}`} className="mr-3 text-muted hover:text-foreground">
                      Edit
                    </Link>
                    <button onClick={() => remove(flow)} className="text-muted hover:text-error">
                      Delete
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {creating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setCreating(false)}>
          <div
            className="w-full max-w-xl rounded-2xl bg-background p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold">New automation</h2>
            <label className="mt-4 block text-sm">
              <span className="text-xs font-semibold uppercase tracking-wide text-muted">Name</span>
              <input
                autoFocus
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Free guide follow gate"
                className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 outline-none focus:border-accent/50"
              />
            </label>
            {accounts.length > 1 && (
              <label className="mt-3 block text-sm">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted">Instagram account</span>
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      @{a.username}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {accounts.length === 0 && (
              <p className="mt-3 rounded-lg bg-warning/10 px-3 py-2 text-sm text-warning">
                Connect an Instagram account in Settings first.
              </p>
            )}
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  onClick={() => setTemplate(tpl.id)}
                  className={`rounded-xl border p-3 text-left text-sm ${
                    template === tpl.id ? "border-accent bg-accent/5" : "border-border hover:border-border-hover"
                  }`}
                >
                  <div className="font-medium">{tpl.name}</div>
                  <div className="mt-1 text-xs text-muted">{tpl.text}</div>
                </button>
              ))}
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <button onClick={() => setCreating(false)} className="rounded-lg px-4 py-2 text-sm text-muted hover:text-foreground">
                Cancel
              </button>
              <button
                onClick={create}
                disabled={busy || !name.trim() || !accountId}
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
              >
                {busy ? "Creating…" : "Create and open builder"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
