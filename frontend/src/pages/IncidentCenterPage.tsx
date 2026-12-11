import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Cpu,
  Eye,
  Film,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  ShieldAlert,
  Terminal,
  Volume2,
} from "lucide-react";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { SurveillanceThumbnail } from "@/components/common/SurveillanceThumbnail";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useVeylance } from "@/context/VeylanceContext";
import { formatDuration } from "@/lib/utils";
import type { IncidentStatus, SeverityLevel, VideoSearchResult } from "@/types/veylance";

export function IncidentCenterPage() {
  const { incidents, updateIncidentStatus, updateIncidentNotes } = useVeylance();
  const [selectedId, setSelectedId] = useState<string>(incidents[0]?.id || "");
  const [statusFilter, setStatusFilter] = useState<"all" | IncidentStatus>("all");
  const [severityFilter, setSeverityFilter] = useState<"all" | SeverityLevel>("all");
  const [clipOffsetSec, setClipOffsetSec] = useState(10);
  const [clipPlaying, setClipPlaying] = useState(false);

  const filteredIncidents = useMemo(() => {
    return incidents.filter((inc) => {
      if (statusFilter !== "all" && inc.status !== statusFilter) return false;
      if (severityFilter !== "all" && inc.severity !== severityFilter) return false;
      return true;
    });
  }, [incidents, statusFilter, severityFilter]);

  const selected =
    incidents.find((i) => i.id === selectedId) || filteredIncidents[0] || incidents[0];

  useEffect(() => {
    if (!clipPlaying || !selected) return;
    const id = window.setInterval(() => {
      setClipOffsetSec((prev) => {
        if (prev >= selected.evidenceClip.totalClipSec) {
          setClipPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 600);
    return () => window.clearInterval(id);
  }, [clipPlaying, selected]);

  const handleSelect = (id: string) => {
    setSelectedId(id);
    setClipOffsetSec(10);
    setClipPlaying(false);
  };

  const getSceneType = (category: string): VideoSearchResult["thumbnailSeed"]["sceneType"] => {
    if (category === "fall_detection") return "stairs";
    if (category === "intrusion") return "server_room";
    if (category === "vehicle_activity") return "loading_bay";
    return "lobby";
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-4">
      <PageHeader
        title="Incident Center"
        description="Automated evidence clip windows preserve 10s pre-roll + event duration + 10s post-roll via FFmpeg extraction."
        badge={<Badge variant="demo">Demonstration Cases</Badge>}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as "all" | IncidentStatus)}
              className="h-8 rounded-md border border-[#293448] bg-[#111827] px-2.5 text-xs text-[#F3F6FC] focus:border-[#6385FF] focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="investigating">Investigating</option>
              <option value="confirmed">Confirmed</option>
              <option value="dismissed">Dismissed</option>
            </select>

            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as "all" | SeverityLevel)}
              className="h-8 rounded-md border border-[#293448] bg-[#111827] px-2.5 text-xs text-[#F3F6FC] focus:border-[#6385FF] focus:outline-none"
            >
              <option value="all">All Severities</option>
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
        }
      />

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Incident Queue */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Incident Queue ({filteredIncidents.length})</CardTitle>
            <span className="text-[11px] text-[#94A3B8]">Select a case to inspect evidence</span>
          </CardHeader>
          <CardContent className="divide-y divide-[#293448] p-0">
            {filteredIncidents.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  icon={<ShieldAlert className="h-4 w-4" />}
                  title="No matching incidents"
                  description="Clear the active status or severity filters to inspect all demonstration cases."
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setStatusFilter("all");
                        setSeverityFilter("all");
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reset Filters
                    </Button>
                  }
                />
              </div>
            ) : (
              filteredIncidents.map((inc) => {
                const active = selected?.id === inc.id;
                return (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() => handleSelect(inc.id)}
                    className={`flex w-full flex-col gap-1.5 px-4 py-3 text-left transition-colors ${
                      active
                        ? "bg-[#1C2638] border-l-2 border-l-[#6385FF]"
                        : "hover:bg-[#1C2638]/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#6385FF]">
                          {inc.id}
                        </span>
                        <Badge
                          variant={
                            inc.severity === "critical"
                              ? "critical"
                              : inc.severity === "high"
                                ? "warning"
                                : "muted"
                          }
                        >
                          {inc.severity}
                        </Badge>
                      </div>
                      <Badge
                        variant={
                          inc.status === "confirmed"
                            ? "success"
                            : inc.status === "dismissed"
                              ? "muted"
                              : "accent"
                        }
                      >
                        {inc.status}
                      </Badge>
                    </div>

                    <div className="text-xs font-medium text-[#F3F6FC]">{inc.title}</div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#94A3B8]">
                      <span className="truncate">{inc.sourceVideo}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-[#36C995]">
                        <Film className="h-3 w-3" />
                        {inc.evidenceAvailable
                          ? `${inc.evidenceClip.totalClipSec}s Clip`
                          : "No Clip"}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* Right: Detailed Incident Investigation & Evidence Clip */}
        {selected && (
          <div className="space-y-4 lg:col-span-7">
            <Card>
              <CardHeader className="flex-wrap">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#6385FF]">
                      {selected.id}
                    </span>
                    <Badge
                      variant={
                        selected.severity === "critical"
                          ? "critical"
                          : selected.severity === "high"
                            ? "warning"
                            : "muted"
                      }
                    >
                      {selected.severity}
                    </Badge>
                    <span className="text-xs text-[#94A3B8]">{selected.category.replace("_", " ")}</span>
                  </div>
                  <h3 className="mt-1 text-base font-semibold text-[#F3F6FC]">
                    {selected.title}
                  </h3>
                </div>

                {/* Status controls */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {(["open", "investigating", "confirmed", "dismissed"] as IncidentStatus[]).map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => updateIncidentStatus(selected.id, st)}
                        className={`rounded-md border px-2.5 py-1 text-[11px] font-medium capitalize transition-colors ${
                          selected.status === st
                            ? "border-[#6385FF] bg-[#6385FF]/20 text-[#F3F6FC]"
                            : "border-[#293448] bg-[#111827] text-[#94A3B8] hover:text-[#F3F6FC]"
                        }`}
                      >
                        {st}
                      </button>
                    )
                  )}
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <p className="text-xs leading-relaxed text-[#94A3B8]">
                  {selected.description}
                </p>

                {/* Metadata strip */}
                <div className="grid grid-cols-1 gap-2 rounded-md border border-[#293448] bg-[#111827] p-3 text-xs sm:grid-cols-3">
                  <div>
                    <div className="text-[10px] uppercase text-[#64748B]">Timestamp</div>
                    <div className="mt-0.5 font-mono text-[#F3F6FC]">{selected.timestamp}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-[#64748B]">Camera Source</div>
                    <div className="mt-0.5 text-[#F3F6FC]">{selected.cameraSource}</div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase text-[#64748B]">Source Recording</div>
                    <div className="mt-0.5 truncate font-mono text-[#F3F6FC]">
                      {selected.sourceVideo}
                    </div>
                  </div>
                </div>

                {/* Video Evidence Preview + 10s + Duration + 10s Window */}
                <div className="space-y-3 rounded-md border border-[#293448] bg-[#111827] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[#F3F6FC]">
                      <Scissors className="h-3.5 w-3.5 text-[#6385FF]" />
                      Automated Evidence Clip Window
                    </div>
                    <Badge variant="success">
                      10s Pre + {selected.evidenceClip.eventDurationSec}s Event + 10s Post ={" "}
                      {selected.evidenceClip.totalClipSec}s
                    </Badge>
                  </div>

                  <SurveillanceThumbnail
                    seed={{
                      sceneType: getSceneType(selected.category),
                      highlightBox: { x: 0.36, y: 0.28, width: 0.24, height: 0.48 },
                      highlightLabel: `${selected.id} · Evidence`,
                      zoneBox:
                        selected.category === "intrusion"
                          ? { x: 0.3, y: 0.16, width: 0.46, height: 0.7 }
                          : undefined,
                      accentColor: selected.severity === "critical" ? "red" : "yellow",
                    }}
                    cameraSource={selected.cameraSource}
                    timestampSec={
                      selected.evidenceClip.eventStartSec -
                      selected.evidenceClip.preRollSec +
                      clipOffsetSec
                    }
                    className="aspect-video w-full"
                  />

                  {/* Visual 3-segment bar: 10s before | event | 10s after */}
                  <div className="space-y-1.5">
                    <div className="flex h-6 w-full overflow-hidden rounded border border-[#293448] font-mono text-[10px]">
                      <div
                        style={{
                          width: `${
                            (selected.evidenceClip.preRollSec /
                              selected.evidenceClip.totalClipSec) *
                            100
                          }%`,
                        }}
                        className="flex items-center justify-center bg-[#1C2638] text-[#94A3B8]"
                      >
                        -10s Pre-roll
                      </div>
                      <div
                        style={{
                          width: `${
                            (selected.evidenceClip.eventDurationSec /
                              selected.evidenceClip.totalClipSec) *
                            100
                          }%`,
                        }}
                        className="flex items-center justify-center bg-[#F06470]/80 font-semibold text-white"
                      >
                        Event ({selected.evidenceClip.eventDurationSec}s)
                      </div>
                      <div
                        style={{
                          width: `${
                            (selected.evidenceClip.postRollSec /
                              selected.evidenceClip.totalClipSec) *
                            100
                          }%`,
                        }}
                        className="flex items-center justify-center bg-[#1C2638] text-[#94A3B8]"
                      >
                        +10s Post-roll
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <Button
                        size="icon"
                        variant="secondary"
                        onClick={() => setClipPlaying((p) => !p)}
                      >
                        {clipPlaying ? (
                          <Pause className="h-3.5 w-3.5" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                      </Button>
                      <input
                        type="range"
                        min={0}
                        max={selected.evidenceClip.totalClipSec}
                        step={1}
                        value={clipOffsetSec}
                        onChange={(e) => setClipOffsetSec(Number(e.target.value))}
                        className="w-full accent-[#6385FF]"
                      />
                      <span className="font-mono text-[11px] text-[#F3F6FC]">
                        +{clipOffsetSec}s / {selected.evidenceClip.totalClipSec}s
                      </span>
                    </div>
                  </div>

                  {/* FFmpeg & Object Storage manifest */}
                  <div className="rounded border border-[#293448] bg-[#0B1020] p-2.5 font-mono text-[10px] text-[#94A3B8]">
                    <div className="flex items-center gap-1.5 text-[#6385FF]">
                      <Terminal className="h-3 w-3" /> FFmpeg Extraction Spec (Object Storage:{" "}
                      {selected.evidenceClip.storageKey})
                    </div>
                    <div className="mt-1 break-all text-[#F3F6FC]">
                      {selected.evidenceClip.ffmpegCommandPreview}
                    </div>
                  </div>
                </div>

                {/* Separate Visual & Audio Observations */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-md border border-[#293448] bg-[#111827] p-3">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#6385FF]">
                      <Eye className="h-3.5 w-3.5" /> Visual Observations
                    </div>
                    <div className="space-y-2">
                      {selected.visualObservations.map((obs, idx) => (
                        <div
                          key={idx}
                          className="rounded border border-[#293448] bg-[#0B1020] p-2 text-[11px]"
                        >
                          <div className="flex items-center justify-between font-mono text-[10px]">
                            <span className="text-[#6385FF]">
                              <Clock className="mr-1 inline h-2.5 w-2.5" />
                              {formatDuration(obs.timestampSec)}
                            </span>
                            <span className="text-[#36C995]">
                              Conf: {(obs.confidence * 100).toFixed(0)}%
                            </span>
                          </div>
                          <p className="mt-1 text-[#F3F6FC]">{obs.observation}</p>
                          <div className="mt-1 font-mono text-[10px] text-[#64748B]">
                            Model: {obs.model}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-md border border-[#293448] bg-[#111827] p-3">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#F3B84B]">
                      <Volume2 className="h-3.5 w-3.5" /> Audio Observations
                    </div>
                    <div className="space-y-2">
                      {selected.audioObservations.map((obs, idx) => (
                        <div
                          key={idx}
                          className="rounded border border-[#293448] bg-[#0B1020] p-2 text-[11px]"
                        >
                          <div className="flex items-center justify-between font-mono text-[10px]">
                            <span className="text-[#F3B84B]">
                              <Clock className="mr-1 inline h-2.5 w-2.5" />
                              {formatDuration(obs.timestampSec)}
                            </span>
                            <span className="text-[#36C995]">
                              Conf: {(obs.confidence * 100).toFixed(0)}%
                            </span>
                          </div>
                          <p className="mt-1 text-[#F3F6FC]">{obs.observation}</p>
                          {obs.transcript && (
                            <p className="mt-1 italic text-[#94A3B8]">"{obs.transcript}"</p>
                          )}
                          <div className="mt-1 font-mono text-[10px] text-[#64748B]">
                            Model: {obs.model}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Model Versions & Analyst Notes */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div className="rounded-md border border-[#293448] bg-[#111827] p-3">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#F3F6FC]">
                      <Cpu className="h-3.5 w-3.5 text-[#6385FF]" /> Model Versions
                    </div>
                    <dl className="space-y-1 font-mono text-[11px]">
                      {Object.entries(selected.modelVersions).map(([k, v]) => (
                        <div key={k} className="flex justify-between">
                          <dt className="text-[#94A3B8]">{k}</dt>
                          <dd className="text-[#F3F6FC]">{v}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>

                  <div className="rounded-md border border-[#293448] bg-[#111827] p-3">
                    <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[#F3F6FC]">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldAlert className="h-3.5 w-3.5 text-[#36C995]" /> Analyst Notes
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] text-[#36C995]">
                        <CheckCircle2 className="h-3 w-3" /> Auto-saved
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      value={selected.analystNotes}
                      onChange={(e) =>
                        updateIncidentNotes(selected.id, e.target.value)
                      }
                      className="w-full rounded border border-[#293448] bg-[#0B1020] p-2 text-xs text-[#F3F6FC] focus:border-[#6385FF] focus:outline-none"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}
