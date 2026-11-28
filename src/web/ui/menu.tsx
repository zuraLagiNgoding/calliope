import { DropdownMenu, Tooltip as T } from "radix-ui";
import type { ReactNode } from "react";
import { cn } from "../lib/utils.ts";

export type MenuItem = { label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean } | "separator";

export function Menu({ trigger, items, align = "end" }: { trigger: ReactNode; items: MenuItem[]; align?: "start" | "end" }) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align={align}
          sideOffset={4}
          className="z-50 min-w-40 rounded-[var(--radius-md)] border border-border bg-surface p-1 text-sm shadow-lg shadow-black/20"
        >
          {items.map((it, i) =>
            it === "separator" ? (
              <DropdownMenu.Separator key={i} className="my-1 h-px bg-border" />
            ) : (
              <DropdownMenu.Item
                key={`${i}:${it.label}`}
                disabled={it.disabled ?? false}
                onSelect={it.onSelect}
                className={cn(
                  "flex h-6 cursor-default items-center gap-2 rounded-[var(--radius-sm)] px-2 outline-none select-none data-[disabled]:opacity-40 data-[highlighted]:bg-raised [&_svg]:size-3.5 [&_svg]:text-muted",
                  it.danger && "text-danger [&_svg]:text-danger",
                )}
              >
                {it.icon}
                {it.label}
              </DropdownMenu.Item>
            ),
          )}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function Tooltip({ content, children, side = "right" }: { content: ReactNode; children: ReactNode; side?: "right" | "top" | "bottom" }) {
  return (
    <T.Root delayDuration={350}>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={6} className="z-50 rounded-[var(--radius)] border border-border bg-surface px-2 py-1 text-xs text-fg shadow-md">
          {content}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}

export const TooltipProvider = T.Provider;
