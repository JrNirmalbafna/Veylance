import time
from app.schemas.common import BoundingBoxSchema
from app.schemas.search import SearchRequest, SearchResponse, SearchResultItem

_DEMO_CATALOG: list[SearchResultItem] = [
    SearchResultItem(
        id="res-001",
        videoFilename="cam_server_corridor_20261210.mp4",
        cameraSource="CAM-04 · Server Room Corridor",
        recordedAt="2026-12-10 14:22:18",
        timestampSec=142,
        durationSec=600,
        clipDurationSec=28,
        eventCategory="intrusion",
        severity="critical",
        title="Unauthorized entry into Zone B (Server Rack Perimeter)",
        description=(
            "Person carrying a dark backpack crossed the server corridor boundary line "
            "without badge swipe and lingered near Rack 04."
        ),
        relevanceScore=0.96,
        visualConfidence=0.93,
        detectedObjects=["person", "backpack", "badge_lanyard"],
        audioLabels=["door_latch", "footsteps"],
        modalities=["visual", "audio"],
        highlightBox=BoundingBoxSchema(x=0.42, y=0.24, width=0.18, height=0.56),
    ),
    SearchResultItem(
        id="res-002",
        videoFilename="cam_north_entrance_20261210.mp4",
        cameraSource="CAM-01 · North Gate Entrance",
        recordedAt="2026-12-10 09:14:05",
        timestampSec=68,
        durationSec=420,
        clipDurationSec=24,
        eventCategory="object_detection",
        severity="low",
        title="Two visitors carrying backpacks entering North Lobby",
        description="Two individuals entered together; one carrying a navy backpack.",
        relevanceScore=0.92,
        visualConfidence=0.91,
        detectedObjects=["person", "backpack", "handbag"],
        audioLabels=["speech", "sliding_door"],
        transcriptSnippet='"Check in at the front desk before going up to floor three."',
        modalities=["visual", "transcript"],
        highlightBox=BoundingBoxSchema(x=0.28, y=0.26, width=0.22, height=0.54),
    ),
    SearchResultItem(
        id="res-003",
        videoFilename="cam_loading_bay_20261210.mp4",
        cameraSource="CAM-07 · East Loading Bay",
        recordedAt="2026-12-10 11:48:33",
        timestampSec=214,
        durationSec=540,
        clipDurationSec=31,
        eventCategory="vehicle_activity",
        severity="medium",
        title="Red delivery vehicle reversing near restricted bay apron",
        description="A red box van idled inside the yellow hatched safety zone for 11s.",
        relevanceScore=0.94,
        visualConfidence=0.94,
        audioConfidence=0.78,
        detectedObjects=["car", "truck", "person"],
        audioLabels=["vehicle_engine", "reverse_beeper"],
        modalities=["visual", "audio"],
        highlightBox=BoundingBoxSchema(x=0.18, y=0.34, width=0.44, height=0.38),
    ),
    SearchResultItem(
        id="res-004",
        videoFilename="cam_west_stairwell_20261210.mp4",
        cameraSource="CAM-03 · West Stairwell Landing",
        recordedAt="2026-12-10 16:05:49",
        timestampSec=94,
        durationSec=300,
        clipDurationSec=26,
        eventCategory="fall_detection",
        severity="critical",
        title="Person fall posture detected on lower stairwell landing",
        description=(
            "YOLO-Pose keypoint aspect ratio collapsed sharply on the bottom landing, "
            "temporally correlated with an impact thud and shouted exclamation."
        ),
        relevanceScore=0.97,
        visualConfidence=0.91,
        audioConfidence=0.88,
        detectedObjects=["person", "handbag"],
        audioLabels=["thud_impact", "shouting"],
        transcriptSnippet='"Watch out—are you okay? Stay still, I\'m calling security!"',
        modalities=["visual", "audio", "transcript"],
        highlightBox=BoundingBoxSchema(x=0.35, y=0.55, width=0.32, height=0.24),
    ),
]


class SearchService:
    """
    Multimodal Video RAG search service.
    Currently serves deterministic keyword/metadata retrieval over demonstration
    data while exposing a clean interface for OpenCLIP + Qdrant + Whisper + YAMNet.
    """

    def search(self, payload: SearchRequest) -> SearchResponse:
        start = time.perf_counter()
        tokens = [t.strip().lower() for t in payload.query.split() if len(t.strip()) > 1]

        matched: list[SearchResultItem] = []
        for item in _DEMO_CATALOG:
            if payload.tab == "visual" and "visual" not in item.modalities:
                continue
            if payload.tab == "audio" and "audio" not in item.modalities:
                continue
            if payload.tab == "transcripts" and not item.transcriptSnippet:
                continue
            if payload.tab == "events" and item.severity not in ("high", "critical"):
                continue

            if payload.filters.severity != "all" and item.severity != payload.filters.severity:
                continue
            if (
                payload.filters.category != "all"
                and item.eventCategory != payload.filters.category
            ):
                continue

            if not tokens:
                matched.append(item)
                continue

            blob = " ".join(
                [
                    item.title,
                    item.description,
                    item.cameraSource,
                    item.eventCategory,
                    " ".join(item.detectedObjects),
                    " ".join(item.audioLabels),
                    item.transcriptSnippet or "",
                ]
            ).lower()

            hits = sum(1 for t in tokens if t in blob)
            if hits > 0:
                score = round(min(0.99, 0.65 + (hits / max(len(tokens), 2)) * 0.32), 2)
                matched.append(item.model_copy(update={"relevanceScore": score}))

        matched.sort(key=lambda r: r.relevanceScore, reverse=True)
        elapsed_ms = max(1, int((time.perf_counter() - start) * 1000))

        return SearchResponse(
            query=payload.query,
            tab=payload.tab,
            results=matched,
            totalCount=len(matched),
            latencyMs=elapsed_ms,
            engineLabel="FastAPI Demonstration Retrieval Engine (Qdrant/OpenCLIP Ready)",
            isDemonstration=True,
        )


search_service = SearchService()

