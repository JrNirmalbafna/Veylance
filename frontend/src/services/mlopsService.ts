import { DEMO_MODELS } from "@/data/demoData";
import type { BackendEndpointsConfig, ModelRegistryEntry } from "@/types/veylance";

export const DEFAULT_BACKEND_CONFIG: BackendEndpointsConfig = {
  fastApiUrl: "http://localhost:8000",
  qdrantUrl: "http://localhost:6333",
  mlflowUri: "http://localhost:5000",
  objectStorageEndpoint: "http://localhost:9000",
  huggingFaceMirror: "https://huggingface.co",
  defaultInferenceProvider: "disconnected",
  evidencePreRollSec: 10,
  evidencePostRollSec: 10,
  localOnlyInvestigation: true,
};

export interface BrowserComputeCapabilities {
  webGpuSupported: boolean;
  webAssemblySupported: boolean;
  hardwareConcurrency: number;
  mediaDevicesSupported: boolean;
}

class MLOpsService {
  getRegisteredModels(): ModelRegistryEntry[] {
    return DEMO_MODELS;
  }

  detectBrowserCapabilities(): BrowserComputeCapabilities {
    const nav = navigator as Navigator & { gpu?: unknown };
    return {
      webGpuSupported: Boolean(nav.gpu),
      webAssemblySupported: typeof WebAssembly === "object",
      hardwareConcurrency: navigator.hardwareConcurrency || 4,
      mediaDevicesSupported: Boolean(navigator.mediaDevices?.getUserMedia),
    };
  }

  async pingEndpoint(url: string): Promise<{ ok: boolean; latencyMs: number; detail: string }> {
    const start = performance.now();
    try {
      await fetch(url, { mode: "no-cors", signal: AbortSignal.timeout(1500) });
      return {
        ok: true,
        latencyMs: Math.round(performance.now() - start),
        detail: "Reachable",
      };
    } catch {
      return {
        ok: false,
        latencyMs: Math.round(performance.now() - start),
        detail: "Unreachable (Offline / Local frontend mode)",
      };
    }
  }
}

export const mlopsService = new MLOpsService();

