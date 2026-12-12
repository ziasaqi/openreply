"use client";

import * as Dialog from "@radix-ui/react-dialog";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import clsx from "clsx";
import { X } from "lucide-react";
import { forwardRef, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";

export { clsx as cx };

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary: "bg-white text-black hover:bg-neutral-200 active:bg-neutral-300",
  secondary: "bg-raised text-fg border border-line hover:border-line-strong hover:bg-[#1c1c1c]",
  outline: "border border-line-strong text-fg hover:bg-white/5",
  ghost: "text-dim hover:text-fg hover:bg-white/5",
  danger: "text-red-300 border border-red-900/60 hover:bg-red-950/40",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5 rounded-lg",
  md: "h-10 px-4 text-sm gap-2 rounded-xl",
  lg: "h-12 px-5 text-[15px] gap-2 rounded-xl",
  icon: "h-9 w-9 rounded-lg justify-center",
};

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; loading?: boolean }
>(function Button({ className, variant = "secondary", size = "md", loading, children, disabled, ...rest }, ref) {
  return (
    <button
      ref={ref}
      className={clsx(
        "inline-flex shrink-0 select-none items-center font-medium transition-[background,color,border,transform,opacity] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40",
        variants[variant],
        sizes[size],
        className,
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
});

export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={clsx("inline-block h-3.5 w-3.5 animate-spin rounded-full border-[1.5px] border-current border-t-transparent", className)}
    />
  );
}

export function Chip({
  children,
  tone = "default",
  className,
  title,
}: {
  children: ReactNode;
  tone?: "default" | "solid" | "outline" | "muted";
  className?: string;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={clsx(
        "inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-md px-2 text-[11.5px] font-medium",
        tone === "default" && "bg-white/[0.07] text-neutral-200",
        tone === "solid" && "bg-white text-black",
        tone === "outline" && "border border-line-strong text-dim",
        tone === "muted" && "text-mute",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Label({ children, htmlFor, className }: { children: ReactNode; htmlFor?: string; className?: string }) {
  return (
    <label htmlFor={htmlFor} className={clsx("label mb-1.5 block", className)}>
      {children}
    </label>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return (
    <input
      ref={ref}
      className={clsx(
        "h-10 w-full rounded-xl border border-line bg-panel px-3 text-[15px] text-fg placeholder:text-mute transition-colors focus:border-neutral-500 focus:outline-none",
        className,
      )}
      {...rest}
    />
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, ...rest },
  ref,
) {
  return (
    <textarea
      ref={ref}
      className={clsx(
        "w-full rounded-xl border border-line bg-panel px-3 py-2.5 text-[15px] leading-relaxed text-fg placeholder:text-mute transition-colors focus:border-neutral-500 focus:outline-none",
        className,
      )}
      {...rest}
    />
  );
});

export function Select({
  value,
  onChange,
  options,
  id,
  className,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  options: readonly string[] | Array<{ value: string; label: string }>;
  id?: string;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <select
      id={id}
      aria-label={ariaLabel}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={clsx(
        "h-10 w-full appearance-none rounded-xl border border-line bg-panel px-3 text-[15px] text-fg focus:border-neutral-500 focus:outline-none",
        className,
      )}
    >
      {options.map((o) => {
        const opt = typeof o === "string" ? { value: o, label: o } : o;
        return (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        );
      })}
    </select>
  );
}

export function Switch({ checked, onChange, id, label }: { checked: boolean; onChange: (v: boolean) => void; id?: string; label?: string }) {
  return (
    <SwitchPrimitive.Root
      id={id}
      aria-label={label}
      checked={checked}
      onCheckedChange={onChange}
      className="relative h-6 w-10 shrink-0 rounded-full border border-line-strong bg-raised transition-colors data-[state=checked]:border-white data-[state=checked]:bg-white"
    >
      <SwitchPrimitive.Thumb className="block h-4 w-4 translate-x-1 rounded-full bg-neutral-400 transition-transform duration-200 data-[state=checked]:translate-x-[19px] data-[state=checked]:bg-black" />
    </SwitchPrimitive.Root>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  className,
  size = "md",
  ariaLabel,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: ReactNode; disabled?: boolean }>;
  className?: string;
  size?: "sm" | "md";
  ariaLabel?: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={clsx("flex rounded-xl border border-line bg-panel p-0.5", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={clsx(
            "flex-1 whitespace-nowrap rounded-[10px] font-medium transition-all duration-200 disabled:opacity-30",
            size === "sm" ? "h-7 px-2 text-[12px]" : "h-9 px-3 text-[13px]",
            value === o.value ? "bg-white text-black shadow-sm" : "text-dim hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  side = "right",
  wide,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  side?: "right" | "center";
  wide?: boolean;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="animate-overlay-in fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px]" />
        <Dialog.Content
          className={clsx(
            "animate-sheet-in fixed z-50 flex flex-col border-line bg-ink focus:outline-none",
            side === "right"
              ? clsx("inset-0 md:inset-y-0 md:left-auto md:right-0 md:border-l", wide ? "md:w-[760px]" : "md:w-[520px]")
              : "inset-x-0 bottom-0 max-h-[92dvh] rounded-t-2xl border-t md:inset-auto md:left-1/2 md:top-1/2 md:w-[480px] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:border",
          )}
        >
          <div className="pt-safe flex items-start justify-between gap-3 border-b border-line px-5 py-4">
            <div className="min-w-0">
              <Dialog.Title className="truncate text-[15px] font-semibold">{title}</Dialog.Title>
              {description ? <Dialog.Description className="mt-0.5 text-[13px] text-dim">{description}</Dialog.Description> : <Dialog.Description className="sr-only">Details</Dialog.Description>}
            </div>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close">
                <X className="h-4 w-4" />
              </Button>
            </Dialog.Close>
          </div>
          <div className="pb-safe flex-1 overflow-y-auto">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: ReactNode; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-line px-6 py-14 text-center">
      {icon ? <div className="mb-4 text-mute">{icon}</div> : null}
      <h3 className="text-[15px] font-semibold">{title}</h3>
      {body ? <p className="mt-1.5 max-w-sm text-[13.5px] leading-relaxed text-dim">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={clsx("h-1 overflow-hidden rounded-full bg-white/10", className)} role="progressbar" aria-valuenow={Math.round(value * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-white transition-[width] duration-500" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

export function PageHeader({ eyebrow, title, actions, children }: { eyebrow?: ReactNode; title: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-3 md:mb-8 md:flex-row md:items-end md:justify-between">
      <div className="min-w-0">
        {eyebrow ? <div className="label mb-2">{eyebrow}</div> : null}
        <h1 className="truncate text-[26px] font-semibold tracking-[-0.02em] md:text-[32px]">{title}</h1>
        {children}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function Notice({ children, tone = "default", action }: { children: ReactNode; tone?: "default" | "warn"; action?: ReactNode }) {
  return (
    <div
      className={clsx(
        "flex flex-col gap-3 rounded-xl border px-4 py-3 text-[13.5px] leading-relaxed sm:flex-row sm:items-center sm:justify-between",
        tone === "warn" ? "border-amber-900/50 bg-amber-950/20 text-amber-100/90" : "border-line bg-panel text-dim",
      )}
    >
      <div>{children}</div>
      {action}
    </div>
  );
}
