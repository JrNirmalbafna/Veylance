import {
  Activity,
  AlertTriangle,
  Cpu,
  FlaskConical,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Radio,
  Search,
  Settings,
  ShieldAlert,
  X,
} from "lucide-react";
import { NavLink } from "react-router-dom";
import { cn } from "@/lib/utils";

export interface NavItem {
  label: string;
  to: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    title: "Monitoring",
    items: [
      { label: "Overview", to: "/", icon: LayoutDashboard },
      { label: "Live Surveillance", to: "/live", icon: Radio },
    ],
  },
  {
    title: "Investigation",
    items: [
      { label: "Video Search", to: "/search", icon: Search },
      { label: "Investigation Lab", to: "/lab", icon: FlaskConical },
      { label: "Incident Center", to: "/incidents", icon: AlertTriangle },
    ],
  },
  {
    title: "Platform",
    items: [
      { label: "Analytics", to: "/analytics", icon: Activity },
      { label: "MLOps Center", to: "/mlops", icon: Cpu },
      { label: "Settings", to: "/settings", icon: Settings },
    ],
  },
];

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  openIncidentCount: number;
}

export function Sidebar({
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  openIncidentCount,
}: SidebarProps) {
  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col border-r border-[#293448] bg-[#111827] transition-all duration-200 lg:static lg:z-auto",
          collapsed ? "lg:w-[68px]" : "lg:w-[236px]",
          mobileOpen ? "w-[236px] translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
      >
        {/* Brand mark */}
        <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#293448] px-3.5">
          <div
            className={cn(
              "flex items-center gap-2.5 overflow-hidden",
              collapsed && "lg:w-full lg:justify-center"
            )}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[#6385FF]/35 bg-[#6385FF]/12 text-[#6385FF]">
              <ShieldAlert className="h-4 w-4" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-[13px] font-semibold tracking-[0.12em] text-[#F3F6FC]">
                  VEYLANCE
                </div>
                <div className="truncate text-[10px] font-medium tracking-wide text-[#94A3B8]">
                  See Beyond the Frame
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded p-1 text-[#94A3B8] hover:bg-[#1C2638] hover:text-[#F3F6FC] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Grouped Navigation */}
        <nav
          className={cn(
            "flex-1 space-y-4 px-2.5 py-3",
            collapsed ? "lg:overflow-visible overflow-y-auto" : "overflow-y-auto"
          )}
        >
          {NAV_GROUPS.map((group, groupIdx) => (
            <div key={group.title} className="space-y-1">
              {!collapsed ? (
                <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.08em] text-[#64748B]">
                  {group.title}
                </div>
              ) : (
                groupIdx > 0 && <div className="mx-2 my-2 h-px bg-[#293448]" />
              )}

              {group.items.map((item) => {
                const Icon = item.icon;
                const showCount = item.to === "/incidents" && openIncidentCount > 0;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === "/"}
                    onClick={onCloseMobile}
                    aria-label={item.label}
                    className={({ isActive }) =>
                      cn(
                        "group relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] font-medium transition-colors",
                        isActive
                          ? "border border-[#293448] bg-[#1C2638] text-[#F3F6FC]"
                          : "border border-transparent text-[#94A3B8] hover:bg-[#151D2E] hover:text-[#F3F6FC]",
                        collapsed && "lg:justify-center lg:px-0"
                      )
                    }
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <span className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-r bg-[#6385FF]" />
                        )}
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0 transition-colors",
                            isActive
                              ? "text-[#6385FF]"
                              : "text-[#94A3B8] group-hover:text-[#F3F6FC]"
                          )}
                        />
                        {!collapsed && (
                          <span className="flex-1 truncate">{item.label}</span>
                        )}
                        {!collapsed && showCount && (
                          <span className="rounded bg-[#F06470]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#F06470] tabular-nums">
                            {openIncidentCount}
                          </span>
                        )}
                        {collapsed && showCount && (
                          <span className="absolute right-2 top-2 hidden h-1.5 w-1.5 rounded-full bg-[#F06470] lg:block" />
                        )}
                        {collapsed && (
                          <span className="pointer-events-none absolute left-full top-1/2 z-50 ml-2.5 hidden -translate-y-1/2 whitespace-nowrap rounded-md border border-[#293448] bg-[#1C2638] px-2.5 py-1 text-xs font-medium text-[#F3F6FC] shadow-lg group-hover:lg:block">
                            {item.label}
                            {showCount ? ` (${openIncidentCount})` : ""}
                          </span>
                        )}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Collapse control */}
        <div className="hidden shrink-0 border-t border-[#293448] p-2.5 lg:block">
          <button
            type="button"
            onClick={onToggleCollapse}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="flex w-full items-center justify-center gap-2 rounded-md border border-[#293448] bg-[#151D2E] px-2.5 py-1.5 text-xs font-medium text-[#94A3B8] transition-colors hover:bg-[#1C2638] hover:text-[#F3F6FC]"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <>
                <PanelLeftClose className="h-4 w-4" />
                <span>Collapse Sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>
    </>
  );
}
