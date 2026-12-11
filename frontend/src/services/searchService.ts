import { DEMO_VIDEO_SEARCH_DATASET } from "@/data/demoData";
import type {
  SearchFilters,
  SearchResponse,
  SearchTab,
  VideoSearchResult,
} from "@/types/veylance";

export interface VideoSearchProvider {
  readonly id: string;
  readonly label: string;
  readonly isDemonstration: boolean;
  search(
    query: string,
    tab: SearchTab,
    filters: SearchFilters
  ): Promise<SearchResponse>;
}

const SYNONYM_MAP: Record<string, string[]> = {
  person: ["people", "someone", "individual", "visitor", "subject", "man", "woman"],
  restricted: ["unauthorized", "zone", "perimeter", "server", "forbidden", "breach"],
  backpack: ["bag", "rucksack", "carrying", "pack"],
  vehicle: ["car", "truck", "van", "red", "delivery", "apron"],
  fall: ["fell", "falling", "collapse", "stairs", "stairwell", "prone"],
  impact: ["loud", "thud", "glass", "shatter", "crash", "bang"],
  shouting: ["shout", "yell", "scream", "warning", "voice", "spoken"],
  multiple: ["two", "group", "three", "together", "crowd", "congregating"],
};

function expandTokens(raw: string): string[] {
  const baseTokens = raw
    .toLowerCase()
    .replace(/[^\w\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !["find", "show", "me", "the", "a", "in", "every", "moment", "where", "for", "of", "near"].includes(t));

  const expanded = new Set<string>(baseTokens);
  for (const token of baseTokens) {
    for (const [key, list] of Object.entries(SYNONYM_MAP)) {
      if (key === token || list.includes(token)) {
        expanded.add(key);
        list.forEach((syn) => expanded.add(syn));
      }
    }
  }
  return Array.from(expanded);
}

function scoreResult(item: VideoSearchResult, query: string, tokens: string[]): number {
  if (!query.trim()) return item.relevanceScore;

  const haystack = [
    item.title,
    item.description,
    item.cameraSource,
    item.videoFilename,
    item.eventCategory,
    item.detectedObjects.join(" "),
    item.audioLabels.join(" "),
    item.transcriptSnippet || "",
    item.surroundingEvents.map((e) => e.label).join(" "),
  ]
    .join(" ")
    .toLowerCase();

  let hits = 0;
  for (const t of tokens) {
    if (haystack.includes(t)) hits += 1;
  }

  if (hits === 0) return 0;
  const ratio = Math.min(1, hits / Math.max(2, Math.min(tokens.length, 6)));
  return Number((0.62 + ratio * 0.36).toFixed(2));
}

function matchesTab(item: VideoSearchResult, tab: SearchTab): boolean {
  switch (tab) {
    case "visual":
      return item.modalities.includes("visual");
    case "audio":
      return item.modalities.includes("audio");
    case "transcripts":
      return Boolean(item.transcriptSnippet) || item.modalities.includes("transcript");
    case "events":
      return item.severity === "high" || item.severity === "critical" || item.eventCategory === "intrusion" || item.eventCategory === "fall_detection";
    case "all":
    default:
      return true;
  }
}

function matchesFilters(item: VideoSearchResult, filters: SearchFilters): boolean {
  if (filters.source !== "all" && !item.cameraSource.includes(filters.source)) {
    return false;
  }
  if (filters.category !== "all" && item.eventCategory !== filters.category) {
    return false;
  }
  if (
    filters.objectType !== "all" &&
    !item.detectedObjects.some((o) => o.toLowerCase().includes(filters.objectType.toLowerCase()))
  ) {
    return false;
  }
  if (filters.severity !== "all" && item.severity !== filters.severity) {
    return false;
  }
  if (filters.modality !== "all") {
    if (filters.modality === "multimodal" && item.modalities.length < 2) return false;
    if (filters.modality === "visual" && !item.modalities.includes("visual")) return false;
    if (filters.modality === "audio" && !item.modalities.includes("audio")) return false;
  }
  const topConf = Math.max(item.visualConfidence || 0, item.audioConfidence || 0);
  if (topConf < filters.minConfidence) return false;
  if (item.clipDurationSec > filters.maxDurationSec) return false;
  return true;
}

/**
 * Deterministic demonstration search provider operating over the local
 * demonstration dataset. Explicitly declares itself as a demo index so
 * users never mistake keyword/metadata ranking for a live Qdrant vector cluster.
 */
export class DemoVideoSearchProvider implements VideoSearchProvider {
  readonly id = "demo-deterministic";
  readonly label = "Demonstration Retrieval Engine (Deterministic Index)";
  readonly isDemonstration = true;

  async search(
    query: string,
    tab: SearchTab,
    filters: SearchFilters
  ): Promise<SearchResponse> {
    const start = performance.now();
    await new Promise((r) => setTimeout(r, 240));

    const tokens = expandTokens(query);

    const ranked = DEMO_VIDEO_SEARCH_DATASET.map((item) => ({
      item,
      score: scoreResult(item, query, tokens),
    }))
      .filter(({ item, score }) => score > 0 && matchesTab(item, tab) && matchesFilters(item, filters))
      .sort((a, b) => b.score - a.score)
      .map(({ item, score }) => ({
        ...item,
        relevanceScore: score,
      }));

    return {
      query,
      tab,
      results: ranked,
      totalCount: ranked.length,
      latencyMs: Math.max(12, Math.round(performance.now() - start)),
      engineLabel: this.label,
      isDemonstration: true,
    };
  }
}

/**
 * Future production provider interface targeting:
 * - FastAPI /api/v1/search/multimodal
 * - OpenCLIP ViT-B/32 frame embeddings in Qdrant
 * - YOLO object metadata filtering
 * - Whisper transcript full-text + semantic hybrid retrieval
 * - YAMNet audio-event label matching & cross-encoder reranking
 */
export class QdrantOpenCLIPSearchProvider implements VideoSearchProvider {
  readonly id = "qdrant-openclip";
  readonly label = "FastAPI + Qdrant + OpenCLIP + Whisper";
  readonly isDemonstration = false;
  private endpoint: string;

  constructor(endpoint = "http://localhost:8000/api/v1/search/multimodal") {
    this.endpoint = endpoint;
  }

  async search(
    query: string,
    tab: SearchTab,
    filters: SearchFilters
  ): Promise<SearchResponse> {
    const res = await fetch(this.endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query, tab, filters }),
    });
    if (!res.ok) {
      throw new Error(`Qdrant search service returned ${res.status}`);
    }
    return res.json();
  }
}

export const defaultSearchProvider: VideoSearchProvider = new DemoVideoSearchProvider();

