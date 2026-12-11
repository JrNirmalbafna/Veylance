import type { VideoSearchResult } from "@/types/veylance";
import { formatDuration } from "@/lib/utils";

interface SurveillanceThumbnailProps {
  seed: VideoSearchResult["thumbnailSeed"];
  cameraSource: string;
  timestampSec: number;
  lightTheme?: boolean;
  className?: string;
}

const ACCENT_HEX: Record<VideoSearchResult["thumbnailSeed"]["accentColor"], string> = {
  blue: "#4285F4",
  red: "#EA4335",
  yellow: "#FBBC05",
  green: "#34A853",
};

/**
 * Generates an architectural vector surveillance frame thumbnail with
 * scene geometry, bounding box overlay, restricted zone polygon, and HUD telemetry.
 */
export function SurveillanceThumbnail({
  seed,
  cameraSource,
  timestampSec,
  lightTheme = false,
  className = "",
}: SurveillanceThumbnailProps) {
  const accent = ACCENT_HEX[seed.accentColor];
  const { highlightBox, zoneBox } = seed;

  return (
    <div
      className={`relative overflow-hidden rounded-md border ${
        lightTheme ? "border-slate-200 bg-[#0F172A]" : "border-[#293448] bg-[#0B1020]"
      } ${className}`}
    >
      <svg
        viewBox="0 0 320 180"
        className="block h-full w-full select-none"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <linearGradient id={`bg-${seed.sceneType}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#111827" />
            <stop offset="100%" stopColor="#090D16" />
          </linearGradient>
          <pattern id="cam-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path
              d="M 24 0 L 0 0 0 24"
              fill="none"
              stroke="#1E293B"
              strokeWidth="0.6"
              opacity="0.55"
            />
          </pattern>
        </defs>

        <rect width="320" height="180" fill={`url(#bg-${seed.sceneType})`} />
        <rect width="320" height="180" fill="url(#cam-grid)" />

        {/* Architectural perspective lines per sceneType */}
        {seed.sceneType === "server_room" && (
          <g stroke="#334155" strokeWidth="1" fill="#172033">
            <rect x="30" y="22" width="44" height="122" />
            <rect x="242" y="22" width="48" height="122" />
            <line x1="74" y1="144" x2="242" y2="144" stroke="#475569" />
            <circle cx="52" cy="48" r="2" fill="#36C995" />
            <circle cx="52" cy="60" r="2" fill="#6385FF" />
            <circle cx="266" cy="52" r="2" fill="#36C995" />
          </g>
        )}
        {seed.sceneType === "stairs" && (
          <g stroke="#475569" strokeWidth="1.2" fill="none">
            <path d="M 40 35 L 135 35 L 135 55 L 155 55 L 155 75 L 175 75 L 175 95 L 280 95" />
            <line x1="40" y1="138" x2="285" y2="138" />
            <line x1="40" y1="28" x2="175" y2="75" stroke="#64748B" />
          </g>
        )}
        {seed.sceneType === "loading_bay" && (
          <g stroke="#334155" strokeWidth="1" fill="none">
            <rect x="28" y="24" width="264" height="86" fill="#131C2E" />
            <line x1="28" y1="110" x2="10" y2="170" />
            <line x1="292" y1="110" x2="310" y2="170" />
            <rect x="58" y="62" width="136" height="66" rx="4" fill="#7F1D1D" stroke="#EF4444" strokeOpacity="0.6" />
          </g>
        )}
        {(seed.sceneType === "entrance" || seed.sceneType === "lobby" || seed.sceneType === "corridor") && (
          <g stroke="#334155" strokeWidth="1" fill="none">
            <polygon points="0,0 90,36 90,136 0,180" fill="#131C2E" />
            <polygon points="320,0 230,36 230,136 320,180" fill="#131C2E" />
            <rect x="90" y="36" width="140" height="100" fill="#0F172A" />
          </g>
        )}

        {/* Restricted zone overlay */}
        {zoneBox && (
          <g>
            <rect
              x={zoneBox.x * 320}
              y={zoneBox.y * 180}
              width={zoneBox.width * 320}
              height={zoneBox.height * 180}
              fill="#F06470"
              fillOpacity="0.12"
              stroke="#F06470"
              strokeWidth="1.2"
              strokeDasharray="4 3"
            />
            <text
              x={zoneBox.x * 320 + 4}
              y={zoneBox.y * 180 + 11}
              fill="#F06470"
              fontSize="7"
              fontFamily="JetBrains Mono, monospace"
            >
              RESTRICTED ZONE
            </text>
          </g>
        )}

        {/* Subject silhouette inside bounding box */}
        <ellipse
          cx={(highlightBox.x + highlightBox.width / 2) * 320}
          cy={(highlightBox.y + highlightBox.height * 0.25) * 180}
          rx={Math.max(8, highlightBox.width * 320 * 0.18)}
          ry={Math.max(8, highlightBox.width * 320 * 0.18)}
          fill="#64748B"
          opacity="0.42"
        />
        <rect
          x={(highlightBox.x + highlightBox.width * 0.22) * 320}
          y={(highlightBox.y + highlightBox.height * 0.36) * 180}
          width={highlightBox.width * 320 * 0.56}
          height={highlightBox.height * 180 * 0.58}
          rx="4"
          fill="#64748B"
          opacity="0.35"
        />

        {/* Detection Bounding Box */}
        <rect
          x={highlightBox.x * 320}
          y={highlightBox.y * 180}
          width={highlightBox.width * 320}
          height={highlightBox.height * 180}
          fill={accent}
          fillOpacity="0.08"
          stroke={accent}
          strokeWidth="1.6"
        />
        <rect
          x={highlightBox.x * 320}
          y={Math.max(2, highlightBox.y * 180 - 13)}
          width={Math.min(148, seed.highlightLabel.length * 5.2 + 10)}
          height="13"
          fill={accent}
          rx="1.5"
        />
        <text
          x={highlightBox.x * 320 + 4}
          y={Math.max(11, highlightBox.y * 180 - 4)}
          fill="#FFFFFF"
          fontSize="7.5"
          fontWeight="600"
          fontFamily="JetBrains Mono, monospace"
        >
          {seed.highlightLabel}
        </text>
      </svg>

      {/* Top HUD */}
      <div className="pointer-events-none absolute left-2 top-2 flex items-center gap-1.5 rounded bg-black/70 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
        <span className="max-w-[140px] truncate">{cameraSource.split("·")[0].trim()}</span>
      </div>

      {/* Timestamp pill */}
      <div className="pointer-events-none absolute bottom-2 right-2 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[10px] font-medium text-white">
        {formatDuration(timestampSec)}
      </div>
    </div>
  );
}

