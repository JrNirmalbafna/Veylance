import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  CheckCircle2,
  Cpu,
  Eye,
  FilePlus2,
  FileVideo,
  FlaskConical,
  Link2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Upload,
  Volume2,
} from "lucide-react";
import { EmptyState } from "@/components/common/EmptyState";
import { PageHeader } from "@/components/common/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useVeylance } from "@/context/VeylanceContext";
import { formatBytes, formatDuration } from "@/lib/utils";
import { videoService } from "@/services/videoService";
import type {
  AnalysisConfig,
  CorrelatedEvent,
  InvestigationAnalysisResult,
  LocalVideoMetadata,
} from "@/types/veylance";

const INITIAL_CONFIG: AnalysisConfig = {
  objectDetection: true,
  objectTracking: true,
  loitering: true,
  restrictedZoneIntrusion: true,
  poseAnalysis: true,
  audioAnalysis: true,
  videoAnomalyAnalysis: true,
  targetBackend: "local-preview",
};

export function InvestigationLabPage() {
  const { addIncident, addNotification } = useVeylance();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement>(null);

  const [videoMeta, setVideoMeta] = useState<LocalVideoMetadata | null>(null);
  const [config, setConfig] = useState<AnalysisConfig>(INITIAL_CONFIG);
  const [playing, setPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<InvestigationAnalysisResult | null>(null);
  const [verifiedCorrIds, setVerifiedCorrIds] = useState<Record<string, boolean>>({});
  const [createdIncidentIds, setCreatedIncidentIds] = useState<Record<string, string>>({});
  const [resultFilter, setResultFilter] = useState<"all" | "visual" | "audio">("all");
  const [dragOver, setDragOver] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Cleanup blob URL on change/unmount
  useEffect(() => {
    return () => {
      if (videoMeta?.objectUrl) {
        videoService.revokeLocalUrl(videoMeta.objectUrl);
      }
    };
  }, [videoMeta]);

  // Playback timer for virtual sample demo video
  useEffect(() => {
    if (!videoMeta?.isSampleDemo || !playing) return;
    const id = window.setInterval(() => {
      setCurrentTimeSec((prev) => {
        const next = prev + 0.25 * playbackRate;
        if (next >= videoMeta.durationSec) {
          setPlaying(false);
          return videoMeta.durationSec;
        }
        return next;
      });
    }, 250);
    return () => window.clearInterval(id);
  }, [videoMeta, playing, playbackRate]);

  // Draw virtual sample canvas frames synchronized with currentTimeSec
  useEffect(() => {
    if (!videoMeta?.isSampleDemo || !sampleCanvasRef.current) return;
    const canvas = sampleCanvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    ctx.fillStyle = "#0B1020";
    ctx.fillRect(0, 0, w, h);

    // Subtle corridor grid
    ctx.strokeStyle = "#1E293B";
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Restricted door zone
    ctx.strokeStyle = "#F06470";
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(w * 0.62, h * 0.16, w * 0.28, h * 0.68);
    ctx.setLineDash([]);
    ctx.fillStyle = "#F06470";
    ctx.font = "600 11px JetBrains Mono, monospace";
    ctx.fillText("RESTRICTED DOOR ZONE", w * 0.63, h * 0.14);

    // Moving subject based on timestamp
    const progress = currentTimeSec / Math.max(1, videoMeta.durationSec);
    const sx = w * (0.14 + progress * 0.56);
    const isFall = progress > 0.58 && progress < 0.72;
    const sy = isFall ? h * 0.56 : h * 0.28;
    const sw = isFall ? w * 0.18 : w * 0.1;
    const sh = isFall ? h * 0.22 : h * 0.44;

    ctx.strokeStyle = isFall ? "#F06470" : "#6385FF";
    ctx.lineWidth = 2;
    ctx.strokeRect(sx, sy, sw, sh);
    ctx.fillStyle = isFall ? "#F06470" : "#6385FF";
    ctx.fillRect(sx, sy - 18, 150, 18);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(isFall ? "TRK-011 · FALL POSE" : "TRK-011 · person 0.94", sx + 5, sy - 5);

    // HUD
    ctx.fillStyle = "rgba(0,0,0,0.65)";
    ctx.fillRect(12, 12, 235, 22);
    ctx.fillStyle = "#94A3B8";
    ctx.fillText(`SAMPLE STREAM · ${formatDuration(currentTimeSec)} / ${formatDuration(videoMeta.durationSec)}`, 18, 27);
  }, [videoMeta, currentTimeSec]);

  const handleFileSelected = async (file: File) => {
    setUploadError(null);
    try {
      if (videoMeta?.objectUrl) {
        videoService.revokeLocalUrl(videoMeta.objectUrl);
      }
      const meta = await videoService.inspectLocalFile(file);
      setVideoMeta(meta);
      setCurrentTimeSec(0);
      setPlaying(false);
      setAnalysis(null);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Unsupported local video format."
      );
    }
  };

  const handleLoadSample = () => {
    setUploadError(null);
    if (videoMeta?.objectUrl) {
      videoService.revokeLocalUrl(videoMeta.objectUrl);
    }
    const sample = videoService.createVirtualSampleMetadata();
    setVideoMeta(sample);
    setCurrentTimeSec(0);
    setPlaying(false);
    setAnalysis(null);
  };

  const togglePlay = () => {
    if (!videoMeta) return;
    if (videoMeta.isSampleDemo) {
      setPlaying((p) => !p);
      return;
    }
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const seekTo = (sec: number) => {
    if (!videoMeta) return;
    const clamped = Math.max(0, Math.min(videoMeta.durationSec || 60, sec));
    setCurrentTimeSec(clamped);
    if (!videoMeta.isSampleDemo && videoRef.current) {
      videoRef.current.currentTime = clamped;
    }
  };

  const changeSpeed = (rate: number) => {
    setPlaybackRate(rate);
    if (videoRef.current) {
      videoRef.current.playbackRate = rate;
    }
  };

  const runAnalysis = async () => {
    if (!videoMeta) return;
    setAnalyzing(true);
    try {
      const result = await videoService.runLocalPreviewAnalysis(videoMeta, config);
      setAnalysis(result);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleClearVideo = () => {
    if (videoMeta?.objectUrl) {
      videoService.revokeLocalUrl(videoMeta.objectUrl);
    }
    setVideoMeta(null);
    setPlaying(false);
    setCurrentTimeSec(0);
    setAnalysis(null);
  };

  const handleCreateDraftIncident = (corr: CorrelatedEvent) => {
    if (!videoMeta || createdIncidentIds[corr.id]) return;
    const incId = `INC-LAB-${String(Date.now()).slice(-4)}`;
    addIncident({
      id: incId,
      title: corr.title,
      category: corr.visualEvent.type === "fall_indicator" ? "fall_detection" : "anomaly",
      severity: corr.severity,
      timestamp: `${new Date().toISOString().slice(0, 19).replace("T", " ")} UTC`,
      sourceVideo: videoMeta.name,
      cameraSource: "LAB-LOCAL · Investigation Upload",
      status: verifiedCorrIds[corr.id] ? "confirmed" : "investigating",
      evidenceAvailable: true,
      description: corr.assessment,
      evidenceClip: {
        preRollSec: 10,
        eventStartSec: Math.round(corr.timestampSec),
        eventDurationSec: Math.max(4, Math.round(corr.visualEvent.durationSec)),
        postRollSec: 10,
        totalClipSec: 20 + Math.max(4, Math.round(corr.visualEvent.durationSec)),
        clipStatus: "queued_ffmpeg",
        ffmpegCommandPreview: `ffmpeg -ss ${formatDuration(
          Math.max(0, corr.timestampSec - 10)
        )} -i "${videoMeta.name}" -t ${
          20 + Math.max(4, Math.round(corr.visualEvent.durationSec))
        } -c:v libx264 -c:a aac evidence/${incId}.mp4`,
        storageKey: `s3://veylance-evidence/lab/${incId}.mp4`,
      },
      visualObservations: [
        {
          timestampSec: corr.visualEvent.timestampSec,
          observation: corr.visualEvent.description,
          confidence: corr.visualConfidence,
          model: corr.visualEvent.modelName,
        },
      ],
      audioObservations: [
        {
          timestampSec: corr.audioEvent.timestampSec,
          observation: corr.audioEvent.description,
          confidence: corr.audioConfidence,
          model: corr.audioEvent.modelName,
          transcript: corr.audioEvent.transcript,
        },
      ],
      modelVersions: {
        objectDetection: "yolov8n@8.2.0",
        pose: "yolov8n-pose@8.2.0",
        audioEvents: "yamnet-onnx@1.0.4",
      },
      analystNotes: "Promoted from Investigation Lab multimodal correlation workflow.",
      isDemonstrationData: true,
    });
    setCreatedIncidentIds((prev) => ({ ...prev, [corr.id]: incId }));
    addNotification({
      title: `Draft Incident ${incId} Created`,
      detail: `Promoted "${corr.title}" to Incident Center.`,
      severity: corr.severity,
      route: "/incidents",
    });
  };

  const duration = Math.max(videoMeta?.durationSec || 60, 1);

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <PageHeader
        title="Investigation Lab"
        description="Local-only video playback and multimodal audio-visual timeline correlation. Recordings stay inside your browser."
        badge={<Badge variant="success">100% Local Playback</Badge>}
        actions={
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleFileSelected(f);
              }}
            />
            <Button size="sm" variant="secondary" onClick={handleLoadSample}>
              <Sparkles className="h-3.5 w-3.5 text-[#F3B84B]" />
              Load Sample Footage
            </Button>
            <Button size="sm" onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" />
              Upload Local Video
            </Button>
          </>
        }
      />

      {uploadError && (
        <div className="rounded-md border border-[#F06470]/40 bg-[#F06470]/10 px-4 py-2.5 text-xs text-[#F06470]">
          {uploadError}
        </div>
      )}

      {/* Top Workspace: Player + Config */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Video Player & Timeline Scrubber */}
        <Card className="lg:col-span-8">
          <CardHeader>
            <div className="flex items-center gap-2">
              <FileVideo className="h-4 w-4 text-[#6385FF]" />
              <CardTitle>
                {videoMeta ? videoMeta.name : "No Video Loaded"}
              </CardTitle>
              {videoMeta?.isSampleDemo && <Badge variant="demo">Virtual Sample</Badge>}
            </div>
            {videoMeta && (
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-[#94A3B8] tabular-nums">
                <span>{videoMeta.width}×{videoMeta.height}</span>
                <span>·</span>
                <span>{formatDuration(videoMeta.durationSec)}</span>
                <span>·</span>
                <span>{formatBytes(videoMeta.sizeBytes)}</span>
                <button
                  type="button"
                  onClick={handleClearVideo}
                  className="ml-1 inline-flex items-center gap-1 rounded border border-[#293448] bg-[#111827] px-2 py-0.5 font-sans text-[11px] text-[#94A3B8] hover:text-[#F3F6FC]"
                >
                  <RotateCcw className="h-3 w-3" /> Change
                </button>
              </div>
            )}
          </CardHeader>

          <CardContent className="space-y-3">
            {!videoMeta ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleFileSelected(f);
                }}
                className={`flex aspect-video w-full flex-col items-center justify-center rounded-md border-2 border-dashed p-6 text-center transition-colors ${
                  dragOver
                    ? "border-[#6385FF] bg-[#6385FF]/10"
                    : "border-[#293448] bg-[#0B1020]"
                }`}
              >
                <Upload className="h-8 w-8 text-[#6385FF]" />
                <h3 className="mt-3 text-sm font-semibold text-[#F3F6FC]">
                  Drop an MP4, WebM, or MOV recording here
                </h3>
                <p className="mt-1 max-w-md text-xs text-[#94A3B8]">
                  Inspect metadata, scrub frames, and run multimodal visual + audio timeline correlation locally.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  <Button size="sm" onClick={() => fileInputRef.current?.click()}>
                    Choose Video File
                  </Button>
                  <Button size="sm" variant="secondary" onClick={handleLoadSample}>
                    Load Demo Sample
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="relative aspect-video w-full overflow-hidden rounded-md border border-[#293448] bg-[#0B1020]">
                  {videoMeta.isSampleDemo ? (
                    <canvas
                      ref={sampleCanvasRef}
                      width={800}
                      height={450}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <video
                      ref={videoRef}
                      src={videoMeta.objectUrl}
                      onTimeUpdate={(e) =>
                        setCurrentTimeSec(e.currentTarget.currentTime)
                      }
                      onEnded={() => setPlaying(false)}
                      className="h-full w-full object-contain"
                    />
                  )}
                </div>

                {/* Controls + Event Markers Scrubber */}
                <div className="space-y-2 rounded-md border border-[#293448] bg-[#111827] p-3">
                  {/* Event Markers Row */}
                  {analysis && (
                    <div className="relative h-3 w-full">
                      {analysis.visualEvents.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => seekTo(ev.timestampSec)}
                          title={`${ev.label} (${formatDuration(ev.timestampSec)})`}
                          style={{ left: `${(ev.timestampSec / duration) * 100}%` }}
                          className="absolute top-0 h-2.5 w-2 -translate-x-1/2 rounded-sm bg-[#6385FF] hover:scale-125"
                        />
                      ))}
                      {analysis.audioEvents.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => seekTo(ev.timestampSec)}
                          title={`${ev.label} (${formatDuration(ev.timestampSec)})`}
                          style={{ left: `${(ev.timestampSec / duration) * 100}%` }}
                          className="absolute bottom-0 h-2 w-2 -translate-x-1/2 rounded-full bg-[#F3B84B] hover:scale-125"
                        />
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-3">
                    <Button size="icon" variant="secondary" onClick={togglePlay}>
                      {playing ? (
                        <Pause className="h-4 w-4" />
                      ) : (
                        <Play className="h-4 w-4" />
                      )}
                    </Button>

                    <input
                      type="range"
                      min={0}
                      max={duration}
                      step={0.1}
                      value={currentTimeSec}
                      onChange={(e) => seekTo(Number(e.target.value))}
                      className="w-full accent-[#6385FF]"
                    />

                    <span className="shrink-0 font-mono text-xs text-[#F3F6FC]">
                      {formatDuration(currentTimeSec)} / {formatDuration(duration)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-[#94A3B8]">
                    <div className="flex items-center gap-1.5">
                      <span>Playback Speed:</span>
                      {[0.25, 0.5, 1, 1.5, 2].map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => changeSpeed(rate)}
                          className={`rounded px-2 py-0.5 font-mono ${
                            playbackRate === rate
                              ? "bg-[#6385FF] text-white"
                              : "bg-[#1C2638] text-[#94A3B8] hover:text-[#F3F6FC]"
                          }`}
                        >
                          {rate}x
                        </button>
                      ))}
                    </div>
                    <span>MIME: {videoMeta.mimeType}</span>
                  </div>
                </div>
              </>
            )}
          </CardContent>
        </Card>

        {/* Right: Analysis Configuration */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle>Analysis Pipeline Configuration</CardTitle>
            <Cpu className="h-4 w-4 text-[#6385FF]" />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              {(
                [
                  { key: "objectDetection", label: "Object Detection (YOLOv8)" },
                  { key: "objectTracking", label: "Object Tracking (ByteTrack)" },
                  { key: "loitering", label: "Loitering Dwell Detection" },
                  { key: "restrictedZoneIntrusion", label: "Restricted-Zone Intrusion" },
                  { key: "poseAnalysis", label: "Pose & Fall Analysis (YOLO-Pose)" },
                  { key: "audioAnalysis", label: "Audio Analysis (YAMNet + Whisper)" },
                  { key: "videoAnomalyAnalysis", label: "Video Anomaly Analysis (ST-AE)" },
                ] as Array<{ key: keyof AnalysisConfig; label: string }>
              ).map((item) => {
                const checked = Boolean(config[item.key]);
                return (
                  <label
                    key={item.key}
                    className="flex cursor-pointer items-center justify-between rounded-md border border-[#293448] bg-[#111827] px-3 py-2 text-xs hover:border-[#3A4863]"
                  >
                    <span className="text-[#F3F6FC]">{item.label}</span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          [item.key]: e.target.checked,
                        }))
                      }
                      className="h-4 w-4 accent-[#6385FF]"
                    />
                  </label>
                );
              })}
            </div>

            <div className="rounded-md border border-[#293448] bg-[#111827] p-3 text-xs">
              <div className="font-medium text-[#F3F6FC]">Execution Mode</div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setConfig((c) => ({ ...c, targetBackend: "local-preview" }))
                  }
                  className={`rounded border px-2 py-1.5 text-[11px] font-medium ${
                    config.targetBackend === "local-preview"
                      ? "border-[#6385FF] bg-[#6385FF]/20 text-[#F3F6FC]"
                      : "border-[#293448] text-[#94A3B8]"
                  }`}
                >
                  Local Simulated
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setConfig((c) => ({ ...c, targetBackend: "fastapi-remote" }))
                  }
                  className={`rounded border px-2 py-1.5 text-[11px] font-medium ${
                    config.targetBackend === "fastapi-remote"
                      ? "border-[#6385FF] bg-[#6385FF]/20 text-[#F3F6FC]"
                      : "border-[#293448] text-[#94A3B8]"
                  }`}
                >
                  FastAPI (Stub)
                </button>
              </div>
              <p className="mt-2 text-[11px] text-[#94A3B8]">
                {config.targetBackend === "local-preview"
                  ? "Generates synchronized multimodal timeline markers locally as a demonstration."
                  : "Prepared to POST video + FFmpeg job parameters to FastAPI backend."}
              </p>
            </div>

            <Button
              className="w-full"
              disabled={!videoMeta || analyzing}
              onClick={runAnalysis}
            >
              {analyzing ? "Running Multimodal Analysis..." : "Run Multimodal Analysis"}
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* SECTION 8: MULTIMODAL AUDIO-VISUAL TIMELINE & CORRELATION */}
      {analysis && (
        <div className="space-y-4">
          {/* Dual-Track Multimodal Timeline */}
          <Card>
            <CardHeader className="flex-wrap">
              <div className="flex items-center gap-2">
                <AudioLines className="h-4 w-4 text-[#6385FF]" />
                <CardTitle>Multimodal Audio-Visual Event Timeline</CardTitle>
                <Badge variant="demo">Simulated Analysis Preview</Badge>
              </div>
              <span className="text-xs text-[#94A3B8]">
                Click any marker to seek video · Analyzed at {analysis.analyzedAt}
              </span>
            </CardHeader>

            <CardContent className="space-y-4">
              {/* Track 1: VISUAL EVENTS */}
              <div className="rounded-md border border-[#293448] bg-[#111827] p-3">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold tracking-wider text-[#6385FF]">
                    <Eye className="h-3.5 w-3.5" /> VISUAL EVENTS (YOLO / Pose / ByteTrack)
                  </span>
                  <span className="font-mono text-[11px] text-[#94A3B8]">
                    {analysis.visualEvents.length} events
                  </span>
                </div>
                <div className="relative h-12 rounded border border-[#293448] bg-[#0B1020]">
                  {/* Playhead */}
                  <div
                    style={{ left: `${(currentTimeSec / duration) * 100}%` }}
                    className="pointer-events-none absolute top-0 bottom-0 z-10 w-0.5 bg-white"
                  />
                  {analysis.visualEvents.map((ev) => {
                    const leftPct = (ev.timestampSec / duration) * 100;
                    const widthPct = Math.max(2.5, (ev.durationSec / duration) * 100);
                    const isFall = ev.type === "fall_indicator" || ev.type === "zone_intrusion";
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => seekTo(ev.timestampSec)}
                        style={{
                          left: `${Math.min(95, leftPct)}%`,
                          width: `${Math.min(18, widthPct)}%`,
                        }}
                        title={`${ev.label} · Visual Conf ${(ev.visualConfidence * 100).toFixed(0)}%`}
                        className={`absolute top-2 bottom-2 truncate rounded px-1.5 text-left font-mono text-[10px] font-medium text-white transition-opacity hover:opacity-90 ${
                          isFall ? "bg-[#F06470]" : "bg-[#6385FF]"
                        }`}
                      >
                        {ev.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Track 2: AUDIO EVENTS + Waveform */}
              <div className="rounded-md border border-[#293448] bg-[#111827] p-3">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-semibold tracking-wider text-[#F3B84B]">
                    <Volume2 className="h-3.5 w-3.5" /> AUDIO EVENTS (YAMNet / Whisper / Waveform)
                  </span>
                  <span className="font-mono text-[11px] text-[#94A3B8]">
                    {analysis.audioEvents.length} events
                  </span>
                </div>

                {/* Waveform visualization */}
                <div className="relative flex h-12 items-center gap-[2px] rounded border border-[#293448] bg-[#0B1020] px-1">
                  <div
                    style={{ left: `${(currentTimeSec / duration) * 100}%` }}
                    className="pointer-events-none absolute top-0 bottom-0 z-10 w-0.5 bg-white"
                  />
                  {analysis.waveformSamples.map((amp, idx) => (
                    <div
                      key={idx}
                      style={{ height: `${Math.max(12, amp * 92)}%` }}
                      className={`flex-1 rounded-sm ${
                        amp > 0.72 ? "bg-[#F06470]/80" : "bg-[#36C995]/55"
                      }`}
                    />
                  ))}
                </div>

                {/* Audio Event Pills */}
                <div className="mt-2 flex flex-wrap gap-2">
                  {analysis.audioEvents.map((ae) => (
                    <button
                      key={ae.id}
                      type="button"
                      onClick={() => seekTo(ae.timestampSec)}
                      className="inline-flex items-center gap-2 rounded border border-[#293448] bg-[#151D2E] px-2.5 py-1 text-[11px] text-[#F3F6FC] hover:border-[#F3B84B]"
                    >
                      <span className="font-mono text-[#F3B84B]">
                        {formatDuration(ae.timestampSec)}
                      </span>
                      <span>{ae.label}</span>
                      <span className="font-mono text-[#94A3B8]">
                        {(ae.audioConfidence * 100).toFixed(0)}%
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Correlation Panel & Detailed Results */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Correlation Panel */}
            <Card className="lg:col-span-6">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-[#36C995]" />
                  <CardTitle>Multimodal Correlation Panel</CardTitle>
                </div>
                <Badge variant="muted">Separate Modality Scores</Badge>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="rounded-md border border-[#293448] bg-[#111827] p-2.5 text-[11px] text-[#94A3B8]">
                  Visual and audio classifier confidences are intentionally reported separately—never averaged or merged—because vision and acoustic models carry distinct statistical calibrations. Temporal alignment indicates candidate correlation, not verified ground truth.
                </div>

                {analysis.correlations.length === 0 ? (
                  <p className="text-xs text-[#94A3B8]">
                    No co-occurring audio-visual events matched the current active analysis categories.
                  </p>
                ) : (
                  analysis.correlations.map((corr) => {
                    const isVerified = Boolean(verifiedCorrIds[corr.id]);
                    return (
                      <div
                        key={corr.id}
                        className="space-y-2.5 rounded-md border border-[#293448] bg-[#111827] p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => seekTo(corr.timestampSec)}
                            className="text-left text-xs font-semibold text-[#F3F6FC] hover:text-[#6385FF]"
                          >
                            {corr.title}
                          </button>
                          <Badge variant={isVerified ? "success" : "warning"}>
                            {isVerified
                              ? "Analyst Verified Evidence"
                              : "Temporal Correlation (Unverified)"}
                          </Badge>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-[11px]">
                          <div className="rounded border border-[#293448] bg-[#0B1020] p-2">
                            <div className="text-[#94A3B8]">Visual Confidence</div>
                            <div className="mt-0.5 font-mono text-sm font-semibold text-[#6385FF]">
                              {(corr.visualConfidence * 100).toFixed(0)}%
                            </div>
                          </div>
                          <div className="rounded border border-[#293448] bg-[#0B1020] p-2">
                            <div className="text-[#94A3B8]">Audio Confidence</div>
                            <div className="mt-0.5 font-mono text-sm font-semibold text-[#F3B84B]">
                              {(corr.audioConfidence * 100).toFixed(0)}%
                            </div>
                          </div>
                          <div className="rounded border border-[#293448] bg-[#0B1020] p-2">
                            <div className="text-[#94A3B8]">Window</div>
                            <div className="mt-0.5 font-mono text-sm font-semibold text-[#F3F6FC]">
                              ±{corr.correlationWindowSec}s
                            </div>
                          </div>
                        </div>

                        <p className="text-xs leading-relaxed text-[#94A3B8]">
                          {corr.assessment}
                        </p>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <span className="font-mono text-[11px] text-[#64748B] tabular-nums">
                            Timestamp: {formatDuration(corr.timestampSec)}
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              size="sm"
                              variant={isVerified ? "success" : "secondary"}
                              onClick={() =>
                                setVerifiedCorrIds((prev) => ({
                                  ...prev,
                                  [corr.id]: !prev[corr.id],
                                }))
                              }
                            >
                              {isVerified ? (
                                <>
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Verified
                                </>
                              ) : (
                                <>
                                  <ShieldCheck className="h-3.5 w-3.5" /> Verify Evidence
                                </>
                              )}
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={Boolean(createdIncidentIds[corr.id])}
                              onClick={() => handleCreateDraftIncident(corr)}
                            >
                              <FilePlus2 className="h-3.5 w-3.5" />
                              {createdIncidentIds[corr.id]
                                ? `Saved ${createdIncidentIds[corr.id]}`
                                : "Create Incident"}
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            {/* Results & Model Details Panel */}
            <Card className="lg:col-span-6">
              <CardHeader className="flex-wrap">
                <CardTitle>Detection Results & Model Provenance</CardTitle>
                <div className="flex items-center gap-1">
                  {(["all", "visual", "audio"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setResultFilter(tab)}
                      className={`rounded px-2 py-0.5 text-[11px] font-medium capitalize ${
                        resultFilter === tab
                          ? "bg-[#6385FF] text-white"
                          : "bg-[#111827] text-[#94A3B8] hover:text-[#F3F6FC]"
                      }`}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Summary Counts */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {Object.entries(analysis.summaryCounts).map(([k, v]) => (
                    <div
                      key={k}
                      className="rounded-md border border-[#293448] bg-[#111827] px-2.5 py-2"
                    >
                      <div className="text-[10px] text-[#94A3B8]">{k}</div>
                      <div className="font-mono text-base font-semibold text-[#F3F6FC] tabular-nums">
                        {v}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Observations Table */}
                <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                  {(resultFilter === "all" || resultFilter === "visual") &&
                    analysis.visualEvents.map((ev) => (
                      <button
                        key={ev.id}
                        type="button"
                        onClick={() => seekTo(ev.timestampSec)}
                        className="flex w-full items-start justify-between gap-2 rounded border border-[#293448] bg-[#111827] px-3 py-2 text-left text-xs hover:border-[#6385FF]"
                      >
                        <div>
                          <div className="font-medium text-[#F3F6FC]">{ev.label}</div>
                          <div className="text-[11px] text-[#94A3B8]">{ev.description}</div>
                        </div>
                        <div className="shrink-0 text-right font-mono text-[11px] tabular-nums">
                          <div className="text-[#6385FF]">{formatDuration(ev.timestampSec)}</div>
                          <div className="text-[#36C995]">{(ev.visualConfidence * 100).toFixed(0)}%</div>
                        </div>
                      </button>
                    ))}
                  {(resultFilter === "all" || resultFilter === "audio") &&
                    analysis.audioEvents.map((ae) => (
                      <button
                        key={ae.id}
                        type="button"
                        onClick={() => seekTo(ae.timestampSec)}
                        className="flex w-full items-start justify-between gap-2 rounded border border-[#293448] bg-[#111827] px-3 py-2 text-left text-xs hover:border-[#F3B84B]"
                      >
                        <div>
                          <div className="font-medium text-[#F3F6FC]">{ae.label}</div>
                          <div className="text-[11px] text-[#94A3B8]">
                            {ae.transcript ? ae.transcript : ae.description}
                          </div>
                        </div>
                        <div className="shrink-0 text-right font-mono text-[11px] tabular-nums">
                          <div className="text-[#F3B84B]">{formatDuration(ae.timestampSec)}</div>
                          <div className="text-[#36C995]">{(ae.audioConfidence * 100).toFixed(0)}%</div>
                        </div>
                      </button>
                    ))}
                  {analysis.visualEvents.length === 0 && analysis.audioEvents.length === 0 && (
                    <EmptyState
                      icon={<FlaskConical className="h-4 w-4" />}
                      title="No analysis modules enabled"
                      description="Enable at least one visual or audio module in Pipeline Configuration and re-run."
                    />
                  )}
                </div>

                {/* Models Referenced */}
                <div className="border-t border-[#293448] pt-3">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                    Pipeline Model Versions
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {analysis.modelsReferenced.map((m) => (
                      <span
                        key={m.name}
                        className="rounded border border-[#293448] bg-[#111827] px-2 py-1 font-mono text-[10px] text-[#94A3B8]"
                      >
                        <strong className="text-[#F3F6FC]">{m.name}</strong> @{m.version}
                      </span>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

