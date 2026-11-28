import { Group, Panel, Separator, useDefaultLayout } from "react-resizable-panels";
import type { ReactNode } from "react";
import { cn } from "../lib/utils.ts";

export { Panel };

/** Resizable panel group whose layout is remembered across sessions. */
export function Split({
  id,
  orientation = "horizontal",
  className,
  children,
}: {
  id: string;
  orientation?: "horizontal" | "vertical";
  className?: string;
  children: ReactNode;
}) {
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({ id: `calliope:${id}`, storage: localStorage });
  return (
    <Group id={id} orientation={orientation} defaultLayout={defaultLayout} onLayoutChanged={onLayoutChanged} className={cn("min-h-0 min-w-0", className)}>
      {children}
    </Group>
  );
}

export function ResizeHandle({ vertical = false }: { vertical?: boolean }) {
  return (
    <Separator
      className={cn(
        "relative shrink-0 bg-border transition-colors hover:bg-accent data-[separator=active]:bg-accent",
        vertical ? "h-px" : "w-px",
      )}
    />
  );
}

/** Compact header row used at the top of panels and views. */
export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex h-9 shrink-0 items-center gap-2 border-b border-border px-3", className)}>{children}</div>;
}

export function PanelTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-b border-border px-3">
      <span className="truncate text-2xs font-semibold uppercase tracking-wider text-muted">{children}</span>
      {actions && <div className="flex items-center gap-0.5">{actions}</div>}
    </div>
  );
}

export function Section({ title, children, actions, className }: { title?: string; children: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <section className={cn("border-b border-border px-3 py-3", className)}>
      {(title || actions) && (
        <div className="mb-2 flex items-center justify-between gap-2">
          {title && <h3 className="text-xs font-semibold text-fg">{title}</h3>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex h-6 items-center rounded-[var(--radius)] border border-border p-px">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "h-full rounded-[var(--radius-sm)] px-2 text-xs transition-colors",
            o.value === value ? "bg-raised text-fg" : "text-muted hover:text-fg",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
