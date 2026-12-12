"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Aperture, Clapperboard, FolderOpen, LayoutPanelTop, Library, Settings, UserRound } from "lucide-react";
import clsx from "clsx";
import type { ReactNode } from "react";
import { useApp } from "@/lib/store";

const NAV = [
  { href: "/projects", label: "Projects", icon: FolderOpen },
  { href: "/director", label: "Director", icon: Clapperboard },
  { href: "/storyboard", label: "Storyboard", icon: LayoutPanelTop },
  { href: "/film", label: "Film", icon: Aperture },
  { href: "/library", label: "Library", icon: Library },
  { href: "/profile", label: "Profile", icon: UserRound },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { active, ready, toasts, integrations } = useApp();
  const immersive = pathname.startsWith("/film");

  return (
    <div className="min-h-dvh md:pl-[232px]">
      {/* Desktop rail */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[232px] flex-col border-r border-line bg-ink px-3 py-5 md:flex">
        <Link href="/projects" className="mb-8 flex items-center gap-2.5 px-2">
          <Logo />
          <span className="text-[15px] font-semibold tracking-tight">B-Roll Director</span>
        </Link>
        <nav className="flex flex-col gap-0.5" aria-label="Main">
          {NAV.map(({ href, label, icon: Icon }) => {
            const on = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={on ? "page" : undefined}
                className={clsx(
                  "flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13.5px] font-medium transition-colors",
                  on ? "bg-white/[0.08] text-fg" : "text-dim hover:bg-white/[0.04] hover:text-fg",
                )}
              >
                <Icon className="h-[17px] w-[17px]" strokeWidth={1.75} />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="mt-auto space-y-3 px-1">
          {active ? (
            <div className="rounded-xl border border-line p-3">
              <div className="label mb-1">Active project</div>
              <div className="line-clamp-2 text-[13px] font-medium leading-snug">{active.title}</div>
            </div>
          ) : null}
          <Link
            href="/settings"
            className={clsx(
              "flex h-9 items-center gap-3 rounded-lg px-2.5 text-[13.5px] font-medium transition-colors",
              pathname.startsWith("/settings") ? "bg-white/[0.08] text-fg" : "text-dim hover:text-fg",
            )}
          >
            <Settings className="h-[17px] w-[17px]" strokeWidth={1.75} />
            Settings
            <EngineDot on={!!integrations?.ai.configured} />
          </Link>
        </div>
      </aside>

      {/* Mobile top bar */}
      {!immersive ? (
        <header className="pt-safe sticky top-0 z-30 border-b border-line bg-ink/85 backdrop-blur-xl md:hidden">
          <div className="flex h-12 items-center justify-between px-4">
            <Link href="/projects" className="flex min-w-0 items-center gap-2">
              <Logo />
              <span className="truncate text-[14px] font-semibold">{active && !pathname.startsWith("/projects") ? active.title : "B-Roll Director"}</span>
            </Link>
            <Link href="/settings" aria-label="Settings" className="relative -mr-1 flex h-9 w-9 items-center justify-center rounded-lg text-dim">
              <Settings className="h-[18px] w-[18px]" strokeWidth={1.75} />
              <span className="absolute right-1.5 top-1.5">
                <EngineDot on={!!integrations?.ai.configured} />
              </span>
            </Link>
          </div>
        </header>
      ) : null}

      <main className={clsx(immersive ? "w-full pb-6 md:mx-auto md:max-w-[1180px] md:px-10 md:pb-16 md:pt-10" : "mx-auto w-full max-w-[1180px] px-4 pb-28 pt-5 md:px-10 md:pb-16 md:pt-10")}>
        {ready ? children : <Loading />}
      </main>

      {/* Mobile tab bar */}
      <nav aria-label="Main" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-ink/90 backdrop-blur-xl md:hidden">
        <div className="grid grid-cols-6">
          {NAV.map(({ href, label, icon: Icon }) => {
            const on = pathname.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={on ? "page" : undefined}
                className={clsx("flex h-[58px] flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors", on ? "text-fg" : "text-mute")}
              >
                <Icon className="h-5 w-5" strokeWidth={on ? 2 : 1.6} />
                {label}
              </Link>
            );
          })}
        </div>
      </nav>

      <div aria-live="polite" className={clsx("pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6", immersive ? "bottom-[150px]" : "bottom-[84px]")}>
        {toasts.map((t) => (
          <div
            key={t.id}
            className={clsx(
              "animate-fade-up pointer-events-auto max-w-md rounded-xl border px-4 py-2.5 text-[13.5px] shadow-2xl",
              t.tone === "error" ? "border-red-900/60 bg-[#1a0d0d] text-red-100" : "border-line-strong bg-raised text-fg",
            )}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}

function EngineDot({ on }: { on: boolean }) {
  return <span className={clsx("ml-auto inline-block h-1.5 w-1.5 rounded-full", on ? "bg-white" : "bg-neutral-600")} aria-hidden />;
}

export function Logo() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
      <rect x="1" y="1" width="22" height="22" rx="6" fill="#fff" />
      <rect x="8" y="5" width="8" height="14" rx="1.2" fill="none" stroke="#000" strokeWidth="1.6" />
      <circle cx="13.2" cy="9.3" r="1.6" fill="#000" />
    </svg>
  );
}

function Loading() {
  return (
    <div className="flex min-h-[50dvh] items-center justify-center">
      <div className="label animate-pulse">Loading studio…</div>
    </div>
  );
}
