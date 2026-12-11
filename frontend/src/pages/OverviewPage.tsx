import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Cpu,
  Film,
  Gauge,
  Layers,
  Radio,
  Search,
  Server,
  ShieldCheck,
} from "lucide-react";
import { Link } from "react-router-dom";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { MetricCard } from "@/components/common/MetricCard";
import { PageHeader } from "@/components/common/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useVeylance } from "@/context/VeylanceContext";
import { DEMO_MODELS } from "@/data/demoData";

const DETECTION_ACTIVITY_SERIES = [
  { hour: "00:00", visual: 28, audio: 9 },
  { hour: "03:00", visual: 19, audio: 6 },
  { hour: "06:00", visual: 45, audio: 14 },
  { hour: "09:00", visual: 142, audio: 38 },
  { hour: "12:00", visual: 186, audio: 52 },
  { hour: "15:00", visual: 214, audio: 64 },
  { hour: "18:00", visual: 168, audio: 41 },
  { hour: "21:00", visual: 92, audio: 23 },
];

const CATEGORY_DISTRIBUTION = [
  { category: "Object", count: 642, color: "#6385FF" },
  { category: "Vehicle", count: 238, color: "#36C995" },
  { category: "Loitering", count: 164, color: "#F3B84B" },
  { category: "Intrusion", count: 112, color: "#F06470" },
  { category: "Audio/Impact", count: 84, color: "#8AA4FF" },
  { category: "Fall Pose", count: 44, color: "#94A3B8" },
];

export function OverviewPage() {
  const { incidents, notifications, inferenceProviderType } = useVeylance();

  const activeIncidentCount = incidents.filter(
    (i) => i.status === "open" || i.status === "investigating"
  ).length;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <PageHeader
        title="Operations Overview"
        description="Seeded demonstration telemetry across multimodal video, audio, and model pipelines until FastAPI and Qdrant endpoints are attached."
        badge={<Badge variant="demo">Demonstration Data</Badge>}
        actions={
          <>
            <Link
              to="/live"
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#6385FF] px-3 text-xs font-medium text-white transition-colors hover:bg-[#5274F0]"
            >
              <Radio className="h-3.5 w-3.5" />
              Live Surveillance
            </Link>
            <Link
              to="/search"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[#293448] bg-[#151D2E] px-3 text-xs font-medium text-[#F3F6FC] transition-colors hover:bg-[#1C2638]"
            >
              <Search className="h-3.5 w-3.5 text-[#6385FF]" />
              Video Search
            </Link>
          </>
        }
      />

      {/* Primary Operational Metrics */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total Events Detected"
          value="1,284"
          subtext="24h multimodal demonstration window"
          icon={<Activity className="h-4 w-4 text-[#6385FF]" />}
          badge={<Badge variant="demo">DEMO</Badge>}
        />
        <MetricCard
          label="Active Incidents"
          value={String(activeIncidentCount)}
          subtext={`${incidents.length} total tracked cases in queue`}
          icon={<AlertTriangle className="h-4 w-4 text-[#F06470]" />}
          badge={
            <Badge variant={activeIncidentCount > 0 ? "critical" : "success"}>
              {activeIncidentCount > 0 ? "ACTION REQ" : "CLEAR"}
            </Badge>
          }
        />
        <MetricCard
          label="Processed Frames"
          value="482,910"
          subtext="6 demo camera feeds · 15–30 FPS"
          icon={<Film className="h-4 w-4 text-[#36C995]" />}
          badge={<Badge variant="demo">DEMO</Badge>}
        />
        <MetricCard
          label="Avg Inference Latency"
          value={inferenceProviderType === "mock" ? "16 ms" : "28 ms"}
          subtext={
            inferenceProviderType === "disconnected"
              ? "Target YOLOv8n budget (Model Offline)"
              : "Active client simulation loop"
          }
          icon={<Gauge className="h-4 w-4 text-[#F3B84B]" />}
          badge={<Badge variant="muted">ONNX / CUDA</Badge>}
        />
      </div>

      {/* Pipeline Status Strip */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Card>
          <CardContent className="flex items-center justify-between gap-3 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#293448] bg-[#111827] text-[#6385FF]">
                <Cpu className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Current Deployed Model
                </div>
                <div className="truncate text-xs font-semibold text-[#F3F6FC]">
                  YOLOv8n + ByteTrack + OpenCLIP
                </div>
              </div>
            </div>
            <Badge variant="muted">v8.2.0</Badge>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between gap-3 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#293448] bg-[#111827] text-[#36C995]">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Model Health
                </div>
                <div className="truncate text-xs font-semibold text-[#F3F6FC]">
                  {inferenceProviderType === "disconnected"
                    ? "Interfaces Ready (Weights Unloaded)"
                    : inferenceProviderType === "mock"
                      ? "Simulated Demo Active"
                      : "Interface Configured"}
                </div>
              </div>
            </div>
            <Badge variant={inferenceProviderType === "disconnected" ? "warning" : "accent"}>
              {inferenceProviderType === "disconnected" ? "Standby" : "Demo"}
            </Badge>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center justify-between gap-3 py-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[#293448] bg-[#111827] text-[#F3B84B]">
                <Layers className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Video Processing Status
                </div>
                <div className="truncate text-xs font-semibold text-[#F3F6FC]">
                  Browser Playback Ready · FFmpeg Standby
                </div>
              </div>
            </div>
            <Badge variant="success">Ready</Badge>
          </CardContent>
        </Card>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <div>
              <CardTitle>Detection Activity Graph</CardTitle>
              <p className="text-xs text-[#94A3B8]">
                24-hour visual detections vs acoustic YAMNet & Whisper triggers
              </p>
            </div>
            <Badge variant="demo">Demo Series</Badge>
          </CardHeader>
          <CardContent className="h-[270px] pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={DETECTION_ACTIVITY_SERIES}
                margin={{ top: 6, right: 8, left: -14, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="visualGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6385FF" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#6385FF" stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="audioGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#36C995" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#36C995" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#293448" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="hour" stroke="#94A3B8" fontSize={11} tickLine={false} />
                <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#1C2638",
                    borderColor: "#293448",
                    borderRadius: "6px",
                    fontSize: "12px",
                    color: "#F3F6FC",
                  }}
                />
                <Legend
                  verticalAlign="top"
                  height={28}
                  iconType="circle"
                  iconSize={8}
                  wrapperStyle={{ fontSize: "11px", color: "#94A3B8" }}
                />
                <Area
                  type="monotone"
                  dataKey="visual"
                  name="Visual Detections"
                  stroke="#6385FF"
                  strokeWidth={2}
                  fill="url(#visualGrad)"
                />
                <Area
                  type="monotone"
                  dataKey="audio"
                  name="Audio Events"
                  stroke="#36C995"
                  strokeWidth={2}
                  fill="url(#audioGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <div>
              <CardTitle>Event Category Distribution</CardTitle>
              <p className="text-xs text-[#94A3B8]">
                Classified detections across multimodal pipeline
              </p>
            </div>
            <Badge variant="demo">Demo Series</Badge>
          </CardHeader>
          <CardContent className="h-[270px] pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={CATEGORY_DISTRIBUTION}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 6, bottom: 0 }}
              >
                <CartesianGrid stroke="#293448" strokeDasharray="3 3" horizontal={false} />
                <XAxis type="number" stroke="#94A3B8" fontSize={11} tickLine={false} />
                <YAxis
                  dataKey="category"
                  type="category"
                  stroke="#94A3B8"
                  fontSize={11}
                  width={84}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{ fill: "#1C2638", opacity: 0.45 }}
                  contentStyle={{
                    backgroundColor: "#1C2638",
                    borderColor: "#293448",
                    borderRadius: "6px",
                    fontSize: "12px",
                    color: "#F3F6FC",
                  }}
                />
                <Bar dataKey="count" name="Events" radius={[0, 4, 4, 0]} barSize={18}>
                  {CATEGORY_DISTRIBUTION.map((entry) => (
                    <Cell key={entry.category} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Operational Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Recent Incident Timeline */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Recent Incident Timeline</CardTitle>
            <Link
              to="/incidents"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#6385FF] hover:underline"
            >
              Incident Center <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[#293448] p-0">
            {incidents.slice(0, 4).map((inc) => (
              <Link
                key={inc.id}
                to="/incidents"
                className="flex items-start justify-between gap-3 px-4 py-3 transition-colors hover:bg-[#1C2638]/55"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-medium text-[#6385FF] tabular-nums">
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
                  <div className="truncate text-xs font-medium text-[#F3F6FC]">{inc.title}</div>
                  <div className="truncate text-[11px] text-[#94A3B8]">
                    {inc.cameraSource} · {inc.evidenceClip.totalClipSec}s clip window
                  </div>
                </div>
                <Badge variant={inc.status === "confirmed" ? "success" : "default"}>
                  {inc.status}
                </Badge>
              </Link>
            ))}
          </CardContent>
        </Card>

        {/* Model Performance Summary */}
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle>Model Performance Summary</CardTitle>
            <Link
              to="/mlops"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#6385FF] hover:underline"
            >
              MLOps <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </CardHeader>
          <CardContent className="space-y-2">
            {DEMO_MODELS.slice(0, 5).map((mdl) => (
              <div
                key={mdl.id}
                className="flex items-center justify-between gap-2 rounded-md border border-[#293448] bg-[#111827] px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-[#F3F6FC]">{mdl.name}</div>
                  <div className="font-mono text-[10px] text-[#94A3B8] tabular-nums">
                    {mdl.runtime} · {mdl.avgLatencyMs} ms
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="font-mono text-xs font-semibold text-[#36C995] tabular-nums">
                    {mdl.metricValue}
                  </div>
                  <div className="text-[10px] text-[#94A3B8]">{mdl.metricLabel}</div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* System Health & Recent Alerts */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>System Health & Alerts</CardTitle>
            <Server className="h-4 w-4 text-[#94A3B8]" />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2.5">
              <ServiceRow name="Frontend Console" status="Operational" tone="ok" />
              <ServiceRow name="Webcam MediaStream" status="Ready" tone="ok" />
              <ServiceRow name="FastAPI Inference" status="Offline (Stub)" tone="warn" />
              <ServiceRow name="Qdrant Vector DB" status="Demo Index" tone="warn" />
              <ServiceRow name="MLflow Registry" status="Seeded" tone="warn" />
            </div>

            <div className="border-t border-[#293448] pt-3">
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                Recent Alerts
              </div>
              <div className="space-y-2">
                {notifications.slice(0, 2).map((n) => (
                  <Link
                    key={n.id}
                    to={n.route || "/incidents"}
                    className="block rounded-md border border-[#293448] bg-[#111827] p-2.5 text-[11px] transition-colors hover:border-[#3A4863]"
                  >
                    <div className="truncate font-medium text-[#F3F6FC]">{n.title}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-[#94A3B8]">
                      {n.timestamp}
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ServiceRow({
  name,
  status,
  tone,
}: {
  name: string;
  status: string;
  tone: "ok" | "warn";
}) {
  return (
    <div className="flex items-center justify-between text-xs">
      <span className="text-[#94A3B8]">{name}</span>
      <span className="flex items-center gap-1.5 font-mono text-[11px] text-[#F3F6FC]">
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            tone === "ok" ? "bg-[#36C995]" : "bg-[#F3B84B]"
          }`}
        />
        {status}
      </span>
    </div>
  );
}
