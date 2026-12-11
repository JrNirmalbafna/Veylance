import type {
  BoundingBox,
  DetectedObject,
  InferenceFrameResult,
  InferenceProviderStatus,
  InferenceProviderType,
  RestrictedZone,
  TrackPoint,
} from "@/types/veylance";

/**
 * Unified inference provider contract allowing seamless hot-swap between:
 * - DisconnectedInferenceProvider (default honest state when no weights are loaded)
 * - MockInferenceProvider (explicitly labeled simulated demonstration detections)
 * - ONNXInferenceProvider (ONNX Runtime Web browser execution)
 * - RemoteInferenceProvider (FastAPI + CUDA GPU server)
 */
export interface InferenceProvider {
  readonly type: InferenceProviderType;
  getStatus(): InferenceProviderStatus;
  initialize(): Promise<void>;
  analyzeFrame(
    frameInput: HTMLVideoElement | HTMLCanvasElement | null,
    zones: RestrictedZone[],
    frameId: number
  ): Promise<InferenceFrameResult>;
  dispose(): Promise<void>;
}

function boxesIntersect(a: BoundingBox, b: BoundingBox): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

export class DisconnectedInferenceProvider implements InferenceProvider {
  readonly type: InferenceProviderType = "disconnected";

  getStatus(): InferenceProviderStatus {
    return {
      provider: "disconnected",
      label: "Model Not Connected",
      connected: false,
      isSimulated: false,
      modelName: "No model weights loaded",
      modelVersion: "—",
      runtime: "None",
      message:
        "Live camera stream is active without ML inference. Enable Simulated Demonstration Mode or attach ONNX / FastAPI backend.",
    };
  }

  async initialize(): Promise<void> {
    // Intentionally a no-op when disconnected
  }

  async analyzeFrame(
    _frameInput: HTMLVideoElement | HTMLCanvasElement | null,
    _zones: RestrictedZone[],
    frameId: number
  ): Promise<InferenceFrameResult> {
    return {
      frameId,
      timestampMs: Date.now(),
      latencyMs: 0,
      detections: [],
      zoneBreaches: [],
      providerStatus: this.getStatus(),
    };
  }

  async dispose(): Promise<void> {}
}

interface SimulatedActorState {
  trackId: string;
  label: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  trail: TrackPoint[];
}

/**
 * Generates deterministic moving detections for live UI demonstration.
 * Every detection returned carries `isSimulated: true` so the UI never
 * misrepresents simulated overlays as real ML inference.
 */
export class MockInferenceProvider implements InferenceProvider {
  readonly type: InferenceProviderType = "mock";

  private actors: SimulatedActorState[] = [
    {
      trackId: "SIM-TRK-101",
      label: "person",
      x: 0.16,
      y: 0.24,
      vx: 0.0085,
      vy: 0.0032,
      width: 0.17,
      height: 0.52,
      trail: [],
    },
    {
      trackId: "SIM-TRK-102",
      label: "backpack",
      x: 0.62,
      y: 0.44,
      vx: -0.0045,
      vy: 0.0025,
      width: 0.11,
      height: 0.18,
      trail: [],
    },
  ];

  getStatus(): InferenceProviderStatus {
    return {
      provider: "mock",
      label: "Simulated Demonstration Mode",
      connected: true,
      isSimulated: true,
      modelName: "Simulated YOLOv8n + ByteTrack (Demo)",
      modelVersion: "demo-synthetic",
      runtime: "Client Simulation Loop",
      message:
        "Displaying synthetic tracking trajectories for demonstration. Not real computer vision inference.",
    };
  }

  async initialize(): Promise<void> {}

  async analyzeFrame(
    _frameInput: HTMLVideoElement | HTMLCanvasElement | null,
    zones: RestrictedZone[],
    frameId: number
  ): Promise<InferenceFrameResult> {
    const now = Date.now();
    const detections: DetectedObject[] = [];
    const zoneBreaches: InferenceFrameResult["zoneBreaches"] = [];

    this.actors = this.actors.map((actor, idx) => {
      let nx = actor.x + actor.vx;
      let ny = actor.y + actor.vy;
      let nvx = actor.vx;
      let nvy = actor.vy;

      if (nx < 0.06 || nx + actor.width > 0.94) {
        nvx = -nvx;
        nx = Math.max(0.06, Math.min(0.94 - actor.width, nx));
      }
      if (ny < 0.1 || ny + actor.height > 0.92) {
        nvy = -nvy;
        ny = Math.max(0.1, Math.min(0.92 - actor.height, ny));
      }

      const center: TrackPoint = {
        x: nx + actor.width / 2,
        y: ny + actor.height * 0.85,
        timestampMs: now,
      };
      const trail = [...actor.trail, center].slice(-18);

      const bbox: BoundingBox = {
        x: nx,
        y: ny,
        width: actor.width,
        height: actor.height,
      };

      const breachedZone = zones.find((z) => z.active && boxesIntersect(bbox, z.bbox));
      const conf = Number((0.86 + Math.sin(frameId * 0.15 + idx) * 0.06).toFixed(2));

      if (breachedZone) {
        zoneBreaches.push({
          zoneId: breachedZone.id,
          zoneName: breachedZone.name,
          trackId: actor.trackId,
          objectLabel: actor.label,
          confidence: conf,
          timestampMs: now,
          isSimulated: true,
        });
      }

      detections.push({
        id: `sim-${actor.trackId}-${frameId}`,
        trackId: actor.trackId,
        label: actor.label,
        category: breachedZone ? "intrusion" : "object_detection",
        confidence: conf,
        bbox,
        trail,
        inRestrictedZone: breachedZone?.name,
        poseKeypointsSummary: actor.label === "person" ? "upright (demo)" : undefined,
        timestampMs: now,
        isSimulated: true,
      });

      return { ...actor, x: nx, y: ny, vx: nvx, vy: nvy, trail };
    });

    return {
      frameId,
      timestampMs: now,
      latencyMs: 14 + (frameId % 5),
      detections,
      zoneBreaches,
      providerStatus: this.getStatus(),
    };
  }

  async dispose(): Promise<void> {}
}

/**
 * Interface stub for browser-side ONNX Runtime Web execution (WebGPU / WASM).
 * Ready to load quantized YOLOv8n .onnx weights hosted locally or on Hugging Face.
 */
export class ONNXInferenceProvider implements InferenceProvider {
  readonly type: InferenceProviderType = "onnx-web";
  private modelUrl: string;
  private isLoaded = false;

  constructor(modelUrl = "/models/yolov8n.onnx") {
    this.modelUrl = modelUrl;
  }

  getStatus(): InferenceProviderStatus {
    return {
      provider: "onnx-web",
      label: this.isLoaded ? "ONNX Runtime Web (Active)" : "ONNX Runtime Web (Weights Missing)",
      connected: this.isLoaded,
      isSimulated: false,
      modelName: `yolov8n.onnx (${this.modelUrl})`,
      modelVersion: "8.2.0-onnx",
      runtime: "WebGPU / WASM",
      message: this.isLoaded
        ? "Running client-side ONNX tensor inference."
        : "ONNX Runtime Web interface ready. Place yolov8n.onnx in /public/models/ and install onnxruntime-web to activate.",
    };
  }

  async initialize(): Promise<void> {
    // Future: const ort = await import("onnxruntime-web");
    // this.session = await ort.InferenceSession.create(this.modelUrl, { executionProviders: ["webgpu", "wasm"] });
    this.isLoaded = false;
  }

  async analyzeFrame(
    _frameInput: HTMLVideoElement | HTMLCanvasElement | null,
    _zones: RestrictedZone[],
    frameId: number
  ): Promise<InferenceFrameResult> {
    return {
      frameId,
      timestampMs: Date.now(),
      latencyMs: 0,
      detections: [],
      zoneBreaches: [],
      providerStatus: this.getStatus(),
    };
  }

  async dispose(): Promise<void> {
    this.isLoaded = false;
  }
}

/**
 * Interface stub for remote Python FastAPI + CUDA inference server.
 */
export class RemoteInferenceProvider implements InferenceProvider {
  readonly type: InferenceProviderType = "fastapi-remote";
  private endpointUrl: string;
  private connected = false;

  constructor(endpointUrl = "http://localhost:8000/api/v1/infer") {
    this.endpointUrl = endpointUrl;
  }

  getStatus(): InferenceProviderStatus {
    return {
      provider: "fastapi-remote",
      label: this.connected ? "FastAPI Remote Connected" : "FastAPI Endpoint Offline",
      connected: this.connected,
      isSimulated: false,
      modelName: "FastAPI YOLOv8 + ByteTrack + YAMNet",
      modelVersion: "remote-v1",
      runtime: `HTTP/WS (${this.endpointUrl})`,
      message: this.connected
        ? `Streaming frames to ${this.endpointUrl}`
        : `No FastAPI inference server reachable at ${this.endpointUrl}.`,
    };
  }

  async initialize(): Promise<void> {
    try {
      const healthUrl = this.endpointUrl.replace(/\/infer$/, "/health");
      const res = await fetch(healthUrl, { signal: AbortSignal.timeout(1500) });
      this.connected = res.ok;
    } catch {
      this.connected = false;
    }
  }

  async analyzeFrame(
    _frameInput: HTMLVideoElement | HTMLCanvasElement | null,
    _zones: RestrictedZone[],
    frameId: number
  ): Promise<InferenceFrameResult> {
    // Future: serialize canvas frame to JPEG blob -> POST or WebSocket to FastAPI
    return {
      frameId,
      timestampMs: Date.now(),
      latencyMs: 0,
      detections: [],
      zoneBreaches: [],
      providerStatus: this.getStatus(),
    };
  }

  async dispose(): Promise<void> {
    this.connected = false;
  }
}

export function createInferenceProvider(
  type: InferenceProviderType,
  endpointUrl?: string
): InferenceProvider {
  switch (type) {
    case "mock":
      return new MockInferenceProvider();
    case "onnx-web":
      return new ONNXInferenceProvider();
    case "fastapi-remote":
      return new RemoteInferenceProvider(endpointUrl);
    case "disconnected":
    default:
      return new DisconnectedInferenceProvider();
  }
}

