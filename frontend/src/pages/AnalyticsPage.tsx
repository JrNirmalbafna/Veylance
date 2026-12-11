import { Activity, BarChart3, Clock, Layers } from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { MetricCard } from "@/components/common/MetricCard";
import { PageHeader } from "@/components/common/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const WEEKLY_VOLUME = [
  { day: "Mon", visual: 312, audio: 74, correlated: 19 },
  { day: "Tue", visual: 384, audio: 91, correlated: 24 },
  { day: "Wed", visual: 298, audio: 68, correlated: 15 },
  { day: "Thu", visual: 441, audio: 112, correlated: 31 },
  { day: "Fri", visual: 506, audio: 134, correlated: 38 },
  { day: "Sat", visual: 229, audio: 49, correlated: 11 },
  { day: "Sun", visual: 194, audio: 42, correlated: 9 },
];

const CAMERA_ACTIVITY = [
  { cam: "CAM-01 Gate", events: 410 },
  { cam: "CAM-02 Atrium", events: 528 },
  { cam: "CAM-03 Stairs", events: 184 },
  { cam: "CAM-04 Server", events: 96 },
  { cam: "CAM-05 Lab", events: 215 },
  { cam: "CAM-07 Bay", events: 302 },
];

const MODALITY_BREAKDOWN = [
  { name: "Visual Only", value: 68, color: "#6385FF" },
  { name: "Audio Only", value: 18, color: "#F3B84B" },
  { name: "Multimodal Correlated", value: 14, color: "#36C995" },
];

export function AnalyticsPage() {
  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <PageHeader
        title="Multimodal Surveillance Analytics"
        description="Historical detection volume, zone hotspot distribution, and audio-visual correlation rates across demonstration cameras."
        badge={<Badge variant="demo">Demonstration Telemetry</Badge>}
      />

      {/* KPI Row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="7-Day Total Events"
          value="2,364"
          subtext="Demonstration dataset aggregate"
          icon={<BarChart3 className="h-4 w-4 text-[#6385FF]" />}
        />
        <MetricCard
          label="Multimodal Correlation Rate"
          value="14.2%"
          subtext="Co-occurring within ±2.5s window"
          icon={<Layers className="h-4 w-4 text-[#36C995]" />}
        />
        <MetricCard
          label="Analyst Confirmation Rate"
          value="78.5%"
          subtext="Verified vs dismissed cases"
          icon={<Activity className="h-4 w-4 text-[#F3B84B]" />}
        />
        <MetricCard
          label="p95 Inference Latency"
          value="44 ms"
          subtext="Target CUDA / ONNX frame budget"
          icon={<Clock className="h-4 w-4 text-[#8AA4FF]" />}
        />
      </div>

      {/* Main Charts */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle>7-Day Detection & Correlation Volume</CardTitle>
            <Badge variant="demo">Demo Series</Badge>
          </CardHeader>
          <CardContent className="h-[290px] pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={WEEKLY_VOLUME}
                margin={{ top: 6, right: 8, left: -14, bottom: 0 }}
              >
                <CartesianGrid stroke="#293448" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="day" stroke="#94A3B8" fontSize={11} tickLine={false} />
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
                  name="Visual Events"
                  stroke="#6385FF"
                  strokeWidth={2}
                  fill="#6385FF"
                  fillOpacity={0.16}
                />
                <Area
                  type="monotone"
                  dataKey="audio"
                  name="Audio Events"
                  stroke="#F3B84B"
                  strokeWidth={2}
                  fill="#F3B84B"
                  fillOpacity={0.14}
                />
                <Area
                  type="monotone"
                  dataKey="correlated"
                  name="Correlated Pairs"
                  stroke="#36C995"
                  strokeWidth={2}
                  fill="#36C995"
                  fillOpacity={0.2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle>Event Modality Share</CardTitle>
            <Badge variant="demo">Demo Series</Badge>
          </CardHeader>
          <CardContent className="flex h-[290px] flex-col justify-between pt-2">
            <div className="h-[195px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={MODALITY_BREAKDOWN}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={52}
                    outerRadius={78}
                    paddingAngle={3}
                  >
                    {MODALITY_BREAKDOWN.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#1C2638",
                      borderColor: "#293448",
                      borderRadius: "6px",
                      fontSize: "12px",
                      color: "#F3F6FC",
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-1.5 border-t border-[#293448] pt-3">
              {MODALITY_BREAKDOWN.map((m) => (
                <div key={m.name} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-[#94A3B8]">
                    <span
                      className="h-2.5 w-2.5 rounded-sm"
                      style={{ backgroundColor: m.color }}
                    />
                    {m.name}
                  </span>
                  <span className="font-mono text-[#F3F6FC] tabular-nums">{m.value}%</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Camera Source Activity</CardTitle>
          <Badge variant="demo">Demo Series</Badge>
        </CardHeader>
        <CardContent className="h-[245px] pt-4">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={CAMERA_ACTIVITY}
              margin={{ top: 6, right: 12, left: -12, bottom: 0 }}
            >
              <CartesianGrid stroke="#293448" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="cam" stroke="#94A3B8" fontSize={11} tickLine={false} />
              <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} />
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
              <Bar
                dataKey="events"
                name="Detections"
                fill="#6385FF"
                radius={[4, 4, 0, 0]}
                barSize={36}
              />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>
    </div>
  );
}
