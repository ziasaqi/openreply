"use client";

/**
 * Contacts: everyone who commented, messaged or tapped a button, with the
 * email/phone they gave, their tags and whether they follow. Pausing a contact
 * stops automations for them (for a live conversation).
 */

import { useCallback, useEffect, useState } from "react";

type Contact = {
  id: string;
  igsid: string;
  username: string | null;
  name: string | null;
  email: string | null;
  phone: string | null;
  tags: string[];
  isFollower: boolean | null;
  firstSeenAt: string;
  lastSeenAt: string;
  automationPausedUntil: string | null;
  instagramAccount: { username: string };
};

type Data = {
  contacts: Contact[];
  total: number;
  page: number;
  pageSize: number;
  tags: { tag: string; count: number }[];
  summary: { emails: number; followers: number };
};

function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}

export default function ContactsPage() {
  const [data, setData] = useState<Data | null>(null);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page) });
    if (query.trim()) params.set("q", query.trim());
    if (tag) params.set("tag", tag);
    const json = await fetch(`/api/contacts?${params}`).then((r) => r.json()).catch(() => null);
    if (!json?.success) setError(json?.error ?? "Couldn't load contacts");
    else {
      setError(null);
      setData(json.data);
    }
  }, [page, query, tag]);

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [load]);

  async function patch(id: string, body: object) {
    await fetch(`/api/contacts/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    load();
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Contacts</h1>
        <p className="mt-1 text-sm text-muted">Everyone your automations have talked to.</p>
      </div>

      {data && (
        <div className="grid grid-cols-3 gap-3 sm:max-w-lg">
          {[
            ["Contacts", data.total],
            ["Emails", data.summary.emails],
            ["Followers", data.summary.followers],
          ].map(([label, value]) => (
            <div key={label} className="rounded-xl border border-border bg-background p-3">
              <div className="text-xs text-muted">{label}</div>
              <div className="text-xl font-semibold tabular-nums">{value}</div>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setPage(0);
          }}
          placeholder="Search username, name, email, phone"
          className="w-72 rounded-lg border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent/50"
        />
        <button
          onClick={() => {
            setTag("");
            setPage(0);
          }}
          className={`rounded-full px-3 py-1 text-xs font-medium ${!tag ? "bg-foreground text-background" : "bg-surface text-muted hover:text-foreground"}`}
        >
          All
        </button>
        {data?.tags.map((t) => (
          <button
            key={t.tag}
            onClick={() => {
              setTag(t.tag === tag ? "" : t.tag);
              setPage(0);
            }}
            className={`rounded-full px-3 py-1 text-xs font-medium ${tag === t.tag ? "bg-accent text-white" : "bg-accent/10 text-accent hover:bg-accent/20"}`}
          >
            {t.tag} · {t.count}
          </button>
        ))}
      </div>

      {error && <div className="rounded-lg border border-error/30 bg-error/5 px-4 py-3 text-sm text-error">{error}</div>}

      <div className="overflow-x-auto rounded-xl border border-border bg-background">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="border-b border-border bg-surface text-left text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Contact</th>
              <th className="px-4 py-3 font-medium">Email / phone</th>
              <th className="px-4 py-3 font-medium">Tags</th>
              <th className="px-4 py-3 font-medium">Follows</th>
              <th className="px-4 py-3 font-medium">Last seen</th>
              <th className="px-4 py-3 font-medium">Automations</th>
            </tr>
          </thead>
          <tbody>
            {!data && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-muted">
                  Loading…
                </td>
              </tr>
            )}
            {data?.contacts.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-muted">
                  No contacts yet. They appear when someone comments, DMs or taps a button.
                </td>
              </tr>
            )}
            {data?.contacts.map((c) => {
              const paused = c.automationPausedUntil && new Date(c.automationPausedUntil) > new Date();
              return (
                <tr key={c.id} className="border-b border-border last:border-0 align-top hover:bg-surface">
                  <td className="px-4 py-3">
                    {c.username ? (
                      <a
                        href={`https://instagram.com/${c.username}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium hover:text-accent"
                      >
                        @{c.username}
                      </a>
                    ) : (
                      <span className="font-medium text-muted">Instagram user …{c.igsid.slice(-5)}</span>
                    )}
                    {c.name && <div className="text-xs text-muted">{c.name}</div>}
                  </td>
                  <td className="px-4 py-3">
                    {c.email && <div>{c.email}</div>}
                    {c.phone && <div className="text-muted">{c.phone}</div>}
                    {!c.email && !c.phone && <span className="text-muted">—</span>}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {c.tags.map((t) => (
                        <span key={t} className="group flex items-center gap-1 rounded-md bg-accent/10 px-2 py-0.5 text-xs text-accent">
                          {t}
                          <button
                            onClick={() => patch(c.id, { tags: c.tags.filter((x) => x !== t) })}
                            className="hidden group-hover:inline hover:text-error"
                            aria-label={`Remove tag ${t}`}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                      <button
                        onClick={() => {
                          const t = window.prompt("Add a tag")?.trim();
                          if (t) patch(c.id, { tags: [...c.tags, t] });
                        }}
                        className="rounded-md px-1.5 text-xs text-muted hover:bg-surface-hover hover:text-foreground"
                      >
                        + tag
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {c.isFollower === true ? (
                      <span className="text-success">Yes</span>
                    ) : c.isFollower === false ? (
                      <span className="text-muted">No</span>
                    ) : (
                      <span className="text-muted">Unknown</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted">{ago(c.lastSeenAt)}</td>
                  <td className="px-4 py-3">
                    <button
                      onClick={() => patch(c.id, { pauseHours: paused ? 0 : 24 })}
                      className={`rounded-lg border px-2.5 py-1 text-xs ${paused ? "border-warning/40 text-warning" : "border-border text-muted hover:text-foreground"}`}
                      title={paused ? "Automations are paused for this person" : "Pause automations for 24 h (live chat)"}
                    >
                      {paused ? "Paused · resume" : "Pause 24 h"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {data && pages > 1 && (
        <div className="flex items-center gap-3 text-sm">
          <button disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-40">
            Previous
          </button>
          <span className="text-muted">
            Page {page + 1} of {pages}
          </span>
          <button disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-border px-3 py-1.5 disabled:opacity-40">
            Next
          </button>
        </div>
      )}
    </div>
  );
}
