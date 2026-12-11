import { useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { useVeylance } from "@/context/VeylanceContext";
import { Sidebar } from "./Sidebar";
import { TopNav } from "./TopNav";

export function AppShell() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const { incidents } = useVeylance();
  const location = useLocation();

  const isSearchPage = location.pathname === "/search";
  const openIncidentCount = incidents.filter(
    (i) => i.status === "open" || i.status === "investigating"
  ).length;

  // Video Search uses a clean, light, minimal navigation workspace
  // while keeping quick access back to the Command Center shell.
  if (isSearchPage) {
    return (
      <div className="search-theme min-h-screen bg-[#F8FAFC] text-[#202124]">
        <Outlet />
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#0B1020] text-[#F3F6FC]">
      <Sidebar
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        openIncidentCount={openIncidentCount}
      />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <TopNav onOpenMobileMenu={() => setMobileOpen(true)} />
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

