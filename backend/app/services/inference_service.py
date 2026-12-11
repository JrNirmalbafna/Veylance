from app.core.config import get_settings
from app.schemas.common import BoundingBoxSchema
from app.schemas.inference import (
    DetectionItem,
    InferenceRequest,
    InferenceResponse,
    ZoneBreachItem,
)


def _boxes_intersect(a: BoundingBoxSchema, b: BoundingBoxSchema) -> bool:
    return (
        a.x < b.x + b.width
        and a.x + a.width > b.x
        and a.y < b.y + b.height
        and a.y + a.height > b.y
    )


class InferenceService:
    """Orchestrates live frame inference or explicit simulation fallback."""

    def analyze_frame(self, payload: InferenceRequest) -> InferenceResponse:
        settings = get_settings()

        if settings.ml_weights_loaded:
            # Integration point for Ultralytics YOLOv8 + ByteTrack + YOLO-Pose
            pass

        if not payload.simulate:
            return InferenceResponse(
                frame_id=payload.frame_id,
                latency_ms=0,
                provider="fastapi-disconnected",
                connected=False,
                is_simulated=False,
                message=(
                    "ML model weights are not loaded on the FastAPI server. "
                    "Pass simulate=true for synthetic demonstration detections."
                ),
                detections=[],
                zone_breaches=[],
            )

        # Explicit simulation mode
        step = (payload.frame_id % 20) * 0.015
        sim_box = BoundingBoxSchema(
            x=min(0.75, 0.18 + step),
            y=0.25,
            width=0.18,
            height=0.52,
        )

        breached_zone = next(
            (z for z in payload.zones if z.active and _boxes_intersect(sim_box, z.bbox)),
            None,
        )

        det = DetectionItem(
            id=f"sim-{payload.frame_id}-1",
            track_id="SIM-TRK-101",
            label="person",
            category="intrusion" if breached_zone else "object_detection",
            confidence=0.91,
            bbox=sim_box,
            in_restricted_zone=breached_zone.name if breached_zone else None,
            is_simulated=True,
        )

        breaches: list[ZoneBreachItem] = []
        if breached_zone:
            breaches.append(
                ZoneBreachItem(
                    zone_id=breached_zone.id,
                    zone_name=breached_zone.name,
                    track_id=det.track_id,
                    object_label=det.label,
                    confidence=det.confidence,
                    is_simulated=True,
                )
            )

        return InferenceResponse(
            frame_id=payload.frame_id,
            latency_ms=15,
            provider="fastapi-simulated",
            connected=True,
            is_simulated=True,
            message="Simulated detection mode active (synthetic bounding boxes).",
            detections=[det],
            zone_breaches=breaches,
        )


inference_service = InferenceService()

