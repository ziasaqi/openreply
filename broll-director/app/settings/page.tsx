"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Download, KeyRound, RefreshCw, Upload } from "lucide-react";
import { useApp } from "@/lib/store";
import { getAccessToken, setAccessToken } from "@/lib/api";
import { downloadText, formatBytes } from "@/lib/media";
import { Button, Chip, Input, Label, Notice, PageHeader, cx } from "@/components/ui";

export default function SettingsPage() {
  const { integrations, refreshIntegrations, projects, media, profile, importBackup, toast } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const [token, setToken] = useState(() => (typeof window === "undefined" ? "" : getAccessToken()));
  const [usage, setUsage] = useState<{ used: number; quota: number; persisted: boolean } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      if (!navigator.storage?.estimate) return;
      const e = await navigator.storage.estimate();
      const persisted = (await navigator.storage.persisted?.()) ?? false;
      setUsage({ used: e.usage ?? 0, quota: e.quota ?? 0, persisted });
    })().catch(() => undefined);
  }, []);

  const refresh = async () => {
    setRefreshing(true);
    await refreshIntegrations();
    setRefreshing(false);
  };

  const i = integrations;

  return (
    <div className="animate-fade-up max-w-3xl">
      <PageHeader
        eyebrow="Settings"
        title="Integrations"
        actions={
          <Button size="sm" variant="ghost" onClick={refresh} loading={refreshing}>
            {!refreshing ? <RefreshCw className="h-4 w-4" /> : null} Recheck
          </Button>
        }
      >
        <p className="mt-2 text-[13.5px] leading-relaxed text-dim">
          Keys live only on the server as environment variables — they are never sent to the browser. Set them in <code className="font-mono text-fg">.env.local</code> locally or in your host&apos;s environment settings, then redeploy.
        </p>
      </PageHeader>

      {!i ? <Notice tone="warn">Couldn&apos;t reach the server to read integration status.</Notice> : null}

      <div className="flex flex-col gap-3">
        <Integration
          name="Claude — AI director"
          on={!!i?.ai.configured}
          detail={i?.ai.configured ? `${i.ai.model} · effort ${i.ai.effort}` : "Using the built-in rule-based director"}
          vars={[["ANTHROPIC_API_KEY", "required"], ["ANTHROPIC_MODEL", "optional, default claude-opus-5-5"], ["AI_EFFORT", "optional: low · medium · high · xhigh · max"]]}
        >
          Reads the script for meaning, emotional arc and subtext, writes three directed alternatives per beat, regenerates single shots and analyses library footage from extracted frames. Get a key at console.anthropic.com. Without it the app still works using a transparent rule-based director — clearly labelled — but it can&apos;t understand subtext the way Claude does.
        </Integration>

        <Integration
          name="Pexels — photo references"
          on={!!i?.pexels.configured}
          detail={i?.pexels.configured ? "Real photographs, attributed" : "Not configured"}
          vars={[["PEXELS_API_KEY", "free at pexels.com/api"]]}
        >
          Searches real photographs as visual references for a shot. Every image shows its photographer and links to the source.
        </Integration>

        <Integration
          name="OpenAI Images — AI references"
          on={!!i?.openaiImages.configured}
          detail={i?.openaiImages.configured ? i.openaiImages.model : "Not configured"}
          vars={[["OPENAI_API_KEY", "required"], ["OPENAI_IMAGE_MODEL", "optional, default gpt-image-1"]]}
        >
          Generates a 9:16 frame from the shot&apos;s spec and your aesthetic. These are always labelled “AI-generated reference”. Without a provider, thumbnails are framing diagrams drawn from the shot spec — never fake photos.
        </Integration>

        <Integration
          name="Google Drive — import footage"
          on={!!i?.googleDrive.configured}
          detail={i?.googleDrive.configured ? "Read-only import" : "Not configured"}
          vars={[["NEXT_PUBLIC_GOOGLE_CLIENT_ID", "OAuth 2.0 Web client ID"]]}
        >
          <ol className="mt-1 list-decimal space-y-1 pl-4">
            <li>Google Cloud Console → create a project → enable the <b className="font-medium text-fg">Google Drive API</b>.</li>
            <li>OAuth consent screen → add the scope <code className="font-mono">drive.readonly</code> and yourself as a test user.</li>
            <li>Credentials → OAuth client ID → Web application → add your site URL (e.g. https://your-app.vercel.app) as an Authorized JavaScript origin.</li>
            <li>Set the client ID as <code className="font-mono">NEXT_PUBLIC_GOOGLE_CLIENT_ID</code> and redeploy.</li>
          </ol>
        </Integration>

        <section className="rounded-2xl border border-line bg-panel p-4 md:p-5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-dim" />
            <h2 className="text-[15px] font-semibold">Access passcode</h2>
            <Status on={!i?.accessToken.required || i.accessToken.valid === true} label={!i?.accessToken.required ? "Not required" : i.accessToken.valid ? "Unlocked" : "Locked"} />
          </div>
          <p className="mt-2 text-[13px] leading-relaxed text-dim">
            Set <code className="font-mono text-fg">APP_ACCESS_TOKEN</code> on a public deployment so strangers can&apos;t spend your API credits. Enter it here once per device.
          </p>
          {i?.accessToken.required ? (
            <form
              className="mt-3 flex gap-2"
              onSubmit={async (e) => {
                e.preventDefault();
                setAccessToken(token.trim());
                await refresh();
                toast("Passcode saved on this device");
              }}
            >
              <Label htmlFor="passcode" className="sr-only">Passcode</Label>
              <Input id="passcode" type="password" autoComplete="current-password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Passcode" />
              <Button type="submit" variant="primary">Save</Button>
            </form>
          ) : null}
        </section>

        <section className="rounded-2xl border border-line bg-panel p-4 md:p-5">
          <h2 className="text-[15px] font-semibold">Data on this device</h2>
          <p className="mt-2 text-[13px] leading-relaxed text-dim">
            Projects, footage and your profile are stored privately in this browser (IndexedDB). Nothing is uploaded except what you send to the AI or image services.
          </p>
          <dl className="mt-3 grid grid-cols-3 gap-3 text-[13px]">
            <Stat k="Projects" v={String(projects.length)} />
            <Stat k="Clips" v={`${media.length} · ${formatBytes(media.reduce((n, m) => n + m.size, 0))}`} />
            <Stat k="Storage" v={usage ? `${formatBytes(usage.used)}${usage.quota ? ` of ${formatBytes(usage.quota)}` : ""}` : "—"} />
          </dl>
          {usage && !usage.persisted ? (
            <p className="mt-2 text-[12px] text-mute">Tip: on iPhone, Add to Home Screen so Safari keeps your footage instead of clearing it after inactivity.</p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                downloadText(
                  `broll-director-backup-${new Date().toISOString().slice(0, 10)}.json`,
                  JSON.stringify({ schema: "broll-director/backup@1", exportedAt: new Date().toISOString(), profile, projects }, null, 2),
                  "application/json",
                );
              }}
            >
              <Download className="h-4 w-4" /> Back up projects & profile
            </Button>
            <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}>
              <Upload className="h-4 w-4" /> Restore backup
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                try {
                  const n = await importBackup(JSON.parse(await f.text()));
                  toast(`Restored ${n} project${n === 1 ? "" : "s"}`);
                } catch {
                  toast("That file isn't a valid backup", "error");
                }
              }}
            />
          </div>
          <p className="mt-2 text-[12px] text-mute">Backups contain projects and profile; footage files stay on the device.</p>
        </section>
      </div>
    </div>
  );
}

function Integration({ name, on, detail, vars, children }: { name: string; on: boolean; detail: string; vars: Array<[string, string]>; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-panel p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[15px] font-semibold">{name}</h2>
        <Status on={on} label={on ? "Connected" : "Not configured"} />
      </div>
      <div className="mt-0.5 font-mono text-[12px] text-mute">{detail}</div>
      <div className="mt-2.5 text-[13px] leading-relaxed text-dim">{children}</div>
      <ul className="mt-3 flex flex-col gap-1">
        {vars.map(([k, v]) => (
          <li key={k} className="flex flex-wrap items-baseline gap-x-2 text-[12px]">
            <code className="font-mono text-fg">{k}</code>
            <span className="text-mute">{v}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Status({ on, label }: { on: boolean; label: string }) {
  return (
    <Chip tone={on ? "solid" : "outline"} className={cx("ml-auto")}>
      {on ? <Check className="h-3 w-3" /> : null}
      {label}
    </Chip>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div className="min-w-0">
      <dt className="label">{k}</dt>
      <dd className="mt-0.5 truncate">{v}</dd>
    </div>
  );
}
