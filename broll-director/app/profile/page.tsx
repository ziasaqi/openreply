"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Check, Plus, RotateCcw, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { useApp } from "@/lib/store";
import { DEFAULT_PROFILE } from "@/lib/profile-default";
import { SHOT_KIND_LABELS, type CreatorProfile, type ShotFeedback } from "@/lib/schema";
import { Button, Input, Label, PageHeader, Switch, Textarea } from "@/components/ui";

export default function ProfilePage() {
  const { profile, saveProfile } = useApp();
  const [draft, setDraft] = useState<CreatorProfile>(profile);
  const [saved, setSaved] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const update = (patch: Partial<CreatorProfile>) => {
    // Feedback lists are edited from the storyboard too: always start from the stored ones.
    const next = { ...draft, approvedShots: profile.approvedShots, rejectedShots: profile.rejectedShots, ...patch };
    setDraft(next);
    setSaved(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      await saveProfile(next);
      setSaved(true);
    }, 450);
  };

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return (
    <div className="animate-fade-up max-w-3xl">
      <PageHeader
        eyebrow="Creator profile"
        title="How you make videos"
        actions={
          <span className="flex items-center gap-1.5 text-[12.5px] text-dim" aria-live="polite">
            {saved ? <Check className="h-3.5 w-3.5" /> : null}
            {saved ? "Saved" : "Saving…"}
          </span>
        }
      >
        <p className="mt-2 text-[13.5px] leading-relaxed text-dim">
          Every direction is personalised with this: shots are planned for your gear, your locations and whether anyone is behind the camera.
        </p>
      </PageHeader>

      <div className="flex flex-col gap-8">
        <Section title="Identity">
          <Field label="Name" htmlFor="p-name">
            <Input id="p-name" value={draft.name} onChange={(e) => update({ name: e.target.value })} />
          </Field>
          <Field label="Content niche" htmlFor="p-niche">
            <Input id="p-niche" value={draft.niche} onChange={(e) => update({ niche: e.target.value })} />
          </Field>
          <Field label="Formats you make">
            <ChipList values={draft.formats} onChange={(formats) => update({ formats })} placeholder="Add a format" />
          </Field>
          <Field label="Reference creators">
            <ChipList values={draft.referenceCreators} onChange={(referenceCreators) => update({ referenceCreators })} placeholder="Add a creator" />
          </Field>
        </Section>

        <Section title="Look & edit">
          <Field label="Visual aesthetic" htmlFor="p-aes">
            <Textarea id="p-aes" rows={3} value={draft.aesthetic} onChange={(e) => update({ aesthetic: e.target.value })} />
          </Field>
          <Field label="Editing style" htmlFor="p-edit">
            <Textarea id="p-edit" rows={3} value={draft.editingStyle} onChange={(e) => update({ editingStyle: e.target.value })} />
          </Field>
          <Field label="Never suggest" htmlFor="p-avoid">
            <Textarea id="p-avoid" rows={2} value={draft.avoid} onChange={(e) => update({ avoid: e.target.value })} />
          </Field>
        </Section>

        <Section title="Production">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-line bg-panel px-4 py-3">
            <div>
              <div className="text-[14px] font-medium">I film alone</div>
              <div className="text-[12.5px] text-dim">Shots stay achievable with a tripod, a clamp or a pocket gimbal — no camera operator.</div>
            </div>
            <Switch checked={draft.filmsAlone} onChange={(filmsAlone) => update({ filmsAlone })} label="I film alone" />
          </div>
          <Field label="Equipment">
            <ChipList values={draft.equipment} onChange={(equipment) => update({ equipment })} placeholder="Add gear (e.g. tripod, ND filter)" />
          </Field>
          <Field label="Locations you can film in">
            <ChipList values={draft.locations} onChange={(locations) => update({ locations })} placeholder="Add a location" />
          </Field>
        </Section>

        <Section title="Taste memory" hint="Approve or reject shots from the storyboard. The Director leans towards approved ideas and won't repeat rejected ones.">
          <FeedbackList
            icon={<ThumbsUp className="h-3.5 w-3.5" />}
            title="Approved"
            items={profile.approvedShots}
            onRemove={(t) => update({ approvedShots: profile.approvedShots.filter((s) => s.title !== t) })}
          />
          <FeedbackList
            icon={<ThumbsDown className="h-3.5 w-3.5" />}
            title="Rejected"
            items={profile.rejectedShots}
            onRemove={(t) => update({ rejectedShots: profile.rejectedShots.filter((s) => s.title !== t) })}
          />
        </Section>

        <div className="border-t border-line pt-6">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (confirm("Reset the profile to the default founder setup? Taste memory is kept.")) {
                update({ ...DEFAULT_PROFILE, approvedShots: profile.approvedShots, rejectedShots: profile.rejectedShots });
              }
            }}
          >
            <RotateCcw className="h-4 w-4" /> Reset to default founder profile
          </Button>
        </div>
      </div>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="label mb-1">{title}</h2>
      {hint ? <p className="mb-3 text-[12.5px] leading-relaxed text-mute">{hint}</p> : <div className="mb-3" />}
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  );
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

function ChipList({ values, onChange, placeholder }: { values: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [text, setText] = useState("");
  const add = () => {
    const v = text.trim();
    if (!v || values.some((x) => x.toLowerCase() === v.toLowerCase())) return setText("");
    onChange([...values, v]);
    setText("");
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add();
    } else if (e.key === "Backspace" && !text && values.length) {
      onChange(values.slice(0, -1));
    }
  };
  return (
    <div className="rounded-xl border border-line bg-panel p-2">
      <ul className="flex flex-wrap gap-1.5">
        {values.map((v) => (
          <li key={v} className="flex h-8 items-center gap-1 rounded-lg bg-white/[0.07] pl-2.5 pr-1 text-[13px]">
            {v}
            <button onClick={() => onChange(values.filter((x) => x !== v))} aria-label={`Remove ${v}`} className="flex h-6 w-6 items-center justify-center rounded-md text-mute hover:bg-white/10 hover:text-fg">
              <X className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
        <li className="flex min-w-[160px] flex-1 items-center gap-1">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKey}
            onBlur={add}
            placeholder={placeholder}
            aria-label={placeholder}
            className="h-8 w-full bg-transparent px-1.5 text-[13.5px] placeholder:text-mute focus:outline-none"
          />
          {text.trim() ? (
            <button onMouseDown={(e) => e.preventDefault()} onClick={add} aria-label="Add" className="flex h-7 w-7 items-center justify-center rounded-md text-dim hover:bg-white/10">
              <Plus className="h-4 w-4" />
            </button>
          ) : null}
        </li>
      </ul>
    </div>
  );
}

function FeedbackList({ icon, title, items, onRemove }: { icon: React.ReactNode; title: string; items: ShotFeedback[]; onRemove: (title: string) => void }) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-1.5 text-[13px] font-medium">
        {icon} {title} <span className="font-mono text-[11px] text-mute">{items.length}</span>
      </div>
      {items.length ? (
        <ul className="flex flex-col gap-1.5">
          {[...items].reverse().map((s) => (
            <li key={s.title} className="flex items-start gap-3 rounded-xl border border-line bg-panel p-3">
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-medium">{s.title}</div>
                <div className="mt-0.5 line-clamp-2 text-[12.5px] text-dim">{s.whatToFilm}</div>
                <div className="mt-1 text-[11px] text-mute">
                  {SHOT_KIND_LABELS[s.kind]}{s.emotion ? ` · ${s.emotion}` : ""}
                </div>
              </div>
              <button onClick={() => onRemove(s.title)} aria-label={`Forget ${s.title}`} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-mute hover:bg-white/10 hover:text-fg">
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-[12.5px] text-mute">None yet</p>
      )}
    </div>
  );
}
