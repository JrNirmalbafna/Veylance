import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { VeylanceProvider } from "@/context/VeylanceContext";
import { AnalyticsPage } from "@/pages/AnalyticsPage";
import { IncidentCenterPage } from "@/pages/IncidentCenterPage";
import { InvestigationLabPage } from "@/pages/InvestigationLabPage";
import { LiveSurveillancePage } from "@/pages/LiveSurveillancePage";
import { MLOpsCenterPage } from "@/pages/MLOpsCenterPage";
import { OverviewPage } from "@/pages/OverviewPage";
import { SettingsPage } from "@/pages/SettingsPage";
import { VideoSearchPage } from "@/pages/VideoSearchPage";

export function App() {
  return (
    <VeylanceProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<OverviewPage />} />
            <Route path="/live" element={<LiveSurveillancePage />} />
            <Route path="/search" element={<VideoSearchPage />} />
            <Route path="/lab" element={<InvestigationLabPage />} />
            <Route path="/incidents" element={<IncidentCenterPage />} />
            <Route path="/analytics" element={<AnalyticsPage />} />
            <Route path="/mlops" element={<MLOpsCenterPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </VeylanceProvider>
  );
}

export default App;

