import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium tracking-tight border",
  {
    variants: {
      variant: {
        default: "bg-[#1C2638] text-[#F3F6FC] border-[#293448]",
        accent: "bg-[#6385FF]/15 text-[#8AA4FF] border-[#6385FF]/30",
        success: "bg-[#36C995]/12 text-[#36C995] border-[#36C995]/30",
        warning: "bg-[#F3B84B]/12 text-[#F3B84B] border-[#F3B84B]/30",
        critical: "bg-[#F06470]/12 text-[#F06470] border-[#F06470]/30",
        muted: "bg-[#111827] text-[#94A3B8] border-[#293448]",
        demo: "bg-[#F3B84B]/10 text-[#F3B84B] border-[#F3B84B]/25 font-mono uppercase tracking-wider text-[10px]",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

