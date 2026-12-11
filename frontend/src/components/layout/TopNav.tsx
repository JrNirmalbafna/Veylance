import { useEffect, useRef, useState } from "react";
import {
  Bell,
  CheckCheck,
  ChevronRight,
  Menu,
  Search,
  Settings,
  User,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { useVeylance } from "@/context/VeylanceContext";
import { cn } from "@/lib/utils";

const ROUTE_TITLES: Record<string, { title: string; section: string }> = {
  "/": { title: "Overview", section: "Monitoring" },
  "/live": { title: "Live Surveillance", section: "Monitoring" },
  "/search": { title: "Video Search", section: "Investigation" },
  "/lab": { title: "Investigation Lab", section: "Investigation" },
  "/incidents": { title: "Incident Center", section: "Investigation" },
  "/analytics": { title: "Analytics", section: "Platform" },
  "/mlops": { title: "MLOps Center", section: "Platform" },
  "/settings": { title: "Settings", section: "Platform" },
};

interface TopNavProps {
  onOpenMobileMenu: () => void;
}

export function TopNav({ onOpenMobileMenu }: TopNavProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    inferenceProviderType,
  } = useVeylance();
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  const meta = ROUTE_TITLES[location.pathname] || {
    title: "Veylance",
    section: "Workspace",
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        navigate("/search");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const healthMeta =
    inferenceProviderType === "mock"
      ? { dot: "bg-[#F3B84B]", label: "Inference: Simulated Demo" }
      : inferenceProviderType === "disconnected"
        ? { dot: "bg-[#94A3B8]", label: "Inference: Standby (Offline)" }
        : { dot: "bg-[#6385FF]", label: "Inference: Interface Ready" };

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-[#293448] bg-[#111827] px-4 lg:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-md border border-[#293448] p-1.5 text-[#94A3B8] hover:bg-[#1C2638] hover:text-[#F3F6FC] lg:hidden"
          aria-label="Open navigation"
        >
          <Menu className="h-4 w-4" />
        </button>

        {/* Breadcrumb & current route */}
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs">
          <span className="hidden text-[#94A3B8] sm:inline">Veylance</span>
          <ChevronRight className="hidden h-3.5 w-3.5 text-[#64748B] sm:inline" />
          <span className="hidden text-[#94A3B8] md:inline">{meta.section}</span>
          <ChevronRight className="hidden h-3.5 w-3.5 text-[#64748B] md:inline" />
          <h1 className="truncate text-sm font-semibold text-[#F3F6FC]">{meta.title}</h1>
        </nav>
      </div>

      {/* Right actions */}
      <div className="flex items-center gap-2">
        {/* System & inference health indicator */}
        <Link
          to="/mlops"
          className="hidden items-center gap-2 rounded-md border border-[#293448] bg-[#151D2E] px-2.5 py-1.5 text-xs text-[#94A3B8] transition-colors hover:border-[#3A4863] hover:text-[#F3F6FC] md:flex"
          title="Inspect MLOps & Inference Readiness"
        >
          <span className={cn("h-2 w-2 rounded-full", healthMeta.dot)} />
          <span>{healthMeta.label}</span>
        </Link>

        {/* Global search shortcut */}
        <button
          type="button"
          onClick={() => navigate("/search")}
          className="flex h-8 items-center gap-2 rounded-md border border-[#293448] bg-[#151D2E] px-2.5 text-xs text-[#94A3B8] transition-colors hover:border-[#6385FF]/50 hover:text-[#F3F6FC]"
          title="Open Video Search (Ctrl+K)"
        >
          <Search className="h-3.5 w-3.5 text-[#6385FF]" />
          <span className="hidden sm:inline">Video Search</span>
          <kbd className="hidden rounded border border-[#293448] bg-[#0B1020] px-1.5 py-0.5 font-mono text-[10px] text-[#94A3B8] sm:inline">
            Ctrl+K
          </kbd>
        </button>

        {/* Notification center */}
        <div className="relative" ref={notifRef}>
          <button
            type="button"
            onClick={() => setNotifOpen((v) => !v)}
            className="relative flex h-8 w-8 items-center justify-center rounded-md border border-[#293448] bg-[#151D2E] text-[#94A3B8] transition-colors hover:bg-[#1C2638] hover:text-[#F3F6FC]"
            aria-label="Notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#F06470] px-1 font-mono text-[10px] font-semibold text-white tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 z-50 mt-2 w-[min(21rem,calc(100vw-1.5rem))] rounded-lg border border-[#293448] bg-[#151D2E] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#293448] px-3.5 py-2.5">
                <span className="text-xs font-semibold text-[#F3F6FC]">
                  Notification Center
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6385FF] hover:underline"
                  >
                    <CheckCheck className="h-3 w-3" /> Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-72 divide-y divide-[#293448] overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-[#94A3B8]">
                    All caught up—no alerts in queue.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        markNotificationRead(n.id);
                        if (n.route) {
                          navigate(n.route);
                          setNotifOpen(false);
                        }
                      }}
                      className={cn(
                        "flex w-full flex-col gap-1 px-3.5 py-2.5 text-left transition-colors hover:bg-[#1C2638]",
                        !n.read && "bg-[#6385FF]/5"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-medium text-[#F3F6FC]">
                          {n.title}
                        </span>
                        <Badge
                          variant={
                            n.severity === "critical"
                              ? "critical"
                              : n.severity === "high"
                                ? "warning"
                                : "muted"
                          }
                        >
                          {n.severity}
                        </Badge>
                      </div>
                      <p className="text-[11px] leading-snug text-[#94A3B8]">{n.detail}</p>
                      <span className="font-mono text-[10px] text-[#64748B]">
                        {n.timestamp}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* Settings shortcut */}
        <Link
          to="/settings"
          className="flex h-8 w-8 items-center justify-center rounded-md border border-[#293448] bg-[#151D2E] text-[#94A3B8] transition-colors hover:bg-[#1C2638] hover:text-[#F3F6FC]"
          title="Settings"
        >
          <Settings className="h-4 w-4" />
        </Link>

        {/* User profile */}
        <div className="hidden h-8 items-center gap-2 rounded-md border border-[#293448] bg-[#151D2E] px-2.5 sm:flex">
          <div className="flex h-5 w-5 items-center justify-center rounded-full bg-[#6385FF]/20 text-[#6385FF]">
            <User className="h-3 w-3" />
          </div>
          <span className="text-xs font-medium text-[#F3F6FC]">SecOps Lead</span>
        </div>
      </div>
    </header>
  );
}
