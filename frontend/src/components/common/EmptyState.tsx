import * as React from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-md border border-dashed border-[#293448] bg-[#111827]/60 px-6 py-8 text-center",
        className
      )}
    >
      <div className="flex h-10 w-10 items-center justify-center rounded-md border border-[#293448] bg-[#151D2E] text-[#94A3B8]">
        {icon}
      </div>
      <h4 className="mt-3 text-xs font-semibold text-[#F3F6FC]">{title}</h4>
      <p className="mt-1 max-w-sm text-[11px] leading-relaxed text-[#94A3B8]">
        {description}
      </p>
      {action && <div className="mt-3.5">{action}</div>}
    </div>
  );
}

