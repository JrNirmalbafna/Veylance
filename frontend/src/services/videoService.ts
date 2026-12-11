import { buildDemoInvestigationResult } from "@/data/demoData";
import type {
  AnalysisConfig,
  InvestigationAnalysisResult,
  LocalVideoMetadata,
} from "@/types/veylance";

export interface RemoteVideoAnalysisJob {
  jobId: string;
  endpoint: string;
  ffmpegPreprocess: boolean;
  status: "queued" | "unavailable";
}

class VideoService {
  /**
   * Extracts local browser metadata from an uploaded video file without
   * transmitting any bytes to a remote server.
   */
  async inspectLocalFile(file: File): Promise<LocalVideoMetadata> {
    const objectUrl = URL.createObjectURL(file);
    return new Promise((resolve, reject) => {
      const video = document.createElement("video");
      video.preload = "metadata";
      video.src = objectUrl;

      video.onloadedmetadata = () => {
        resolve({
          name: file.name,
          sizeBytes: file.size,
          mimeType: file.type || "video/mp4",
          durationSec: Number.isFinite(video.duration) ? video.duration : 0,
          width: video.videoWidth || 1280,
          height: video.videoHeight || 720,
          objectUrl,
          isSampleDemo: false,
        });
      };

      video.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Could not decode local video metadata in browser."));
      };
    });
  }

  /**
   * Creates an in-browser synthesized WebM/Canvas demo stream or virtual sample metadata
   * so visitors can test Investigation Lab even without a local video file on disk.
   */
  createVirtualSampleMetadata(): LocalVideoMetadata {
    return {
      name: "demo_corridor_multimodal_sample.mp4",
      sizeBytes: 18_450_220,
      mimeType: "video/mp4",
      durationSec: 60,
      width: 1920,
      height: 1080,
      objectUrl: "",
      isSampleDemo: true,
    };
  }

  revokeLocalUrl(url: string): void {
    if (url && url.startsWith("blob:")) {
      URL.revokeObjectURL(url);
    }
  }

  /**
   * Runs local demonstration multimodal analysis based on the user's selected
   * analysis categories. Explicitly flagged as simulated preview.
   */
  async runLocalPreviewAnalysis(
    metadata: LocalVideoMetadata,
    config: AnalysisConfig
  ): Promise<InvestigationAnalysisResult> {
    await new Promise((r) => setTimeout(r, 550));
    const base = buildDemoInvestigationResult(metadata.name, metadata.durationSec);

    const filteredVisual = base.visualEvents.filter((ev) => {
      if (ev.type === "person_detection" && !config.objectDetection) return false;
      if (ev.type === "object_movement" && !config.objectTracking && !config.objectDetection)
        return false;
      if (ev.type === "fall_indicator" && !config.poseAnalysis) return false;
      if (ev.type === "sudden_movement" && !config.videoAnomalyAnalysis && !config.poseAnalysis)
        return false;
      if (ev.type === "zone_intrusion" && !config.restrictedZoneIntrusion) return false;
      return true;
    });

    const filteredAudio = config.audioAnalysis ? base.audioEvents : [];
    const filteredCorrelations = base.correlations.filter(
      (c) =>
        filteredVisual.some((v) => v.id === c.visualEvent.id) &&
        filteredAudio.some((a) => a.id === c.audioEvent.id)
    );

    return {
      ...base,
      visualEvents: filteredVisual,
      audioEvents: filteredAudio,
      correlations: filteredCorrelations,
    };
  }

  /**
   * Prepared FastAPI + FFmpeg backend submission interface.
   */
  async submitToRemoteFastAPI(
    _file: File,
    _config: AnalysisConfig,
    fastApiBaseUrl: string
  ): Promise<RemoteVideoAnalysisJob> {
    return {
      jobId: `job_offline_${Date.now()}`,
      endpoint: `${fastApiBaseUrl}/api/v1/investigations/analyze`,
      ffmpegPreprocess: true,
      status: "unavailable",
    };
  }
}

export const videoService = new VideoService();

