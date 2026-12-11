import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6385FF] disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-[#6385FF] text-white hover:bg-[#5274F0]",
        secondary: "bg-[#1C2638] text-[#F3F6FC] border border-[#293448] hover:bg-[#243147]",
        outline: "border border-[#293448] bg-transparent text-[#F3F6FC] hover:bg-[#1C2638]",
        ghost: "text-[#94A3B8] hover:bg-[#1C2638] hover:text-[#F3F6FC]",
        destructive: "bg-[#F06470]/15 text-[#F06470] border border-[#F06470]/35 hover:bg-[#F06470]/25",
        success: "bg-[#36C995]/15 text-[#36C995] border border-[#36C995]/35 hover:bg-[#36C995]/25",
      },
      size: {
        default: "h-9 px-3.5 py-2",
        sm: "h-8 px-2.5 text-xs",
        lg: "h-10 px-5",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
);
Button.displayName = "Button";

