import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  label: string;
  value: string;
  subtext: string;
  icon: React.ReactNode;
  badge?: React.ReactNode;
  className?: string;
}

export function MetricCard({
  label,
  value,
  subtext,
  icon,
  badge,
  className,
}: MetricCardProps) {
  return (
    <Card className={cn("transition-colors hover:border-[#37455F]", className)}>
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-[#94A3B8]">{label}</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-[#293448] bg-[#111827]">
            {icon}
          </span>
        </div>
        <div className="mt-2.5 flex items-baseline justify-between gap-2">
          <span className="font-mono text-2xl font-semibold tracking-tight text-[#F3F6FC] tabular-nums">
            {value}
          </span>
          {badge}
        </div>
        <p className="mt-1.5 truncate text-[11px] text-[#94A3B8]">{subtext}</p>
      </CardContent>
    </Card>
  );
}

