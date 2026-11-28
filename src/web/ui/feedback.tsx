import { atom, useAtomValue, useSetAtom } from "jotai";
import { AlertCircle, CheckCircle2, Info, Loader2, X } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../lib/utils.ts";

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cn("size-3.5 animate-spin text-muted", className)} />;
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex h-full min-h-24 items-center justify-center gap-2 text-sm text-muted">
      <Spinner /> {label}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex h-full min-h-32 flex-col items-center justify-center gap-2 px-6 text-center">
      <div className="text-sm font-medium text-fg">{title}</div>
      {children && <div className="max-w-sm text-xs text-muted">{children}</div>}
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}

export function Notice({ tone = "info", children, className }: { tone?: "info" | "error" | "warn" | "ok"; children: ReactNode; className?: string }) {
  const Icon = tone === "error" ? AlertCircle : tone === "ok" ? CheckCircle2 : Info;
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-[var(--radius)] border px-2 py-1.5 text-xs",
        tone === "error" && "border-danger/40 text-danger",
        tone === "warn" && "border-warn/40 text-warn",
        tone === "ok" && "border-ok/40 text-ok",
        tone === "info" && "border-border text-muted",
        className,
      )}
    >
      <Icon className="mt-px size-3.5 shrink-0" />
      <div className="min-w-0 break-words">{children}</div>
    </div>
  );
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "accent" | "ok" | "warn" | "danger"; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-4 items-center rounded-[var(--radius-sm)] border px-1 text-2xs font-medium leading-none whitespace-nowrap",
        tone === "neutral" && "border-border text-muted",
        tone === "accent" && "border-accent/50 text-accent",
        tone === "ok" && "border-ok/40 text-ok",
        tone === "warn" && "border-warn/40 text-warn",
        tone === "danger" && "border-danger/40 text-danger",
        className,
      )}
    >
      {children}
    </span>
  );
}

// ---------------------------------------------------------------- toasts

type Toast = { id: number; tone: "info" | "error" | "ok"; message: string };
const toastsAtom = atom<Toast[]>([]);
let seq = 0;

export function useToast() {
  const set = useSetAtom(toastsAtom);
  return (message: string, tone: Toast["tone"] = "info") => {
    const id = ++seq;
    set((t) => [...t.slice(-3), { id, tone, message }]);
    setTimeout(() => set((t) => t.filter((x) => x.id !== id)), tone === "error" ? 8000 : 3500);
  };
}

export function Toasts() {
  const toasts = useAtomValue(toastsAtom);
  const set = useSetAtom(toastsAtom);
  return (
    <div className="pointer-events-none fixed right-3 bottom-8 z-50 flex w-80 flex-col gap-1.5">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={cn(
            "pointer-events-auto flex items-start gap-2 rounded-[var(--radius-md)] border bg-surface px-2.5 py-2 text-xs shadow-lg shadow-black/25",
            t.tone === "error" ? "border-danger/50" : "border-border",
          )}
        >
          {t.tone === "error" ? <AlertCircle className="size-3.5 shrink-0 text-danger" /> : t.tone === "ok" ? <CheckCircle2 className="size-3.5 shrink-0 text-ok" /> : <Info className="size-3.5 shrink-0 text-muted" />}
          <div className="min-w-0 flex-1 break-words text-fg">{t.message}</div>
          <button className="text-faint hover:text-fg" onClick={() => set((x) => x.filter((y) => y.id !== t.id))}>
            <X className="size-3" />
          </button>
        </div>
      ))}
    </div>
  );
}
