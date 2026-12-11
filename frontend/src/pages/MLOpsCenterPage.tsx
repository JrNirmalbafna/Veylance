import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Cpu,
  Database,
  GitBranch,
  HardDrive,
  Layers,
  RefreshCw,
  Search,
  Server,
  Sparkles,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { EmptyState } from "@/components/common/EmptyState";
import { MetricCard } from "@/components/common/MetricCard";
import { PageHeader } from "@/components/common/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useVeylance } from "@/context/VeylanceContext";
import {
  mlopsService,
  type BrowserComputeCapabilities,
} from "@/services/mlopsService";

type ModelGroupFilter = "all" | "vision" | "audio" | "multimodal";

export function MLOpsCenterPage() {
  const { backendConfig } = useVeylance();
  const models = mlopsService.getRegisteredModels();
  const [caps, setCaps] = useState<BrowserComputeCapabilities | null>(null);
  const [pingResults, setPingResults] = useState<
    Record<string, { ok: boolean; latencyMs: number; detail: string }>
  >({});
  const [pinging, setPinging] = useState(false);
  const [familyFilter, setFamilyFilter] = useState<ModelGroupFilter>("all");
  const [modelSearch, setModelSearch] = useState("");

  useEffect(() => {
    setCaps(mlopsService.detectBrowserCapabilities());
  }, []);

  const runHealthChecks = async () => {
    setPinging(true);
    const targets: Array<[string, string]> = [
      ["FastAPI", backendConfig.fastApiUrl],
      ["Qdrant", backendConfig.qdrantUrl],
      ["MLflow", backendConfig.mlflowUri],
      ["Object Storage", backendConfig.objectStorageEndpoint],
    ];
    const entries: Record<string, { ok: boolean; latencyMs: number; detail: string }> = {};
    for (const [name, url] of targets) {
      entries[name] = await mlopsService.pingEndpoint(url);
    }
    setPingResults(entries);
    setPinging(false);
  };

  const filteredModels = useMemo(() => {
    return models.filter((m) => {
      if (
        familyFilter === "vision" &&
        !["Vision", "Tracking", "Pose"].includes(m.family)
      ) {
        return false;
      }
      if (familyFilter === "audio" && !["Audio", "Speech"].includes(m.family)) {
        return false;
      }
      if (
        familyFilter === "multimodal" &&
        !["Multimodal", "Anomaly"].includes(m.family)
      ) {
        return false;
      }
      if (modelSearch.trim()) {
        const q = modelSearch.toLowerCase();
        return (
          m.name.toLowerCase().includes(q) ||
          m.hfRepo.toLowerCase().includes(q) ||
          m.runtime.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [models, familyFilter, modelSearch]);

  const onnxCount = models.filter((m) => m.runtime === "ONNX Runtime Web").length;
  const readyCount = models.filter((m) => m.status === "ready").length;

  const latencyChartData = models.map((m) => ({
    name: m.name.split(" ")[0],
    latency: m.avgLatencyMs,
  }));

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <PageHeader
        title="MLOps Center & Model Registry"
        description="Inspect ONNX Runtime Web hardware readiness, Hugging Face model repos, MLflow runs, and Qdrant vector schemas."
        badge={<Badge variant="demo">Architecture & Benchmarks</Badge>}
        actions={
          <Button size="sm" variant="secondary" onClick={runHealthChecks} disabled={pinging}>
            <RefreshCw className={`h-3.5 w-3.5 ${pinging ? "animate-spin" : ""}`} />
            {pinging ? "Pinging Services..." : "Test Backend Endpoints"}
          </Button>
        }
      />

      {/* Executive Summary Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Registered Models"
          value={String(models.length)}
          subtext={`${readyCount} marked ready · seeded catalog`}
          icon={<Cpu className="h-4 w-4 text-[#6385FF]" />}
        />
        <MetricCard
          label="ONNX Web Edge Targets"
          value={String(onnxCount)}
          subtext="YOLOv8n + YAMNet client-ready"
          icon={<Layers className="h-4 w-4 text-[#36C995]" />}
        />
        <MetricCard
          label="Qdrant Collections"
          value="2"
          subtext="512-d OpenCLIP + 1024-d Audio"
          icon={<Database className="h-4 w-4 text-[#F3B84B]" />}
        />
        <MetricCard
          label="Browser Compute"
          value={caps?.webGpuSupported ? "WebGPU" : "WASM"}
          subtext={`${caps?.hardwareConcurrency ?? 4} logical CPU threads`}
          icon={<Server className="h-4 w-4 text-[#8AA4FF]" />}
        />
      </div>

      {/* Browser ONNX Web Capabilities + Vector Infrastructure */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Browser Edge Compute Capabilities</CardTitle>
            <Badge variant="accent">Live Hardware Check</Badge>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <CapabilityBox
              label="WebGPU Acceleration"
              value={caps?.webGpuSupported ? "Available" : "Unavailable (WASM Fallback)"}
              ok={Boolean(caps?.webGpuSupported)}
            />
            <CapabilityBox
              label="WebAssembly (WASM)"
              value={caps?.webAssemblySupported ? "Supported" : "Unsupported"}
              ok={Boolean(caps?.webAssemblySupported)}
            />
            <CapabilityBox
              label="Logical CPU Cores"
              value={`${caps?.hardwareConcurrency ?? "—"} threads`}
              ok
            />
            <CapabilityBox
              label="MediaDevices Webcam"
              value={caps?.mediaDevicesSupported ? "Supported" : "Unavailable"}
              ok={Boolean(caps?.mediaDevicesSupported)}
            />
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Service Endpoint Reachability</CardTitle>
            <Server className="h-4 w-4 text-[#94A3B8]" />
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {[
              { name: "FastAPI", url: backendConfig.fastApiUrl, icon: <Server className="h-3.5 w-3.5" /> },
              { name: "Qdrant", url: backendConfig.qdrantUrl, icon: <Database className="h-3.5 w-3.5" /> },
              { name: "MLflow", url: backendConfig.mlflowUri, icon: <GitBranch className="h-3.5 w-3.5" /> },
              { name: "Object Storage", url: backendConfig.objectStorageEndpoint, icon: <HardDrive className="h-3.5 w-3.5" /> },
            ].map((svc) => {
              const res = pingResults[svc.name];
              return (
                <div
                  key={svc.name}
                  className="rounded-md border border-[#293448] bg-[#111827] p-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-medium text-[#F3F6FC]">
                      {svc.icon} {svc.name}
                    </span>
                    <Badge variant={res?.ok ? "success" : "muted"}>
                      {res ? (res.ok ? `${res.latencyMs}ms` : "Offline") : "Not Tested"}
                    </Badge>
                  </div>
                  <div className="mt-1 truncate font-mono text-[10px] text-[#94A3B8]">
                    {svc.url}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>

      {/* Model Registry Table with Filter & Search */}
      <Card>
        <CardHeader className="flex-wrap">
          <div className="flex items-center gap-2.5">
            <CardTitle>Model Registry (Hugging Face + MLflow + ONNX)</CardTitle>
            <Badge variant="demo">Seeded Specifications</Badge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
              <Input
                value={modelSearch}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder="Filter models..."
                className="h-8 w-44 pl-8 text-xs"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "vision", label: "Vision" },
                  { id: "audio", label: "Audio & Speech" },
                  { id: "multimodal", label: "Multimodal" },
                ] as Array<{ id: ModelGroupFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFamilyFilter(tab.id)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    familyFilter === tab.id
                      ? "bg-[#6385FF] text-white"
                      : "border border-[#293448] bg-[#111827] text-[#94A3B8] hover:text-[#F3F6FC]"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>

        <CardContent className="overflow-x-auto p-0">
          {filteredModels.length === 0 ? (
            <div className="p-4">
              <EmptyState
                icon={<Cpu className="h-4 w-4" />}
                title="No models match your filter"
                description="Reset the family tab or search input to view all registered models."
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setFamilyFilter("all");
                      setModelSearch("");
                    }}
                  >
                    Reset Filter
                  </Button>
                }
              />
            </div>
          ) : (
            <table className="w-full min-w-[760px] text-left text-xs">
              <thead className="border-b border-[#293448] bg-[#111827] text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8]">
                <tr>
                  <th className="px-4 py-2.5">Model</th>
                  <th className="px-4 py-2.5">Family</th>
                  <th className="px-4 py-2.5">Runtime Target</th>
                  <th className="px-4 py-2.5">Latency</th>
                  <th className="px-4 py-2.5">Benchmark</th>
                  <th className="px-4 py-2.5">Hugging Face / MLflow</th>
                  <th className="px-4 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#293448]">
                {filteredModels.map((m) => (
                  <tr key={m.id} className="hover:bg-[#1C2638]/45">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#F3F6FC]">{m.name}</div>
                      <div className="font-mono text-[10px] text-[#94A3B8]">{m.inputSpec}</div>
                    </td>
                    <td className="px-4 py-3 text-[#94A3B8]">{m.family}</td>
                    <td className="px-4 py-3 font-mono text-[11px] text-[#F3F6FC]">
                      {m.runtime}
                    </td>
                    <td className="px-4 py-3 font-mono text-[#36C995] tabular-nums">
                      {m.avgLatencyMs} ms
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      <div className="font-mono font-semibold text-[#F3F6FC]">{m.metricValue}</div>
                      <div className="text-[10px] text-[#94A3B8]">{m.metricLabel}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-[10px]">
                      <div className="text-[#6385FF]">{m.hfRepo}</div>
                      <div className="text-[#94A3B8]">Run: {m.mlflowRunId}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          m.status === "ready" || m.status === "healthy"
                            ? "success"
                            : m.status === "staged"
                              ? "accent"
                              : "warning"
                        }
                      >
                        {m.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>

      {/* Latency Chart & Qdrant Vector Collections */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Per-Model Target Inference Latency</CardTitle>
            <Badge variant="demo">Reference Profile</Badge>
          </CardHeader>
          <CardContent className="h-[240px] pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={latencyChartData}
                margin={{ top: 6, right: 10, left: -12, bottom: 0 }}
              >
                <CartesianGrid stroke="#293448" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="name" stroke="#94A3B8" fontSize={11} tickLine={false} />
                <YAxis
                  stroke="#94A3B8"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v) => `${v}ms`}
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
                <Bar
                  dataKey="latency"
                  name="Latency (ms)"
                  fill="#6385FF"
                  radius={[4, 4, 0, 0]}
                  barSize={30}
                />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Qdrant Vector Collections Schema</CardTitle>
            <Sparkles className="h-4 w-4 text-[#6385FF]" />
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="rounded-md border border-[#293448] bg-[#111827] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-[#F3F6FC]">
                  veylance_keyframes_clip
                </span>
                <Badge variant="accent">512-d Cosine</Badge>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#94A3B8]">
                Indexes OpenCLIP ViT-B/32 frame embeddings alongside YOLO object metadata and video timestamp windows.
              </p>
            </div>
            <div className="rounded-md border border-[#293448] bg-[#111827] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-[#F3F6FC]">
                  veylance_audio_events
                </span>
                <Badge variant="success">1024-d / Hybrid</Badge>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-[#94A3B8]">
                Indexes YAMNet acoustic class embeddings and Whisper transcript segments for natural-language audio search.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function CapabilityBox({ label, value, ok }: { label: string; value: string; ok: boolean }) {
  return (
    <div className="rounded-md border border-[#293448] bg-[#111827] p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[#94A3B8]">{label}</span>
        <CheckCircle2 className={`h-3.5 w-3.5 shrink-0 ${ok ? "text-[#36C995]" : "text-[#F3B84B]"}`} />
      </div>
      <div className="mt-1 font-mono font-medium text-[#F3F6FC] tabular-nums">{value}</div>
    </div>
  );
}
