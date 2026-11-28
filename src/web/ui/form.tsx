import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { useEffect, useRef } from "react";
import { cn } from "../lib/utils.ts";

const control =
  "w-full rounded-[var(--radius)] border border-border bg-surface px-2 text-sm text-fg placeholder:text-faint hover:border-border-strong focus:border-accent focus:outline-none disabled:opacity-50";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(control, "h-7", className)} {...props} />;
}

/** Textarea that grows with its content (bounded by maxRows). */
export function Textarea({
  className,
  autoGrow = true,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { autoGrow?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !autoGrow) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, 480)}px`;
  }, [props.value, autoGrow]);
  return <textarea ref={ref} className={cn(control, "min-h-14 resize-y py-1.5 leading-snug", className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(control, "h-7 pr-6", className)} {...props}>
      {children}
    </select>
  );
}

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1", className)}>
      <span className="text-2xs font-medium uppercase tracking-wide text-muted">{label}</span>
      {children}
      {hint && <span className="text-2xs text-faint">{hint}</span>}
    </label>
  );
}

export function Checkbox({ label, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }) {
  return (
    <label className={cn("inline-flex items-center gap-1.5 text-sm text-fg", className)}>
      <input type="checkbox" className="size-3.5 accent-[var(--accent)]" {...props} />
      {label}
    </label>
  );
}

/** Number input that keeps the raw string while editing and commits valid numbers. */
export function NumberInput({
  value,
  onValue,
  min,
  max,
  step,
  className,
  allowEmpty,
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "min" | "max"> & {
  value: number | null;
  onValue: (v: number | null) => void;
  min?: number;
  max?: number;
  allowEmpty?: boolean;
}) {
  return (
    <Input
      type="number"
      inputMode="decimal"
      value={value ?? ""}
      min={min}
      max={max}
      step={step}
      className={cn("tabular-nums", className)}
      onChange={(e) => {
        if (e.target.value === "") return allowEmpty ? onValue(null) : undefined;
        const n = Number(e.target.value);
        if (!Number.isFinite(n)) return;
        onValue(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n)));
      }}
      {...props}
    />
  );
}
