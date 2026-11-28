import { cva, type VariantProps } from "class-variance-authority";
import type { ButtonHTMLAttributes } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "../lib/utils.ts";

const button = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-[var(--radius)] text-sm font-medium select-none transition-colors disabled:pointer-events-none disabled:opacity-45 [&_svg]:size-3.5 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-accent text-accent-fg hover:brightness-110",
        secondary: "bg-raised text-fg border border-border hover:border-border-strong",
        ghost: "text-muted hover:text-fg hover:bg-raised",
        outline: "border border-border text-fg hover:bg-raised",
        danger: "text-danger border border-border hover:bg-danger/10",
      },
      size: {
        sm: "h-6 px-2 text-xs",
        md: "h-7 px-2.5",
        icon: "size-6",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

type Props = ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof button> & { loading?: boolean };

export function Button({ className, variant, size, loading, children, disabled, type = "button", ...props }: Props) {
  return (
    <button type={type} className={cn(button({ variant, size }), className)} disabled={disabled || loading} {...props}>
      {loading && <Loader2 className="animate-spin" />}
      {children}
    </button>
  );
}
