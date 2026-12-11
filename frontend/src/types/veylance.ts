export type SeverityLevel = "low" | "medium" | "high" | "critical";

export type InferenceProviderType = "disconnected" | "mock" | "onnx-web" | "fastapi-remote";

export interface BoundingBox {
  /** Normalized coordinates [0..1] relative to video frame */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TrackPoint {
  x: number;
  y: number;
  timestampMs: number;
}

export type EventCategory =
  | "intrusion"
  | "loitering"
  | "fall_detection"
  | "object_detection"
  | "vehicle_activity"
  | "audio_impact"
  | "speech_alert"
  | "anomaly";

export interface DetectedObject {
  id: string;
  trackId: string;
  label: string;
  category: EventCategory;
  confidence: number;
  bbox: BoundingBox;
  trail: TrackPoint[];
  inRestrictedZone?: string;
  poseKeypointsSummary?: string;
  timestampMs: number;
  isSimulated: boolean;
}

export interface RestrictedZone {
  id: string;
  name: string;
  bbox: BoundingBox;
  active: boolean;
  severity: SeverityLevel;
  color: string;
  createdAt: string;
}

export interface InferenceProviderStatus {
  provider: InferenceProviderType;
  label: string;
  connected: boolean;
  isSimulated: boolean;
  modelName: string;
  modelVersion: string;
  runtime: string;
  message: string;
}

export interface InferenceFrameResult {
  frameId: number;
  timestampMs: number;
  latencyMs: number;
  detections: DetectedObject[];
  zoneBreaches: Array<{
    zoneId: string;
    zoneName: string;
    trackId: string;
    objectLabel: string;
    confidence: number;
    timestampMs: number;
    isSimulated: boolean;
  }>;
  providerStatus: InferenceProviderStatus;
}

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
}

export type CameraConnectionState =
  | "idle"
  | "requesting"
  | "active"
  | "paused"
  | "denied"
  | "error";

export type SearchTab =
  | "all"
  | "visual"
  | "audio"
  | "transcripts"
  | "events";

export interface SearchFilters {
  dateRange: "all" | "24h" | "7d" | "30d";
  source: string;
  category: string;
  objectType: string;
  minConfidence: number;
  maxDurationSec: number;
  severity: "all" | SeverityLevel;
  modality: "all" | "visual" | "audio" | "multimodal";
}

export interface VideoSearchResult {
  id: string;
  videoFilename: string;
  cameraSource: string;
  recordedAt: string;
  timestampSec: number;
  durationSec: number;
  clipDurationSec: number;
  eventCategory: EventCategory;
  severity: SeverityLevel;
  title: string;
  description: string;
  relevanceScore: number;
  /** Separate modality scores — never merged into a single blended probability */
  visualConfidence?: number;
  audioConfidence?: number;
  detectedObjects: string[];
  audioLabels: string[];
  transcriptSnippet?: string;
  modalities: Array<"visual" | "audio" | "transcript">;
  thumbnailSeed: {
    sceneType: "corridor" | "entrance" | "stairs" | "loading_bay" | "lobby" | "server_room";
    highlightBox: BoundingBox;
    highlightLabel: string;
    zoneBox?: BoundingBox;
    accentColor: "blue" | "red" | "yellow" | "green";
  };
  surroundingEvents: Array<{
    offsetSec: number;
    label: string;
    modality: "visual" | "audio" | "transcript";
  }>;
  retrievalMetadata: {
    clipEmbeddingMatch: string;
    qdrantPointId: string;
    yoloTags: string[];
    yamnetTags: string[];
    whisperSegment?: string;
  };
  isDemonstrationData: true;
}

export interface SearchResponse {
  query: string;
  tab: SearchTab;
  results: VideoSearchResult[];
  totalCount: number;
  latencyMs: number;
  engineLabel: string;
  isDemonstration: boolean;
}

export interface LocalVideoMetadata {
  name: string;
  sizeBytes: number;
  mimeType: string;
  durationSec: number;
  width: number;
  height: number;
  objectUrl: string;
  isSampleDemo: boolean;
}

export interface AnalysisConfig {
  objectDetection: boolean;
  objectTracking: boolean;
  loitering: boolean;
  restrictedZoneIntrusion: boolean;
  poseAnalysis: boolean;
  audioAnalysis: boolean;
  videoAnomalyAnalysis: boolean;
  targetBackend: "local-preview" | "fastapi-remote";
}

export type VisualEventType =
  | "person_detection"
  | "sudden_movement"
  | "fall_indicator"
  | "object_movement"
  | "zone_intrusion";

export type AudioEventType =
  | "shouting"
  | "impact_sound"
  | "glass_breaking"
  | "speech_transcription";

export interface VisualTimelineEvent {
  id: string;
  type: VisualEventType;
  label: string;
  timestampSec: number;
  durationSec: number;
  visualConfidence: number;
  modelName: string;
  trackId?: string;
  detectedClass: string;
  description: string;
}

export interface AudioTimelineEvent {
  id: string;
  type: AudioEventType;
  label: string;
  timestampSec: number;
  durationSec: number;
  audioConfidence: number;
  modelName: string;
  transcript?: string;
  decibelPeak?: number;
  description: string;
}

export interface CorrelatedEvent {
  id: string;
  title: string;
  timestampSec: number;
  correlationWindowSec: number;
  visualEvent: VisualTimelineEvent;
  audioEvent: AudioTimelineEvent;
  /** Kept separate intentionally: statistical meanings differ between vision and audio classifiers */
  visualConfidence: number;
  audioConfidence: number;
  evidenceStatus: "temporal_correlation_unverified" | "analyst_verified";
  assessment: string;
  severity: SeverityLevel;
}

export interface InvestigationAnalysisResult {
  videoName: string;
  analyzedAt: string;
  isSimulated: boolean;
  summaryCounts: Record<string, number>;
  visualEvents: VisualTimelineEvent[];
  audioEvents: AudioTimelineEvent[];
  correlations: CorrelatedEvent[];
  modelsReferenced: Array<{
    name: string;
    role: string;
    version: string;
    status: string;
  }>;
  waveformSamples: number[];
}

export type IncidentStatus = "open" | "investigating" | "confirmed" | "dismissed";

export interface EvidenceClipWindow {
  preRollSec: number; // Always 10s by default
  eventStartSec: number;
  eventDurationSec: number;
  postRollSec: number; // Always 10s by default
  totalClipSec: number;
  clipStatus: "ready_demo" | "queued_ffmpeg" | "not_generated";
  ffmpegCommandPreview: string;
  storageKey: string;
}

export interface Incident {
  id: string;
  title: string;
  category: EventCategory;
  severity: SeverityLevel;
  timestamp: string;
  sourceVideo: string;
  cameraSource: string;
  status: IncidentStatus;
  evidenceAvailable: boolean;
  description: string;
  evidenceClip: EvidenceClipWindow;
  visualObservations: Array<{
    timestampSec: number;
    observation: string;
    confidence: number;
    model: string;
  }>;
  audioObservations: Array<{
    timestampSec: number;
    observation: string;
    confidence: number;
    model: string;
    transcript?: string;
  }>;
  modelVersions: Record<string, string>;
  analystNotes: string;
  isDemonstrationData: true;
}

export interface ModelRegistryEntry {
  id: string;
  name: string;
  family: "Vision" | "Tracking" | "Pose" | "Audio" | "Speech" | "Multimodal" | "Anomaly";
  version: string;
  runtime: "ONNX Runtime Web" | "FastAPI GPU (CUDA)" | "FastAPI CPU";
  status: "staged" | "ready" | "not_loaded" | "healthy";
  avgLatencyMs: number;
  metricLabel: string;
  metricValue: string;
  hfRepo: string;
  mlflowRunId: string;
  inputSpec: string;
}

export interface BackendEndpointsConfig {
  fastApiUrl: string;
  qdrantUrl: string;
  mlflowUri: string;
  objectStorageEndpoint: string;
  huggingFaceMirror: string;
  defaultInferenceProvider: InferenceProviderType;
  evidencePreRollSec: number;
  evidencePostRollSec: number;
  localOnlyInvestigation: boolean;
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  severity: SeverityLevel;
  timestamp: string;
  read: boolean;
  route?: string;
}

