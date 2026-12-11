import React, { createContext, useContext, useState } from "react";
import { DEMO_NOTIFICATIONS } from "@/data/demoData";
import { incidentService } from "@/services/incidentService";
import { DEFAULT_BACKEND_CONFIG } from "@/services/mlopsService";
import type {
  BackendEndpointsConfig,
  Incident,
  IncidentStatus,
  InferenceProviderType,
  NotificationItem,
  RestrictedZone,
} from "@/types/veylance";

interface VeylanceContextValue {
  incidents: Incident[];
  addIncident: (incident: Incident) => void;
  updateIncidentStatus: (id: string, status: IncidentStatus) => void;
  updateIncidentNotes: (id: string, notes: string) => void;
  notifications: NotificationItem[];
  markNotificationRead: (id: string) => void;
  markAllNotificationsRead: () => void;
  addNotification: (item: Omit<NotificationItem, "id" | "read" | "timestamp">) => void;
  backendConfig: BackendEndpointsConfig;
  updateBackendConfig: (patch: Partial<BackendEndpointsConfig>) => void;
  inferenceProviderType: InferenceProviderType;
  setInferenceProviderType: (type: InferenceProviderType) => void;
  restrictedZones: RestrictedZone[];
  setRestrictedZones: React.Dispatch<React.SetStateAction<RestrictedZone[]>>;
  searchHistory: string[];
  addSearchHistory: (query: string) => void;
  clearSearchHistory: () => void;
}

const VeylanceContext = createContext<VeylanceContextValue | null>(null);

const INITIAL_ZONES: RestrictedZone[] = [
  {
    id: "zone-alpha",
    name: "Zone A · Perimeter Entry",
    bbox: { x: 0.52, y: 0.18, width: 0.36, height: 0.62 },
    active: true,
    severity: "critical",
    color: "#F06470",
    createdAt: "Preset",
  },
];

const INITIAL_SEARCH_HISTORY = [
  "Person entering restricted area",
  "Someone carrying a backpack",
  "Red vehicle near entrance",
];

export function VeylanceProvider({ children }: { children: React.ReactNode }) {
  const [incidents, setIncidents] = useState<Incident[]>(() =>
    incidentService.listIncidents()
  );
  const [notifications, setNotifications] = useState<NotificationItem[]>(DEMO_NOTIFICATIONS);
  const [backendConfig, setBackendConfig] =
    useState<BackendEndpointsConfig>(DEFAULT_BACKEND_CONFIG);
  const [inferenceProviderType, setInferenceProviderType] =
    useState<InferenceProviderType>("disconnected");
  const [restrictedZones, setRestrictedZones] = useState<RestrictedZone[]>(INITIAL_ZONES);
  const [searchHistory, setSearchHistory] = useState<string[]>(INITIAL_SEARCH_HISTORY);

  const addIncident = (incident: Incident) => {
    setIncidents([...incidentService.addIncident(incident)]);
  };

  const updateIncidentStatus = (id: string, status: IncidentStatus) => {
    setIncidents([...incidentService.updateIncidentStatus(id, status)]);
  };

  const updateIncidentNotes = (id: string, notes: string) => {
    setIncidents([...incidentService.updateIncidentNotes(id, notes)]);
  };

  const markNotificationRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
  };

  const markAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  };

  const addNotification = (item: Omit<NotificationItem, "id" | "read" | "timestamp">) => {
    setNotifications((prev) => [
      {
        ...item,
        id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        read: false,
        timestamp: "Just now",
      },
      ...prev.slice(0, 14),
    ]);
  };

  const updateBackendConfig = (patch: Partial<BackendEndpointsConfig>) => {
    setBackendConfig((prev) => ({ ...prev, ...patch }));
  };

  const addSearchHistory = (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearchHistory((prev) => [
      trimmed,
      ...prev.filter((q) => q.toLowerCase() !== trimmed.toLowerCase()),
    ].slice(0, 8));
  };

  const clearSearchHistory = () => setSearchHistory([]);

  return (
    <VeylanceContext.Provider
      value={{
        incidents,
        addIncident,
        updateIncidentStatus,
        updateIncidentNotes,
        notifications,
        markNotificationRead,
        markAllNotificationsRead,
        addNotification,
        backendConfig,
        updateBackendConfig,
        inferenceProviderType,
        setInferenceProviderType,
        restrictedZones,
        setRestrictedZones,
        searchHistory,
        addSearchHistory,
        clearSearchHistory,
      }}
    >
      {children}
    </VeylanceContext.Provider>
  );
}

export function useVeylance() {
  const ctx = useContext(VeylanceContext);
  if (!ctx) throw new Error("useVeylance must be used within VeylanceProvider");
  return ctx;
}

