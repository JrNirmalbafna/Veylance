import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  AudioLines,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Film,
  History,
  LayoutDashboard,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { SurveillanceThumbnail } from "@/components/common/SurveillanceThumbnail";
import { useVeylance } from "@/context/VeylanceContext";
import { formatDuration } from "@/lib/utils";
import { defaultSearchProvider } from "@/services/searchService";
import type {
  SearchFilters,
  SearchResponse,
  SearchTab,
  VideoSearchResult,
} from "@/types/veylance";

const EXAMPLE_QUERIES: Array<{
  query: string;
  accent: "blue" | "red" | "yellow" | "green";
  tag: string;
}> = [
  {
    query: "Person entering restricted area",
    accent: "red",
    tag: "Intrusion",
  },
  {
    query: "Someone carrying a backpack",
    accent: "blue",
    tag: "Visual Object",
  },
  {
    query: "Vehicle appearing near the entrance",
    accent: "yellow",
    tag: "Vehicle",
  },
  {
    query: "Person falling near the stairs",
    accent: "red",
    tag: "Pose / Safety",
  },
  {
    query: "Loud impact followed by sudden movement",
    accent: "green",
    tag: "Audio-Visual",
  },
];

const SUGGESTION_LIST = [
  "Find every moment a person entered a restricted area",
  "Show me people carrying backpacks",
  "Find the red vehicle in the footage",
  "Show me instances where someone fell",
  "Find moments where multiple people entered together",
  "Search for shouting or impact sounds",
  "Find footage containing 'front desk' or 'override code'",
];

const DEFAULT_FILTERS: SearchFilters = {
  dateRange: "all",
  source: "all",
  category: "all",
  objectType: "all",
  minConfidence: 0,
  maxDurationSec: 600,
  severity: "all",
  modality: "all",
};

const TABS: Array<{ id: SearchTab; label: string; dotColor: string }> = [
  { id: "all", label: "All Results", dotColor: "#4285F4" },
  { id: "visual", label: "Visual Search", dotColor: "#34A853" },
  { id: "audio", label: "Audio Search", dotColor: "#FBBC05" },
  { id: "transcripts", label: "Speech & Transcripts", dotColor: "#4285F4" },
  { id: "events", label: "Detected Events", dotColor: "#EA4335" },
];

export function VideoSearchPage() {
  const { searchHistory, addSearchHistory, clearSearchHistory } = useVeylance();

  const [query, setQuery] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const [activeTab, setActiveTab] = useState<SearchTab>("all");
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_FILTERS);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);

  // Selected video preview modal
  const [selectedResult, setSelectedResult] = useState<VideoSearchResult | null>(null);
  const [previewMode, setPreviewMode] = useState<"match" | "surrounding">("match");
  const [previewTimeSec, setPreviewTimeSec] = useState(0);
  const [previewPlaying, setPreviewPlaying] = useState(false);

  const inputContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        document.activeElement?.tagName !== "INPUT" &&
        document.activeElement?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (
        inputContainerRef.current &&
        !inputContainerRef.current.contains(e.target as Node)
      ) {
        setSuggestionsOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  // Playback timer for preview modal
  useEffect(() => {
    if (!selectedResult || !previewPlaying) return;
    const id = window.setInterval(() => {
      setPreviewTimeSec((t) => {
        const end = selectedResult.timestampSec + 12;
        if (t >= end) {
          setPreviewPlaying(false);
          return t;
        }
        return Number((t + 0.5).toFixed(1));
      });
    }, 500);
    return () => window.clearInterval(id);
  }, [selectedResult, previewPlaying]);

  const executeSearch = async (
    nextQuery: string,
    nextTab: SearchTab = activeTab,
    nextFilters: SearchFilters = filters
  ) => {
    setSuggestionsOpen(false);
    setHasSearched(true);
    setLoading(true);
    if (nextQuery.trim()) {
      addSearchHistory(nextQuery.trim());
    }
    try {
      const res = await defaultSearchProvider.search(nextQuery, nextTab, nextFilters);
      setResponse(res);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void executeSearch(query, activeTab, filters);
  };

  const handleResetToHome = () => {
    setQuery("");
    setHasSearched(false);
    setResponse(null);
    setFilters(DEFAULT_FILTERS);
    setActiveTab("all");
  };

  const handleVoiceInput = () => {
    setVoiceNote(null);
    const w = window as Window & {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
      };
    };

    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      const fallback = "Show me people carrying backpacks";
      setQuery(fallback);
      setVoiceNote("Browser SpeechRecognition unavailable — inserted sample voice query.");
      void executeSearch(fallback, activeTab, filters);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = "en-US";
    rec.interimResults = false;
    setVoiceListening(true);
    rec.onresult = (event) => {
      const text = event.results[0]?.[0]?.transcript || "";
      if (text) {
        setQuery(text);
        void executeSearch(text, activeTab, filters);
      }
    };
    rec.onerror = () => {
      setVoiceListening(false);
      setVoiceNote("Microphone permission dismissed or unavailable.");
    };
    rec.onend = () => setVoiceListening(false);
    rec.start();
  };

  const openPreview = (item: VideoSearchResult, mode: "match" | "surrounding") => {
    setSelectedResult(item);
    setPreviewMode(mode);
    setPreviewTimeSec(
      mode === "surrounding" ? Math.max(0, item.timestampSec - 10) : item.timestampSec
    );
    setPreviewPlaying(false);
  };

  const filteredSuggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SUGGESTION_LIST.slice(0, 5);
    return SUGGESTION_LIST.filter((s) => s.toLowerCase().includes(q)).slice(0, 5);
  }, [query]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#202124]">
      {/* Minimal Light Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#FFFFFF]/90 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-4">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 hover:text-[#202124]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Command Center
            </Link>

            {hasSearched && (
              <button
                type="button"
                onClick={handleResetToHome}
                className="flex items-center gap-2 text-left"
              >
                <span className="text-sm font-bold tracking-wider text-[#202124]">
                  VEYLANCE
                </span>
                <span className="hidden items-center gap-1 sm:inline-flex">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#4285F4]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-[#EA4335]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-[#FBBC05]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-[#34A853]" />
                </span>
              </button>
            )}
          </div>

          <nav className="flex items-center gap-1 sm:gap-2 text-xs font-medium text-[#64748B]">
            <Link
              to="/"
              className="hidden rounded-md px-2.5 py-1.5 hover:bg-slate-100 hover:text-[#202124] md:inline-flex items-center gap-1.5"
            >
              <LayoutDashboard className="h-3.5 w-3.5" /> Overview
            </Link>
            <Link
              to="/live"
              className="rounded-md px-2.5 py-1.5 hover:bg-slate-100 hover:text-[#202124]"
            >
              Live
            </Link>
            <Link
              to="/lab"
              className="rounded-md px-2.5 py-1.5 hover:bg-slate-100 hover:text-[#202124]"
            >
              Lab
            </Link>
            <Link
              to="/incidents"
              className="rounded-md px-2.5 py-1.5 hover:bg-slate-100 hover:text-[#202124]"
            >
              Incidents
            </Link>
            <span className="hidden rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[10px] text-slate-600 sm:inline-block">
              Demo Index
            </span>
          </nav>
        </div>
      </header>

      {/* LANDING VIEW (Before first search) */}
      {!hasSearched ? (
        <main className="mx-auto flex max-w-3xl flex-col items-center px-4 pt-16 pb-20 sm:pt-24">
          {/* Veylance Identity */}
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white shadow-sm">
              <ShieldAlert className="h-5 w-5 text-[#4285F4]" />
            </div>
            <h1 className="text-3xl font-bold tracking-[0.18em] text-[#202124] sm:text-4xl">
              VEYLANCE
            </h1>
          </div>

          <p className="mt-2.5 text-sm font-medium text-[#64748B] sm:text-base">
            Search Beyond the Frame.
          </p>

          {/* Subtle 4-color modality indicator strip */}
          <div className="mt-4 flex items-center gap-3 text-[11px] font-medium text-[#64748B]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#4285F4]" /> Visual
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#EA4335]" /> Events
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#FBBC05]" /> Audio
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#34A853]" /> Transcripts
            </span>
          </div>

          {/* Central Search Input */}
          <div ref={inputContainerRef} className="relative mt-8 w-full">
            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2.5 shadow-[0_2px_12px_rgba(15,23,42,0.06)] transition-shadow focus-within:border-[#4285F4]/60 focus-within:shadow-[0_4px_20px_rgba(66,133,244,0.14)]"
            >
              <Search className="h-5 w-5 shrink-0 text-[#4285F4]" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onFocus={() => setSuggestionsOpen(true)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSuggestionsOpen(true);
                }}
                placeholder="Describe what you are looking for in your video footage..."
                className="min-w-0 w-full bg-transparent text-sm text-[#202124] placeholder:text-[#64748B] focus:outline-none sm:text-[15px]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <span className="h-5 w-px bg-slate-200" />
              <button
                type="button"
                onClick={handleVoiceInput}
                title="Voice query"
                className={`rounded-full p-1.5 transition-colors ${
                  voiceListening
                    ? "bg-[#EA4335]/10 text-[#EA4335]"
                    : "text-[#4285F4] hover:bg-slate-100"
                }`}
              >
                <Mic className="h-4 w-4" />
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#4285F4] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#3367D6]"
              >
                Search
              </button>
            </form>

            {/* Suggestions Dropdown */}
            {suggestionsOpen && (
              <div className="absolute left-0 right-0 top-full z-20 mt-2 overflow-hidden rounded-2xl border border-slate-200 bg-white py-2 shadow-lg">
                <div className="px-4 py-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Suggested Natural-Language Queries
                </div>
                {filteredSuggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => {
                      setQuery(s);
                      void executeSearch(s, activeTab, filters);
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2 text-left text-sm text-[#202124] hover:bg-slate-50"
                  >
                    <Search className="h-3.5 w-3.5 text-slate-400" />
                    <span>{s}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {voiceNote && (
            <p className="mt-2 text-xs text-[#64748B]">{voiceNote}</p>
          )}

          {/* Example Queries */}
          <div className="mt-8 w-full">
            <div className="mb-3 text-center text-xs font-medium text-[#64748B]">
              Try searching across demonstration surveillance footage:
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              {EXAMPLE_QUERIES.map((ex) => {
                const dotClass =
                  ex.accent === "blue"
                    ? "bg-[#4285F4]"
                    : ex.accent === "red"
                      ? "bg-[#EA4335]"
                      : ex.accent === "yellow"
                        ? "bg-[#FBBC05]"
                        : "bg-[#34A853]";
                return (
                  <button
                    key={ex.query}
                    type="button"
                    onClick={() => {
                      setQuery(ex.query);
                      void executeSearch(ex.query, "all", filters);
                    }}
                    className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-[#202124] shadow-sm transition-all hover:border-slate-300 hover:bg-slate-50"
                  >
                    <span className={`h-2 w-2 rounded-full ${dotClass}`} />
                    <span>{ex.query}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search History */}
          {searchHistory.length > 0 && (
            <div className="mt-8 w-full max-w-xl rounded-xl border border-slate-200/80 bg-white p-4">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B]">
                  <History className="h-3.5 w-3.5" /> Recent Searches
                </span>
                <button
                  type="button"
                  onClick={clearSearchHistory}
                  className="text-[11px] text-[#4285F4] hover:underline"
                >
                  Clear history
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {searchHistory.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => {
                      setQuery(item);
                      void executeSearch(item, activeTab, filters);
                    }}
                    className="rounded-md bg-slate-100 px-2.5 py-1 text-xs text-slate-700 hover:bg-slate-200"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Honest Architecture Notice */}
          <div className="mt-8 rounded-lg border border-slate-200 bg-white px-4 py-3 text-center text-xs text-[#64748B]">
            Running <strong className="text-[#202124]">Demonstration Retrieval Engine</strong> over indexed demo clips. Ready to swap to{" "}
            <span className="font-mono text-[11px] text-[#4285F4]">OpenCLIP + Qdrant + Whisper + YAMNet</span> via{" "}
            <span className="font-mono text-[11px]">VideoSearchProvider</span>.
          </div>
        </main>
      ) : (
        /* RESULTS VIEW */
        <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
          {/* Top Search Bar + Filter Toggle */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <form
              onSubmit={handleSubmit}
              className="flex flex-1 items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 shadow-sm focus-within:border-[#4285F4]"
            >
              <Search className="h-4 w-4 shrink-0 text-[#4285F4]" />
              <input
                ref={searchInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Describe what you are looking for in your video footage..."
                className="min-w-0 w-full bg-transparent text-sm text-[#202124] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    void executeSearch("", activeTab, filters);
                  }}
                  className="rounded-full p-1 text-slate-400 hover:bg-slate-100"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={handleVoiceInput}
                className="rounded-full p-1 text-[#4285F4] hover:bg-slate-100"
                title="Voice search"
              >
                <Mic className="h-4 w-4" />
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#4285F4] px-3.5 py-1 text-xs font-medium text-white hover:bg-[#3367D6]"
              >
                Search
              </button>
            </form>

            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              className={`inline-flex items-center justify-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition-colors ${
                filtersOpen
                  ? "border-[#4285F4] bg-[#4285F4]/10 text-[#4285F4]"
                  : "border-slate-200 bg-white text-[#202124] hover:bg-slate-50"
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filters
            </button>
          </div>

          {/* Search Category Tabs */}
          <div className="mt-4 flex items-center gap-1 overflow-x-auto border-b border-slate-200">
            {TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    void executeSearch(query, tab.id, filters);
                  }}
                  className={`relative flex shrink-0 items-center gap-2 px-3.5 py-2.5 text-xs font-medium transition-colors ${
                    active
                      ? "text-[#4285F4]"
                      : "text-[#64748B] hover:text-[#202124]"
                  }`}
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: tab.dotColor }}
                  />
                  {tab.label}
                  {active && (
                    <span className="absolute bottom-0 left-2 right-2 h-0.5 rounded-full bg-[#4285F4]" />
                  )}
                </button>
              );
            })}
          </div>

          {/* Advanced Filters Panel */}
          {filtersOpen && (
            <div className="mt-4 grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-4">
              <FilterSelect
                label="Date & Time"
                value={filters.dateRange}
                onChange={(val) => {
                  const next = { ...filters, dateRange: val as SearchFilters["dateRange"] };
                  setFilters(next);
                  void executeSearch(query, activeTab, next);
                }}
                options={[
                  { value: "all", label: "Any time" },
                  { value: "24h", label: "Past 24 hours" },
                  { value: "7d", label: "Past 7 days" },
                  { value: "30d", label: "Past 30 days" },
                ]}
              />
              <FilterSelect
                label="Video Source"
                value={filters.source}
                onChange={(val) => {
                  const next = { ...filters, source: val };
                  setFilters(next);
                  void executeSearch(query, activeTab, next);
                }}
                options={[
                  { value: "all", label: "All cameras" },
                  { value: "CAM-01", label: "CAM-01 · North Gate" },
                  { value: "CAM-02", label: "CAM-02 · Main Atrium" },
                  { value: "CAM-03", label: "CAM-03 · West Stairwell" },
                  { value: "CAM-04", label: "CAM-04 · Server Corridor" },
                  { value: "CAM-05", label: "CAM-05 · R&D Lab" },
                  { value: "CAM-07", label: "CAM-07 · Loading Bay" },
                ]}
              />
              <FilterSelect
                label="Event Category"
                value={filters.category}
                onChange={(val) => {
                  const next = { ...filters, category: val };
                  setFilters(next);
                  void executeSearch(query, activeTab, next);
                }}
                options={[
                  { value: "all", label: "All categories" },
                  { value: "intrusion", label: "Restricted Intrusion" },
                  { value: "fall_detection", label: "Fall Detection" },
                  { value: "object_detection", label: "Object Detection" },
                  { value: "vehicle_activity", label: "Vehicle Activity" },
                  { value: "audio_impact", label: "Audio Impact" },
                  { value: "loitering", label: "Loitering" },
                ]}
              />
              <FilterSelect
                label="Object Type"
                value={filters.objectType}
                onChange={(val) => {
                  const next = { ...filters, objectType: val };
                  setFilters(next);
                  void executeSearch(query, activeTab, next);
                }}
                options={[
                  { value: "all", label: "Any object" },
                  { value: "person", label: "Person" },
                  { value: "backpack", label: "Backpack" },
                  { value: "truck", label: "Vehicle / Truck" },
                  { value: "crate", label: "Crate / Box" },
                ]}
              />
              <FilterSelect
                label="Severity"
                value={filters.severity}
                onChange={(val) => {
                  const next = { ...filters, severity: val as SearchFilters["severity"] };
                  setFilters(next);
                  void executeSearch(query, activeTab, next);
                }}
                options={[
                  { value: "all", label: "Any severity" },
                  { value: "critical", label: "Critical" },
                  { value: "high", label: "High" },
                  { value: "medium", label: "Medium" },
                  { value: "low", label: "Low" },
                ]}
              />
              <FilterSelect
                label="Modality"
                value={filters.modality}
                onChange={(val) => {
                  const next = { ...filters, modality: val as SearchFilters["modality"] };
                  setFilters(next);
                  void executeSearch(query, activeTab, next);
                }}
                options={[
                  { value: "all", label: "Visual + Audio" },
                  { value: "visual", label: "Visual only" },
                  { value: "audio", label: "Audio only" },
                  { value: "multimodal", label: "Multimodal correlated" },
                ]}
              />
              <div>
                <label className="block text-[11px] font-medium text-[#64748B]">
                  Min Confidence: {Math.round(filters.minConfidence * 100)}%
                </label>
                <input
                  type="range"
                  min={0}
                  max={0.95}
                  step={0.05}
                  value={filters.minConfidence}
                  onChange={(e) => {
                    const next = { ...filters, minConfidence: Number(e.target.value) };
                    setFilters(next);
                    void executeSearch(query, activeTab, next);
                  }}
                  className="mt-2 w-full accent-[#4285F4]"
                />
              </div>
              <div className="flex items-end justify-between gap-2">
                <div className="flex-1">
                  <label className="block text-[11px] font-medium text-[#64748B]">
                    Max Clip: {filters.maxDurationSec}s
                  </label>
                  <input
                    type="range"
                    min={15}
                    max={600}
                    step={5}
                    value={filters.maxDurationSec}
                    onChange={(e) => {
                      const next = { ...filters, maxDurationSec: Number(e.target.value) };
                      setFilters(next);
                      void executeSearch(query, activeTab, next);
                    }}
                    className="mt-2 w-full accent-[#4285F4]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFilters(DEFAULT_FILTERS);
                    void executeSearch(query, activeTab, DEFAULT_FILTERS);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3 w-3" /> Reset
                </button>
              </div>
            </div>
          )}

          {/* Result Count & Engine Meta */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
            <div>
              {loading ? (
                <span>Searching multimodal index...</span>
              ) : response ? (
                <span>
                  About <strong className="text-[#202124]">{response.totalCount}</strong>{" "}
                  matching {response.totalCount === 1 ? "moment" : "moments"} (
                  {response.latencyMs} ms)
                </span>
              ) : null}
            </div>
            {response && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] text-slate-600">
                <Sparkles className="h-3 w-3 text-[#4285F4]" />
                {response.engineLabel}
              </span>
            )}
          </div>

          {/* Results Body */}
          <div className="mt-4 space-y-3">
            {loading ? (
              Array.from({ length: 3 }).map((_, i) => (
                <div
                  key={i}
                  className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white p-4"
                />
              ))
            ) : !response || response.results.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
                <Search className="mx-auto h-8 w-8 text-slate-300" />
                <h3 className="mt-3 text-sm font-semibold text-[#202124]">
                  No matching video moments found
                </h3>
                <p className="mt-1 text-xs text-[#64748B]">
                  Try broadening your natural-language query or resetting the active filters and modality tab.
                </p>
                <div className="mt-4 flex justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setFilters(DEFAULT_FILTERS);
                      setActiveTab("all");
                      void executeSearch("", "all", DEFAULT_FILTERS);
                    }}
                    className="rounded-full border border-slate-200 px-4 py-1.5 text-xs font-medium text-[#202124] hover:bg-slate-50"
                  >
                    Show All Demo Clips
                  </button>
                </div>
              </div>
            ) : (
              response.results.map((item) => (
                <article
                  key={item.id}
                  className="group flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 transition-shadow hover:shadow-md sm:flex-row"
                >
                  {/* Thumbnail */}
                  <button
                    type="button"
                    onClick={() => openPreview(item, "match")}
                    className="relative w-full shrink-0 overflow-hidden rounded-lg sm:w-64"
                  >
                    <SurveillanceThumbnail
                      seed={item.thumbnailSeed}
                      cameraSource={item.cameraSource}
                      timestampSec={item.timestampSec}
                      lightTheme
                      className="aspect-video w-full"
                    />
                  </button>

                  {/* Result Metadata & Details */}
                  <div className="flex min-w-0 flex-1 flex-col justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#64748B]">
                          <span className="font-mono font-medium text-[#202124]">
                            {item.videoFilename}
                          </span>
                          <span>·</span>
                          <span>{item.cameraSource}</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 font-mono text-[#4285F4]">
                            <Clock className="h-3 w-3" />
                            {formatDuration(item.timestampSec)}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-700">
                            Relevance {(item.relevanceScore * 100).toFixed(0)}%
                          </span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium capitalize ${
                              item.severity === "critical"
                                ? "bg-[#EA4335]/10 text-[#EA4335]"
                                : item.severity === "high"
                                  ? "bg-[#FBBC05]/15 text-amber-700"
                                  : "bg-[#34A853]/10 text-[#34A853]"
                            }`}
                          >
                            {item.eventCategory.replace("_", " ")}
                          </span>
                        </div>
                      </div>

                      <h3
                        onClick={() => openPreview(item, "match")}
                        className="mt-1.5 cursor-pointer text-base font-semibold text-[#202124] transition-colors hover:text-[#4285F4]"
                      >
                        {item.title}
                      </h3>

                      <p className="mt-1 text-xs leading-relaxed text-[#475569]">
                        {item.description}
                      </p>

                      {item.transcriptSnippet && (
                        <div className="mt-2 flex items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
                          <FileText className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#4285F4]" />
                          <span className="italic">{item.transcriptSnippet}</span>
                        </div>
                      )}
                    </div>

                    {/* Chips & Actions */}
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.detectedObjects.map((obj, idx) => (
                          <span
                            key={`${obj}-${idx}`}
                            className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-medium text-[#4285F4]"
                          >
                            <Eye className="h-2.5 w-2.5" /> {obj}
                          </span>
                        ))}
                        {item.audioLabels.map((lbl) => (
                          <span
                            key={lbl}
                            className="inline-flex items-center gap-1 rounded bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-medium text-amber-700"
                          >
                            <Volume2 className="h-2.5 w-2.5" /> {lbl}
                          </span>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openPreview(item, "surrounding")}
                          className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          View surrounding footage
                        </button>
                        <button
                          type="button"
                          onClick={() => openPreview(item, "match")}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#4285F4] px-3 py-1 text-xs font-medium text-white hover:bg-[#3367D6]"
                        >
                          <Play className="h-3 w-3" /> Open video
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              ))
            )}
          </div>
        </main>
      )}

      {/* Video Event Preview Modal */}
      {selectedResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm">
          <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <div className="flex items-center gap-2 text-xs text-[#64748B]">
                  <Film className="h-3.5 w-3.5 text-[#4285F4]" />
                  <span className="font-mono">{selectedResult.videoFilename}</span>
                  <span>·</span>
                  <span>{selectedResult.cameraSource}</span>
                </div>
                <h3 className="mt-0.5 text-sm font-semibold text-[#202124]">
                  {selectedResult.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedResult(null);
                  setPreviewPlaying(false);
                }}
                className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 overflow-y-auto p-5 lg:grid-cols-12">
              {/* Left: Interactive Demo Clip Viewport */}
              <div className="space-y-3 lg:col-span-7">
                <div className="relative overflow-hidden rounded-xl border border-slate-200 bg-[#0B1020]">
                  <SurveillanceThumbnail
                    seed={selectedResult.thumbnailSeed}
                    cameraSource={selectedResult.cameraSource}
                    timestampSec={previewTimeSec}
                    lightTheme
                    className="aspect-video w-full"
                  />
                  <div className="absolute left-3 bottom-3 rounded bg-black/75 px-2 py-1 font-mono text-[11px] text-white">
                    {previewMode === "surrounding"
                      ? "Surrounding Context (-10s to +10s)"
                      : "Matched Event Frame"}{" "}
                    · {formatDuration(previewTimeSec)}
                  </div>
                </div>

                {/* Scrubber */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setPreviewPlaying((p) => !p)}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-[#4285F4] text-white hover:bg-[#3367D6]"
                    >
                      {previewPlaying ? (
                        <Pause className="h-3.5 w-3.5" />
                      ) : (
                        <Play className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <input
                      type="range"
                      min={Math.max(0, selectedResult.timestampSec - 10)}
                      max={selectedResult.timestampSec + 10}
                      step={0.5}
                      value={previewTimeSec}
                      onChange={(e) => setPreviewTimeSec(Number(e.target.value))}
                      className="w-full accent-[#4285F4]"
                    />
                    <span className="font-mono text-xs text-slate-700">
                      {formatDuration(previewTimeSec)}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-[#64748B]">
                    <span>Pre-roll: {formatDuration(Math.max(0, selectedResult.timestampSec - 10))}</span>
                    <button
                      type="button"
                      onClick={() => setPreviewTimeSec(selectedResult.timestampSec)}
                      className="font-medium text-[#4285F4] hover:underline"
                    >
                      Jump to exact match ({formatDuration(selectedResult.timestampSec)})
                    </button>
                    <span>Post-roll: {formatDuration(selectedResult.timestampSec + 10)}</span>
                  </div>
                </div>
              </div>

              {/* Right: Context & Retrieval Metadata */}
              <div className="space-y-4 lg:col-span-5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="text-xs font-semibold text-[#202124]">
                    Surrounding Event Context
                  </div>
                  <div className="mt-2.5 space-y-2">
                    {selectedResult.surroundingEvents.map((ev, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() =>
                          setPreviewTimeSec(
                            Math.max(0, selectedResult.timestampSec + ev.offsetSec)
                          )
                        }
                        className="flex w-full items-start gap-2.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-left text-xs hover:border-[#4285F4]"
                      >
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                          {ev.offsetSec >= 0 ? `+${ev.offsetSec}s` : `${ev.offsetSec}s`}
                        </span>
                        <span className="flex-1 text-[#202124]">{ev.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Retrieval Metadata */}
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#202124]">
                      Multimodal Retrieval Metadata
                    </span>
                    <span className="inline-flex items-center gap-1 text-[10px] text-[#34A853]">
                      <CheckCircle2 className="h-3 w-3" /> Demo Index
                    </span>
                  </div>
                  <dl className="mt-2.5 space-y-1.5 text-[11px]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">Qdrant Point ID</dt>
                      <dd className="font-mono text-[#202124]">
                        {selectedResult.retrievalMetadata.qdrantPointId}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-[#64748B]">Visual Embedding</dt>
                      <dd className="font-mono text-[#4285F4]">
                        {selectedResult.retrievalMetadata.clipEmbeddingMatch}
                      </dd>
                    </div>
                    {selectedResult.visualConfidence !== undefined && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#64748B]">Visual Confidence</dt>
                        <dd className="font-mono text-[#202124]">
                          {(selectedResult.visualConfidence * 100).toFixed(0)}%
                        </dd>
                      </div>
                    )}
                    {selectedResult.audioConfidence !== undefined && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-[#64748B]">Audio Confidence</dt>
                        <dd className="font-mono text-[#202124]">
                          {(selectedResult.audioConfidence * 100).toFixed(0)}%
                        </dd>
                      </div>
                    )}
                    <div className="pt-1">
                      <dt className="text-[#64748B]">YOLO Metadata Tags</dt>
                      <dd className="mt-1 flex flex-wrap gap-1">
                        {selectedResult.retrievalMetadata.yoloTags.map((t) => (
                          <span
                            key={t}
                            className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px]"
                          >
                            {t}
                          </span>
                        ))}
                      </dd>
                    </div>
                    <div className="pt-1">
                      <dt className="text-[#64748B]">YAMNet Audio Labels</dt>
                      <dd className="mt-1 flex flex-wrap gap-1">
                        {selectedResult.retrievalMetadata.yamnetTags.map((t) => (
                          <span
                            key={t}
                            className="rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] text-amber-800"
                          >
                            <AudioLines className="mr-1 inline h-2.5 w-2.5" />
                            {t}
                          </span>
                        ))}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="flex items-center justify-between text-[11px] text-[#64748B]">
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3 w-3" /> {selectedResult.recordedAt}
                  </span>
                  <Link
                    to="/incidents"
                    className="font-medium text-[#4285F4] hover:underline"
                  >
                    Open in Incident Center →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <div>
      <label className="block text-[11px] font-medium text-[#64748B]">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 h-8 w-full rounded-md border border-slate-200 bg-slate-50 px-2 text-xs text-[#202124] focus:border-[#4285F4] focus:outline-none"
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

