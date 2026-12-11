import { useEffect, useRef, useState } from "react";
import {
  AlertOctagon,
  Camera,
  CameraOff,
  Cpu,
  Eye,
  EyeOff,
  Maximize,
  MonitorPlay,
  Minimize,
  Pause,
  Pencil,
  Play,
  Plus,
  PlusSquare,
  ShieldAlert,
  Trash2,
  Video,
} from "lucide-react";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useVeylance } from "@/context/VeylanceContext";
import { cameraService } from "@/services/cameraService";
import {
  createInferenceProvider,
  type InferenceProvider,
} from "@/services/inferenceService";
import type {
  BoundingBox,
  CameraConnectionState,
  CameraDeviceInfo,
  DetectedObject,
  InferenceFrameResult,
  InferenceProviderType,
  RestrictedZone,
} from "@/types/veylance";

export function LiveSurveillancePage() {
  const {
    inferenceProviderType,
    setInferenceProviderType,
    restrictedZones,
    setRestrictedZones,
    backendConfig,
    addNotification,
  } = useVeylance();

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const providerRef = useRef<InferenceProvider>(
    createInferenceProvider(inferenceProviderType, `${backendConfig.fastApiUrl}/api/v1/infer`)
  );
  const frameCounterRef = useRef(0);
  const lastZoneAlertRef = useRef<Record<string, number>>({});

  const [cameraState, setCameraState] = useState<CameraConnectionState>("idle");
  const [syntheticCameraActive, setSyntheticCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<CameraDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [monitoringActive, setMonitoringActive] = useState(false);
  const [fps, setFps] = useState(0);
  const [latencyMs, setLatencyMs] = useState(0);
  const [latestResult, setLatestResult] = useState<InferenceFrameResult | null>(null);
  const [viewportFullscreen, setViewportFullscreen] = useState(false);
  const [eventLog, setEventLog] = useState<
    Array<{
      id: string;
      message: string;
      category: string;
      confidence: number;
      trackId: string;
      timestamp: string;
      isSimulated: boolean;
    }>
  >([]);

  // Zone drawing state
  const [drawingMode, setDrawingMode] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [draftBox, setDraftBox] = useState<BoundingBox | null>(null);
  const [newZoneName, setNewZoneName] = useState("Restricted Perimeter");
  const [editingZoneId, setEditingZoneId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const provider = createInferenceProvider(
      inferenceProviderType,
      `${backendConfig.fastApiUrl}/api/v1/infer`
    );
    providerRef.current = provider;
    provider.initialize().then(() => {
      if (!cancelled) {
        setLatestResult((prev) =>
          prev ? { ...prev, providerStatus: provider.getStatus() } : null
        );
      }
    });
    return () => {
      cancelled = true;
      provider.dispose();
    };
  }, [inferenceProviderType, backendConfig.fastApiUrl]);

  useEffect(() => {
    return () => {
      cameraService.stopStream(streamRef.current);
    };
  }, []);

  useEffect(() => {
    const syncFullscreenState = () => {
      setViewportFullscreen(document.fullscreenElement === viewportRef.current);
    };
    document.addEventListener("fullscreenchange", syncFullscreenState);
    return () => document.removeEventListener("fullscreenchange", syncFullscreenState);
  }, []);

  const handleToggleViewportFullscreen = async () => {
    try {
      if (document.fullscreenElement === viewportRef.current) {
        await document.exitFullscreen();
      } else {
        await viewportRef.current?.requestFullscreen();
      }
    } catch (error) {
      setCameraError(error instanceof Error ? error.message : "Could not open fullscreen view.");
    }
  };

  const handleEnableCamera = async () => {
    setCameraState("requesting");
    setCameraError(null);
    setSyntheticCameraActive(false);
    try {
      cameraService.stopStream(streamRef.current);
      const handle = await cameraService.startWebcam(selectedDeviceId || undefined);
      streamRef.current = handle.stream;
      if (videoRef.current) {
        videoRef.current.srcObject = handle.stream;
        await videoRef.current.play();
      }
      const list = await cameraService.listVideoDevices();
      setDevices(list);
      if (!selectedDeviceId && handle.deviceId) {
        setSelectedDeviceId(handle.deviceId);
      }
      setCameraState("active");
      setMonitoringActive(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Camera access denied or no webcam device found.";
      const isDenied =
        msg.toLowerCase().includes("denied") || msg.toLowerCase().includes("permission");
      setCameraState(isDenied ? "denied" : "error");
      setCameraError(msg);
      setMonitoringActive(false);
    }
  };

  const handleStartSyntheticBackdrop = () => {
    cameraService.stopStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraError(null);
    setSyntheticCameraActive(true);
    setCameraState("active");
    setMonitoringActive(true);
  };

  const handleStopCamera = () => {
    cameraService.stopStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setSyntheticCameraActive(false);
    setCameraState("idle");
    setMonitoringActive(false);
    setFps(0);
    setLatencyMs(0);
    setLatestResult(null);
  };

  const handleToggleMonitoring = () => {
    if (cameraState !== "active" && cameraState !== "paused") return;
    if (monitoringActive) {
      if (!syntheticCameraActive) videoRef.current?.pause();
      setMonitoringActive(false);
      setCameraState("paused");
    } else {
      if (!syntheticCameraActive) videoRef.current?.play().catch(() => {});
      setMonitoringActive(true);
      setCameraState("active");
    }
  };

  useEffect(() => {
    let rafTimer: number | null = null;
    let lastTick = performance.now();
    const frameTimes: number[] = [];

    const tick = async () => {
      const canvas = canvasRef.current;
      const video = videoRef.current;

      if (canvas) {
        const rect = canvas.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const targetW = Math.round(rect.width);
          const targetH = Math.round(rect.height);
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
        }
      }

      if (monitoringActive && cameraState === "active") {
        frameCounterRef.current += 1;
        const result = await providerRef.current.analyzeFrame(
          syntheticCameraActive ? null : video,
          restrictedZones,
          frameCounterRef.current
        );

        setLatestResult(result);
        setLatencyMs(result.latencyMs);

        const now = performance.now();
        const delta = now - lastTick;
        lastTick = now;
        if (delta > 0) {
          frameTimes.push(1000 / delta);
          if (frameTimes.length > 10) frameTimes.shift();
          const avgFps = frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length;
          setFps(Math.min(30, Math.round(avgFps)));
        }

        if (result.zoneBreaches.length > 0) {
          const tsNow = Date.now();
          result.zoneBreaches.forEach((b) => {
            const prevTs = lastZoneAlertRef.current[b.zoneId] || 0;
            if (tsNow - prevTs > 6000) {
              lastZoneAlertRef.current[b.zoneId] = tsNow;
              const entry = {
                id: `ev-${tsNow}-${b.trackId}`,
                message: `Restricted zone "${b.zoneName}" entered by ${b.objectLabel}`,
                category: "intrusion",
                confidence: b.confidence,
                trackId: b.trackId,
                timestamp: new Date().toLocaleTimeString(),
                isSimulated: b.isSimulated,
              };
              setEventLog((prev) => [entry, ...prev].slice(0, 20));
              addNotification({
                title: `${b.isSimulated ? "[Simulated] " : ""}Zone Intrusion: ${b.zoneName}`,
                detail: `${b.objectLabel} (${b.trackId}) intersected restricted perimeter.`,
                severity: "high",
                route: "/live",
              });
            }
          });
        }

        drawOverlay(
          canvas,
          result.detections,
          restrictedZones,
          draftBox,
          syntheticCameraActive,
          frameCounterRef.current
        );
      } else {
        drawOverlay(
          canvas,
          [],
          restrictedZones,
          draftBox,
          syntheticCameraActive,
          frameCounterRef.current
        );
      }
    };

    const intervalId = window.setInterval(() => {
      rafTimer = window.requestAnimationFrame(() => {
        void tick();
      });
    }, 100);

    return () => {
      window.clearInterval(intervalId);
      if (rafTimer) window.cancelAnimationFrame(rafTimer);
    };
  }, [
    monitoringActive,
    cameraState,
    restrictedZones,
    draftBox,
    syntheticCameraActive,
    addNotification,
  ]);

  const getNormalizedPoint = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawingMode) return;
    const pt = getNormalizedPoint(e);
    setDragStart(pt);
    setDraftBox({ x: pt.x, y: pt.y, width: 0, height: 0 });
  };

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!drawingMode || !dragStart) return;
    const pt = getNormalizedPoint(e);
    setDraftBox({
      x: Math.min(dragStart.x, pt.x),
      y: Math.min(dragStart.y, pt.y),
      width: Math.abs(pt.x - dragStart.x),
      height: Math.abs(pt.y - dragStart.y),
    });
  };

  const handleCanvasMouseUp = () => {
    if (!drawingMode || !draftBox) {
      setDragStart(null);
      return;
    }
    if (draftBox.width > 0.04 && draftBox.height > 0.04) {
      const created: RestrictedZone = {
        id: `zone-${Date.now()}`,
        name: newZoneName.trim() || `Zone ${restrictedZones.length + 1}`,
        bbox: draftBox,
        active: true,
        severity: "critical",
        color: "#F06470",
        createdAt: new Date().toLocaleTimeString(),
      };
      setRestrictedZones((prev) => [...prev, created]);
      setNewZoneName(`Zone ${restrictedZones.length + 2}`);
    }
    setDragStart(null);
    setDraftBox(null);
    setDrawingMode(false);
  };

  const handleAddSampleZone = () => {
    setRestrictedZones((prev) => [
      ...prev,
      {
        id: `zone-${Date.now()}`,
        name: `Zone ${prev.length + 1} · Entryway`,
        bbox: { x: 0.28, y: 0.22, width: 0.38, height: 0.54 },
        active: true,
        severity: "critical",
        color: "#F06470",
        createdAt: new Date().toLocaleTimeString(),
      },
    ]);
  };

  const providerStatus = providerRef.current.getStatus();
  const detections = latestResult?.detections || [];
  const peopleCount = detections.filter((d) => d.label === "person").length;
  const objectCount = detections.filter((d) => d.label !== "person").length;

  return (
    <div className="mx-auto max-w-[1440px] space-y-4">
      <PageHeader
        title="Live Surveillance"
        description="Real-time browser webcam feed with interactive restricted-zone geometry and hot-swappable inference providers."
        badge={
          inferenceProviderType === "mock" ? (
            <Badge variant="warning">Simulated Detections Active</Badge>
          ) : (
            <Badge variant="muted">{providerStatus.label}</Badge>
          )
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "disconnected", label: "Model Not Connected" },
                { id: "mock", label: "Simulated Demo" },
                { id: "onnx-web", label: "ONNX Web" },
                { id: "fastapi-remote", label: "FastAPI Remote" },
              ] as Array<{ id: InferenceProviderType; label: string }>
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setInferenceProviderType(opt.id)}
                className={`rounded-md border px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
                  inferenceProviderType === opt.id
                    ? "border-[#6385FF] bg-[#6385FF]/20 text-[#F3F6FC]"
                    : "border-[#293448] bg-[#151D2E] text-[#94A3B8] hover:text-[#F3F6FC]"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        }
      />

      {/* Explicit ML State Banner */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-md border px-3.5 py-2.5 text-xs ${
          inferenceProviderType === "mock"
            ? "border-[#F3B84B]/40 bg-[#F3B84B]/10"
            : inferenceProviderType === "disconnected"
              ? "border-[#293448] bg-[#151D2E]"
              : "border-[#6385FF]/40 bg-[#6385FF]/10"
        }`}
      >
        <div className="flex items-center gap-2.5">
          <Cpu
            className={`h-4 w-4 shrink-0 ${
              inferenceProviderType === "mock"
                ? "text-[#F3B84B]"
                : inferenceProviderType === "disconnected"
                  ? "text-[#94A3B8]"
                  : "text-[#6385FF]"
            }`}
          />
          <div>
            <span className="font-semibold text-[#F3F6FC]">{providerStatus.label}: </span>
            <span className="text-[#94A3B8]">{providerStatus.message}</span>
          </div>
        </div>
        {inferenceProviderType === "mock" && (
          <Badge variant="warning">NOT REAL ML INFERENCE</Badge>
        )}
      </div>

      {/* Main Surveillance Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Camera Preview & Zones */}
        <div className="space-y-4 lg:col-span-8">
          <Card>
            <CardHeader className="flex-wrap">
              <div className="flex items-center gap-2.5">
                <Video className="h-4 w-4 text-[#6385FF]" />
                <CardTitle>Camera Stream Viewport</CardTitle>
                <Badge
                  variant={
                    cameraState === "active"
                      ? syntheticCameraActive
                        ? "warning"
                        : "success"
                      : cameraState === "denied" || cameraState === "error"
                        ? "critical"
                        : "muted"
                  }
                >
                  {cameraState === "active"
                    ? syntheticCameraActive
                      ? "SYNTHETIC FEED"
                      : "WEBCAM LIVE"
                    : cameraState === "paused"
                      ? "PAUSED"
                      : cameraState === "requesting"
                        ? "REQUESTING"
                        : cameraState === "denied"
                          ? "PERMISSION DENIED"
                          : "IDLE"}
                </Badge>
              </div>

              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
                <span className="rounded border border-[#293448] bg-[#111827] px-2 py-0.5 text-[#94A3B8]">
                  FPS <strong className="text-[#F3F6FC]">{fps}</strong>
                </span>
                <span className="rounded border border-[#293448] bg-[#111827] px-2 py-0.5 text-[#94A3B8]">
                  Latency <strong className="text-[#F3F6FC]">{latencyMs} ms</strong>
                </span>
                <span className="rounded border border-[#293448] bg-[#111827] px-2 py-0.5 text-[#94A3B8]">
                  {monitoringActive ? (
                    <strong className="text-[#36C995]">Monitoring</strong>
                  ) : (
                    <strong className="text-[#94A3B8]">Standby</strong>
                  )}
                </span>
              </div>
            </CardHeader>

            <CardContent className="space-y-3">
              {/* Video + Canvas Viewport */}
              <div
                ref={viewportRef}
                className={`relative w-full overflow-hidden border border-[#293448] bg-[#0B1020] ${
                  viewportFullscreen
                    ? "fixed inset-0 z-[100] flex h-screen items-center justify-center rounded-none border-0 p-0"
                    : "aspect-video rounded-md"
                }`}
              >
                <div
                  className={
                    viewportFullscreen
                      ? "relative aspect-video max-h-full w-full max-w-full"
                      : "absolute inset-0"
                  }
                >
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className={`h-full w-full object-cover ${
                    syntheticCameraActive ? "hidden" : ""
                  }`}
                />
                <canvas
                  ref={canvasRef}
                  onMouseDown={handleCanvasMouseDown}
                  onMouseMove={handleCanvasMouseMove}
                  onMouseUp={handleCanvasMouseUp}
                  className={`absolute inset-0 h-full w-full ${
                    drawingMode ? "cursor-crosshair" : "pointer-events-none"
                  }`}
                />
                </div>

                <Button
                  type="button"
                  variant="secondary"
                  size="icon"
                  title={viewportFullscreen ? "Exit fullscreen" : "View fullscreen"}
                  aria-label={viewportFullscreen ? "Exit fullscreen" : "View fullscreen"}
                  onClick={() => void handleToggleViewportFullscreen()}
                  className="absolute right-3 top-3 z-10 h-9 w-9 border border-[#293448] bg-[#0B1020]/85 text-[#F3F6FC] hover:bg-[#151D2E]"
                >
                  {viewportFullscreen ? (
                    <Minimize className="h-4 w-4" />
                  ) : (
                    <Maximize className="h-4 w-4" />
                  )}
                </Button>

                {cameraState === "active" && inferenceProviderType === "disconnected" && (
                  <div className="absolute bottom-3 left-3 right-3 z-10 rounded border border-[#F3B84B]/50 bg-[#0B1020]/90 px-3 py-2 text-xs text-[#F3B84B]">
                    No detection model connected. Select Simulated Demo for clearly labeled sample boxes; real person detection needs a working model.
                  </div>
                )}

                {cameraState === "paused" && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#0B1020]/50">
                    <span className="rounded-md border border-[#293448] bg-[#151D2E] px-3 py-1.5 font-mono text-xs font-medium text-[#F3F6FC]">
                      MONITORING PAUSED
                    </span>
                  </div>
                )}

                {cameraState !== "active" && cameraState !== "paused" && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0B1020]/95 p-6 text-center">
                    <div className="flex h-11 w-11 items-center justify-center rounded-md border border-[#293448] bg-[#151D2E] text-[#6385FF]">
                      {cameraState === "denied" || cameraState === "error" ? (
                        <CameraOff className="h-5 w-5 text-[#F06470]" />
                      ) : (
                        <Camera className="h-5 w-5" />
                      )}
                    </div>
                    <h3 className="mt-3 text-sm font-semibold text-[#F3F6FC]">
                      {cameraState === "denied"
                        ? "Camera Permission Denied"
                        : cameraState === "error"
                          ? "Camera Hardware Unavailable"
                          : "Enable Webcam for Live Monitoring"}
                    </h3>
                    <p className="mt-1 max-w-md text-xs leading-relaxed text-[#94A3B8]">
                      {cameraError
                        ? cameraError
                        : "Veylance captures your webcam locally in the browser. Video frames are never uploaded unless you attach a remote FastAPI endpoint."}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      <Button onClick={handleEnableCamera}>
                        <Camera className="h-4 w-4" />
                        Enable Camera
                      </Button>
                      <Button variant="secondary" onClick={handleStartSyntheticBackdrop}>
                        <MonitorPlay className="h-4 w-4 text-[#F3B84B]" />
                        Synthetic Test Backdrop
                      </Button>
                    </div>
                  </div>
                )}

                {drawingMode && (
                  <div className="pointer-events-none absolute left-3 top-3 rounded-md border border-[#F06470]/60 bg-[#0B1020]/90 px-2.5 py-1 text-xs font-medium text-[#F06470]">
                    Drag over the viewport to draw "{newZoneName}"
                  </div>
                )}
              </div>

              {/* Camera & Zone Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#293448] pt-3">
                <div className="flex flex-wrap items-center gap-2">
                  {cameraState === "active" || cameraState === "paused" ? (
                    <>
                      <Button variant="destructive" size="sm" onClick={handleStopCamera}>
                        <CameraOff className="h-3.5 w-3.5" />
                        Stop Camera
                      </Button>
                      <Button variant="secondary" size="sm" onClick={handleToggleMonitoring}>
                        {monitoringActive ? (
                          <>
                            <Pause className="h-3.5 w-3.5" />
                            Pause Monitoring
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5" />
                            Start Monitoring
                          </>
                        )}
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" onClick={handleEnableCamera}>
                      <Camera className="h-3.5 w-3.5" />
                      Enable Camera
                    </Button>
                  )}

                  {devices.length > 0 && !syntheticCameraActive && (
                    <select
                      value={selectedDeviceId}
                      onChange={(e) => setSelectedDeviceId(e.target.value)}
                      className="h-8 max-w-[200px] rounded-md border border-[#293448] bg-[#111827] px-2 text-xs text-[#F3F6FC] focus:outline-none focus:ring-1 focus:ring-[#6385FF]"
                    >
                      {devices.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={newZoneName}
                    onChange={(e) => setNewZoneName(e.target.value)}
                    placeholder="Zone label"
                    className="h-8 w-36 rounded-md border border-[#293448] bg-[#111827] px-2.5 text-xs text-[#F3F6FC] focus:border-[#6385FF] focus:outline-none"
                  />
                  <Button
                    size="sm"
                    variant={drawingMode ? "destructive" : "outline"}
                    onClick={() => setDrawingMode((v) => !v)}
                  >
                    <PlusSquare className="h-3.5 w-3.5" />
                    {drawingMode ? "Cancel Draw" : "Draw Restricted Zone"}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Restricted Zones Management */}
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-4 w-4 text-[#F06470]" />
                <CardTitle>Restricted Zones ({restrictedZones.length})</CardTitle>
              </div>
              <Button size="sm" variant="ghost" onClick={handleAddSampleZone}>
                <Plus className="h-3.5 w-3.5" /> Add Preset Zone
              </Button>
            </CardHeader>
            <CardContent>
              {restrictedZones.length === 0 ? (
                <EmptyState
                  icon={<ShieldAlert className="h-4 w-4" />}
                  title="No restricted zones configured"
                  description="Draw a rectangular perimeter directly over the camera preview or insert a preset zone to test intrusion detection."
                  action={
                    <Button size="sm" variant="secondary" onClick={handleAddSampleZone}>
                      Add Preset Zone
                    </Button>
                  }
                />
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {restrictedZones.map((zone) => (
                    <div
                      key={zone.id}
                      className="flex items-center justify-between rounded-md border border-[#293448] bg-[#111827] px-3 py-2"
                    >
                      <div className="min-w-0 flex-1 pr-2">
                        {editingZoneId === zone.id ? (
                          <input
                            autoFocus
                            defaultValue={zone.name}
                            onBlur={(e) => {
                              const val = e.target.value.trim();
                              if (val) {
                                setRestrictedZones((prev) =>
                                  prev.map((z) =>
                                    z.id === zone.id ? { ...z, name: val } : z
                                  )
                                );
                              }
                              setEditingZoneId(null);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") e.currentTarget.blur();
                            }}
                            className="h-6 w-full rounded border border-[#6385FF] bg-[#0B1020] px-1.5 text-xs text-[#F3F6FC]"
                          />
                        ) : (
                          <div className="truncate text-xs font-medium text-[#F3F6FC]">
                            {zone.name}
                          </div>
                        )}
                        <div className="font-mono text-[10px] text-[#94A3B8] tabular-nums">
                          x:{zone.bbox.x.toFixed(2)} y:{zone.bbox.y.toFixed(2)} ·{" "}
                          {Math.round(zone.bbox.width * 100)}%×
                          {Math.round(zone.bbox.height * 100)}%
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setRestrictedZones((prev) =>
                              prev.map((z) =>
                                z.id === zone.id ? { ...z, active: !z.active } : z
                              )
                            )
                          }
                          title={zone.active ? "Pause zone" : "Activate zone"}
                          className="rounded p-1 text-[#94A3B8] hover:bg-[#1C2638] hover:text-[#F3F6FC]"
                        >
                          {zone.active ? (
                            <Eye className="h-3.5 w-3.5 text-[#36C995]" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingZoneId(zone.id)}
                          title="Rename zone"
                          className="rounded p-1 text-[#94A3B8] hover:bg-[#1C2638] hover:text-[#F3F6FC]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setRestrictedZones((prev) =>
                              prev.filter((z) => z.id !== zone.id)
                            )
                          }
                          title="Delete zone"
                          className="rounded p-1 text-[#94A3B8] hover:bg-[#F06470]/15 hover:text-[#F06470]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right: Detection & Intrusion Panel */}
        <div className="lg:col-span-4">
          <Card className="h-full">
            <CardHeader>
              <CardTitle>Live Detection Panel</CardTitle>
              {inferenceProviderType === "mock" ? (
                <Badge variant="warning">Simulated</Badge>
              ) : (
                <Badge variant="muted">{providerStatus.runtime}</Badge>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-md border border-[#293448] bg-[#111827] p-3">
                  <div className="text-[11px] text-[#94A3B8]">Detected People</div>
                  <div className="mt-1 font-mono text-xl font-semibold text-[#F3F6FC] tabular-nums">
                    {peopleCount}
                  </div>
                </div>
                <div className="rounded-md border border-[#293448] bg-[#111827] p-3">
                  <div className="text-[11px] text-[#94A3B8]">Detected Objects</div>
                  <div className="mt-1 font-mono text-xl font-semibold text-[#F3F6FC] tabular-nums">
                    {objectCount}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Active Object Tracks
                </div>
                {detections.length === 0 ? (
                  <EmptyState
                    icon={<Cpu className="h-4 w-4" />}
                    title={
                      inferenceProviderType === "disconnected"
                        ? "No ML model connected"
                        : "Awaiting active frames"
                    }
                    description={
                      inferenceProviderType === "disconnected"
                        ? "Enable Simulated Demo Mode in the header to test bounding-box overlays and zone intrusion alerts."
                        : "Start the camera stream or synthetic test backdrop to observe frame detections."
                    }
                    action={
                      inferenceProviderType === "disconnected" ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setInferenceProviderType("mock")}
                        >
                          Switch to Simulated Demo
                        </Button>
                      ) : undefined
                    }
                  />
                ) : (
                  <div className="space-y-2">
                    {detections.map((d) => (
                      <div
                        key={d.trackId}
                        className={`rounded-md border px-3 py-2 text-xs ${
                          d.inRestrictedZone
                            ? "border-[#F06470]/45 bg-[#F06470]/10"
                            : "border-[#293448] bg-[#111827]"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold capitalize text-[#F3F6FC]">
                              {d.label}
                            </span>
                            <span className="font-mono text-[10px] text-[#6385FF]">
                              {d.trackId}
                            </span>
                            {d.isSimulated && <Badge variant="warning">SIM</Badge>}
                          </div>
                          <span className="font-mono text-[11px] text-[#36C995] tabular-nums">
                            {(d.confidence * 100).toFixed(0)}%
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-[#94A3B8]">
                          <span className="truncate">
                            {d.inRestrictedZone
                              ? `Breach: ${d.inRestrictedZone}`
                              : `Category: ${d.category}`}
                          </span>
                          <span className="font-mono tabular-nums">
                            {new Date(d.timestampMs).toLocaleTimeString()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t border-[#293448] pt-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                    Intrusion Notification Feed
                  </span>
                  {eventLog.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setEventLog([])}
                      className="text-[11px] font-medium text-[#6385FF] hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {eventLog.length === 0 ? (
                  <p className="text-xs text-[#64748B]">
                    No zone intrusion notifications recorded in this session.
                  </p>
                ) : (
                  <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                    {eventLog.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex items-start gap-2 rounded-md border border-[#F06470]/35 bg-[#F06470]/10 p-2.5 text-[11px]"
                      >
                        <AlertOctagon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#F06470]" />
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-[#F3F6FC]">{ev.message}</div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[10px] text-[#94A3B8] tabular-nums">
                            <span>{ev.trackId}</span>
                            <span>{(ev.confidence * 100).toFixed(0)}%</span>
                            <span>{ev.timestamp}</span>
                            {ev.isSimulated && <span className="text-[#F3B84B]">SIM</span>}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function drawOverlay(
  canvas: HTMLCanvasElement | null,
  detections: DetectedObject[],
  zones: RestrictedZone[],
  draftBox: BoundingBox | null,
  syntheticBackdrop: boolean,
  frameCount: number
) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  if (syntheticBackdrop) {
    ctx.fillStyle = "#0D1326";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#1E293B";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 36) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(148, 163, 184, 0.7)";
    ctx.font = "500 11px JetBrains Mono, monospace";
    ctx.fillText(
      `SYNTHETIC TEST BACKDROP (NO PHYSICAL CAMERA) · FRAME ${frameCount}`,
      14,
      h - 14
    );
  }

  zones.forEach((zone) => {
    const zx = zone.bbox.x * w;
    const zy = zone.bbox.y * h;
    const zw = zone.bbox.width * w;
    const zh = zone.bbox.height * h;

    ctx.save();
    ctx.strokeStyle = zone.active ? "#F06470" : "#64748B";
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(zx, zy, zw, zh);
    ctx.fillStyle = zone.active ? "rgba(240, 100, 112, 0.12)" : "rgba(100, 116, 139, 0.08)";
    ctx.fillRect(zx, zy, zw, zh);
    ctx.setLineDash([]);

    ctx.fillStyle = zone.active ? "#F06470" : "#64748B";
    ctx.font = "600 11px JetBrains Mono, monospace";
    ctx.fillText(
      `${zone.name}${zone.active ? "" : " (PAUSED)"}`,
      zx + 6,
      Math.max(14, zy + 15)
    );
    ctx.restore();
  });

  if (draftBox) {
    ctx.save();
    ctx.strokeStyle = "#6385FF";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.strokeRect(
      draftBox.x * w,
      draftBox.y * h,
      draftBox.width * w,
      draftBox.height * h
    );
    ctx.fillStyle = "rgba(99, 133, 255, 0.15)";
    ctx.fillRect(
      draftBox.x * w,
      draftBox.y * h,
      draftBox.width * w,
      draftBox.height * h
    );
    ctx.restore();
  }

  detections.forEach((det) => {
    const bx = det.bbox.x * w;
    const by = det.bbox.y * h;
    const bw = det.bbox.width * w;
    const bh = det.bbox.height * h;
    const color = det.inRestrictedZone ? "#F06470" : "#6385FF";

    if (det.trail.length > 1) {
      ctx.save();
      ctx.beginPath();
      det.trail.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x * w, pt.y * h);
        else ctx.lineTo(pt.x * w, pt.y * h);
      });
      ctx.strokeStyle = det.inRestrictedZone ? "rgba(240,100,112,0.75)" : "rgba(54,201,149,0.75)";
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, by, bw, bh);

    const tag = `${det.isSimulated ? "[SIM] " : ""}${det.label} ${det.trackId} · ${Math.round(
      det.confidence * 100
    )}%`;
    ctx.font = "600 11px JetBrains Mono, monospace";
    const textW = ctx.measureText(tag).width + 10;
    const labelY = Math.max(18, by);
    ctx.fillStyle = color;
    ctx.fillRect(bx, labelY - 18, textW, 18);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(tag, bx + 5, labelY - 5);
    ctx.restore();
  });
}
