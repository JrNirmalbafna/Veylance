"""Official Kitware MEVA KPF activity ingestion, actor-track linking, kinematics, and rule baseline.

Reuses `ml.data.ingestion.meva_parser` for YAML loading and geometry/type track parsing
so there is zero duplication of KPF stream parsing logic.
"""

from __future__ import annotations

from collections import Counter, defaultdict
import csv
from dataclasses import dataclass, field
import math
from pathlib import Path
from typing import Any, Iterable

from ml.data.ingestion.meva_parser import (
    KpfBoundingBox,
    MevaObjectDetection,
    MevaParseIssue,
    MevaParseResult,
    _load_yaml_packets,
    parse_meva_annotations,
)


@dataclass(frozen=True)
class MevaTimeSpan:
    start_frame: int
    end_frame: int
    start_sec: float | None = None
    end_sec: float | None = None

    @property
    def frame_duration(self) -> int:
        return max(0, self.end_frame - self.start_frame + 1)

    def duration_sec(self, fps: float = 30.0) -> float:
        if self.start_sec is not None and self.end_sec is not None:
            return max(0.0, self.end_sec - self.start_sec)
        return self.frame_duration / max(1e-6, fps)


@dataclass(frozen=True)
class MevaActivityActor:
    track_id: str
    timespans: tuple[MevaTimeSpan, ...]


@dataclass(frozen=True)
class MevaActivityRecord:
    activity_id: str
    activity_name: str
    confidence: float
    timespans: tuple[MevaTimeSpan, ...]
    actors: tuple[MevaActivityActor, ...]
    video_id: str
    camera_id: str
    session_id: str
    annotation_tier: str  # "training" (kitware-meva-training) or "evaluation" (kitware)
    src_status: str | None = None
    raw_packet: dict[str, Any] = field(default_factory=dict)

    @property
    def start_frame(self) -> int:
        return min(ts.start_frame for ts in self.timespans) if self.timespans else 0

    @property
    def end_frame(self) -> int:
        return max(ts.end_frame for ts in self.timespans) if self.timespans else 0


@dataclass(frozen=True)
class MevaActorTrackSlice:
    track_id: str
    object_label: str | None
    matched_detection_count: int
    frame_ids: tuple[int, ...]
    bboxes: tuple[KpfBoundingBox, ...]


@dataclass(frozen=True)
class MevaLinkedActivity:
    activity: MevaActivityRecord
    actor_tracks: tuple[MevaActorTrackSlice, ...]
    unmatched_actor_track_ids: tuple[str, ...]


@dataclass
class MevaActivityParseResult:
    activities: list[MevaActivityRecord]
    issues: list[MevaParseIssue]
    meta_records: list[Any]
    total_act_packets: int
    is_empty_37: bool = False


def _parse_timespan_list(raw_list: Any, fps: float = 30.0) -> list[MevaTimeSpan]:
    spans: list[MevaTimeSpan] = []
    if not isinstance(raw_list, list):
        return spans
    for item in raw_list:
        if not isinstance(item, dict):
            continue
        tsr0 = item.get("tsr0")
        tsr1 = item.get("tsr1")
        if isinstance(tsr0, (list, tuple)) and len(tsr0) == 2:
            try:
                sf = int(tsr0[0])
                ef = int(tsr0[1])
            except (TypeError, ValueError):
                continue
            ss: float | None = None
            es: float | None = None
            if isinstance(tsr1, (list, tuple)) and len(tsr1) == 2:
                try:
                    ss = float(tsr1[0])
                    es = float(tsr1[1])
                except (TypeError, ValueError):
                    ss, es = None, None
            else:
                ss = round(sf / fps, 4)
                es = round(ef / fps, 4)
            spans.append(MevaTimeSpan(start_frame=min(sf, ef), end_frame=max(sf, ef), start_sec=ss, end_sec=es))
    return spans


def _extract_activity_label(act_body: dict[str, Any]) -> tuple[str | None, float]:
    for key in ("act2", "act3"):
        raw = act_body.get(key)
        if isinstance(raw, dict) and raw:
            cleaned: dict[str, float] = {}
            for k, v in raw.items():
                try:
                    cleaned[str(k).strip()] = float(v)
                except (TypeError, ValueError):
                    continue
            if cleaned:
                best = max(cleaned, key=lambda lbl: cleaned[lbl])
                return best, cleaned[best]
    return None, 0.0


def parse_meva_activities(
    activities_path: Path,
    video_id: str,
    camera_id: str,
    session_id: str,
    annotation_tier: str = "evaluation",
    fps: float = 30.0,
) -> MevaActivityParseResult:
    """Parses a Kitware MEVA `.activities.yml` KPF file, preserving original packets."""
    packets = _load_yaml_packets(activities_path)
    activities: list[MevaActivityRecord] = []
    issues: list[MevaParseIssue] = []
    meta_records: list[Any] = []
    total_act = 0
    is_empty = False

    for idx, pkt in enumerate(packets):
        if not isinstance(pkt, dict):
            issues.append(MevaParseIssue(idx, "error", "malformed_packet", "Non-dict activity packet."))
            continue
        if "meta" in pkt:
            meta_records.append(pkt["meta"])
            if isinstance(pkt["meta"], str) and "empty_37" in pkt["meta"]:
                is_empty = True
            continue
        if "act" not in pkt or not isinstance(pkt["act"], dict):
            issues.append(MevaParseIssue(idx, "warning", "unknown_packet", f"Unexpected keys: {sorted(pkt.keys())}"))
            continue

        total_act += 1
        body = pkt["act"]
        raw_id2 = body.get("id2")
        if raw_id2 is None:
            issues.append(MevaParseIssue(idx, "error", "missing_activity_id", "Activity missing 'id2'."))
            continue

        act_name, conf = _extract_activity_label(body)
        if not act_name:
            issues.append(MevaParseIssue(idx, "error", "missing_activity_label", f"Activity id2={raw_id2} has no act2/act3 label."))
            continue

        act_spans = _parse_timespan_list(body.get("timespan"), fps=fps)
        if not act_spans:
            issues.append(MevaParseIssue(idx, "warning", "missing_timespan", f"Activity id2={raw_id2} missing timespan."))
            continue

        actor_objs: list[MevaActivityActor] = []
        raw_actors = body.get("actors") or []
        if isinstance(raw_actors, list):
            for actor_entry in raw_actors:
                if not isinstance(actor_entry, dict) or actor_entry.get("id1") is None:
                    continue
                a_spans = _parse_timespan_list(actor_entry.get("timespan"), fps=fps)
                actor_objs.append(
                    MevaActivityActor(
                        track_id=str(actor_entry["id1"]),
                        timespans=tuple(a_spans or act_spans),
                    )
                )

        activities.append(
            MevaActivityRecord(
                activity_id=str(raw_id2),
                activity_name=act_name,
                confidence=conf,
                timespans=tuple(act_spans),
                actors=tuple(actor_objs),
                video_id=video_id,
                camera_id=camera_id,
                session_id=session_id,
                annotation_tier=annotation_tier,
                src_status=str(body["src_status"]) if body.get("src_status") is not None else None,
                raw_packet=pkt,
            )
        )

    return MevaActivityParseResult(
        activities=activities,
        issues=issues,
        meta_records=meta_records,
        total_act_packets=total_act,
        is_empty_37=is_empty,
    )


def link_activities_to_tracks(
    activity_result: MevaActivityParseResult,
    detection_result: MevaParseResult,
) -> list[MevaLinkedActivity]:
    """Joins parsed MEVA activities with their actor object tracks from geom/types KPF."""
    by_track: dict[str, list[MevaObjectDetection]] = defaultdict(list)
    for det in detection_result.detections:
        by_track[det.track_id].append(det)
    for tid in by_track:
        by_track[tid].sort(key=lambda d: d.frame_id)

    linked: list[MevaLinkedActivity] = []
    for act in activity_result.activities:
        actor_slices: list[MevaActorTrackSlice] = []
        unmatched: list[str] = []

        for actor in act.actors:
            dets = by_track.get(actor.track_id)
            if not dets:
                unmatched.append(actor.track_id)
                continue

            # Filter detections falling within any actor timespan (or activity timespan fallback)
            spans = actor.timespans or act.timespans
            in_span = [
                d
                for d in dets
                if any(ts.start_frame <= d.frame_id <= ts.end_frame for ts in spans)
            ]
            # Preserve fallback to full track if boundary frames don't overlap identically
            chosen = in_span if in_span else dets
            obj_label = next((d.label for d in chosen if d.label is not None), None)
            actor_slices.append(
                MevaActorTrackSlice(
                    track_id=actor.track_id,
                    object_label=obj_label,
                    matched_detection_count=len(chosen),
                    frame_ids=tuple(d.frame_id for d in chosen),
                    bboxes=tuple(d.bbox for d in chosen),
                )
            )

        linked.append(
            MevaLinkedActivity(
                activity=act,
                actor_tracks=tuple(actor_slices),
                unmatched_actor_track_ids=tuple(unmatched),
            )
        )

    return linked


def load_kitware_status_csv(csv_path: Path) -> dict[str, dict[str, int]]:
    """Loads official Kitware `status.csv` activity counts (handles trailing summary rows safely)."""
    counts: dict[str, dict[str, int]] = {}
    with csv_path.open("r", encoding="utf-8") as handle:
        for line in handle:
            raw = line.strip()
            if not raw or raw.startswith("activity,"):
                continue
            parts = [p.strip() for p in raw.split(",")]
            if len(parts) != 4:
                continue
            name, total_s, eo_s, ir_s = parts
            if name in {"Total (non-empty)", "empty_37"}:
                continue
            try:
                counts[name] = {
                    "total": int(total_s),
                    "EO": int(eo_s),
                    "IR": int(ir_s),
                }
            except ValueError:
                continue
    return counts


@dataclass(frozen=True)
class TrackKinematics:
    track_id: str
    object_label: str | None
    video_id: str
    start_frame: int
    end_frame: int
    duration_sec: float
    frame_ids: tuple[int, ...]
    centroids: tuple[tuple[float, float], ...]
    speeds_px_per_sec: tuple[float, ...]
    total_displacement_px: float
    path_length_px: float
    mean_speed_px_per_sec: float
    max_speed_px_per_sec: float
    stationary_fraction: float
    stationary_segments: tuple[tuple[int, int], ...]
    heading_turn_deg: float
    starts_near_border: bool
    ends_near_border: bool


def extract_track_kinematics(
    detections: Iterable[MevaObjectDetection],
    video_id: str,
    width: int = 1920,
    height: int = 1080,
    fps: float = 30.0,
    stationary_speed_threshold_px_s: float = 12.0,
    min_stationary_frames: int = 15,
    border_margin_frac: float = 0.06,
) -> list[TrackKinematics]:
    """Computes per-track trajectory, velocity, stationary periods, heading turn, and entry/exit cues."""
    by_track: dict[str, list[MevaObjectDetection]] = defaultdict(list)
    for det in detections:
        by_track[det.track_id].append(det)

    results: list[TrackKinematics] = []
    for tid, track_dets in sorted(by_track.items()):
        # Deduplicate per frame in case overlapping annotations emitted duplicate boxes
        dedup_frame: dict[int, MevaObjectDetection] = {}
        for d in track_dets:
            if d.frame_id not in dedup_frame:
                dedup_frame[d.frame_id] = d
        ordered = [dedup_frame[f] for f in sorted(dedup_frame)]
        if not ordered:
            continue

        frame_ids = tuple(d.frame_id for d in ordered)
        centroids = tuple(
            ((d.bbox.xmin + d.bbox.xmax) * 0.5, (d.bbox.ymin + d.bbox.ymax) * 0.5)
            for d in ordered
        )
        speeds: list[float] = [0.0]
        path_len = 0.0
        for idx in range(1, len(ordered)):
            dx = centroids[idx][0] - centroids[idx - 1][0]
            dy = centroids[idx][1] - centroids[idx - 1][1]
            dist = math.hypot(dx, dy)
            path_len += dist
            dt_frames = max(1, frame_ids[idx] - frame_ids[idx - 1])
            speeds.append(dist / (dt_frames / fps))

        total_disp = math.hypot(
            centroids[-1][0] - centroids[0][0],
            centroids[-1][1] - centroids[0][1],
        )

        # Detect contiguous stationary spans
        stationary_flags = [s < stationary_speed_threshold_px_s for s in speeds]
        stat_segments: list[tuple[int, int]] = []
        run_start: int | None = None
        for idx, is_stat in enumerate(stationary_flags):
            if is_stat and run_start is None:
                run_start = idx
            elif not is_stat and run_start is not None:
                span_frames = frame_ids[idx - 1] - frame_ids[run_start] + 1
                if span_frames >= min_stationary_frames:
                    stat_segments.append((frame_ids[run_start], frame_ids[idx - 1]))
                run_start = None
        if run_start is not None:
            span_frames = frame_ids[-1] - frame_ids[run_start] + 1
            if span_frames >= min_stationary_frames:
                stat_segments.append((frame_ids[run_start], frame_ids[-1]))

        # Net signed heading turn (degrees, first vector vs last vector if moving)
        turn_deg = 0.0
        if len(centroids) >= 4:
            k = min(5, max(1, len(centroids) // 4))
            v1x, v1y = centroids[k][0] - centroids[0][0], centroids[k][1] - centroids[0][1]
            v2x, v2y = centroids[-1][0] - centroids[-1 - k][0], centroids[-1][1] - centroids[-1 - k][1]
            if math.hypot(v1x, v1y) > 5.0 and math.hypot(v2x, v2y) > 5.0:
                ang1 = math.atan2(v1y, v1x)
                ang2 = math.atan2(v2y, v2x)
                diff = math.degrees(ang2 - ang1)
                turn_deg = ((diff + 180.0) % 360.0) - 180.0

        def _near_border(cx: float, cy: float) -> bool:
            return (
                cx <= width * border_margin_frac
                or cx >= width * (1.0 - border_margin_frac)
                or cy <= height * border_margin_frac
                or cy >= height * (1.0 - border_margin_frac)
            )

        obj_label = next((d.label for d in ordered if d.label is not None), None)
        dur_sec = (frame_ids[-1] - frame_ids[0] + 1) / fps

        results.append(
            TrackKinematics(
                track_id=tid,
                object_label=obj_label,
                video_id=video_id,
                start_frame=frame_ids[0],
                end_frame=frame_ids[-1],
                duration_sec=round(dur_sec, 4),
                frame_ids=frame_ids,
                centroids=centroids,
                speeds_px_per_sec=tuple(round(s, 3) for s in speeds),
                total_displacement_px=round(total_disp, 3),
                path_length_px=round(path_len, 3),
                mean_speed_px_per_sec=round(sum(speeds) / max(1, len(speeds)), 3),
                max_speed_px_per_sec=round(max(speeds), 3),
                stationary_fraction=round(sum(1 for f in stationary_flags if f) / max(1, len(stationary_flags)), 4),
                stationary_segments=tuple(stat_segments),
                heading_turn_deg=round(turn_deg, 2),
                starts_near_border=_near_border(*centroids[0]),
                ends_near_border=_near_border(*centroids[-1]),
            )
        )
    return results


@dataclass(frozen=True)
class PredictedActivityEvent:
    video_id: str
    activity_name: str
    start_frame: int
    end_frame: int
    score: float
    track_id: str
    rationale: str


def predict_rule_based_activities(
    kinematics: Iterable[TrackKinematics],
    entry_window_frames: int = 75,
    moving_speed_px_s: float = 20.0,
    min_turn_deg: float = 35.0,
) -> list[PredictedActivityEvent]:
    """Kinematic rule-based baseline predictor for Track B before neural sequence modeling.

    Produces candidate temporal events solely from track kinematics:
    - `person_enters_scene_through_structure`: Person track starts mid-clip with displacement
    - `person_exits_scene_through_structure`: Person track terminates with displacement
    - `vehicle_stops`: Vehicle transitions from moving speed into a stationary segment
    - `vehicle_starts`: Vehicle transitions out of a stationary segment into motion
    - `vehicle_turns_left` / `vehicle_turns_right`: Significant signed heading change on moving Vehicle
    """
    preds: list[PredictedActivityEvent] = []
    for trk in kinematics:
        if len(trk.frame_ids) < 5:
            continue
        lbl = (trk.object_label or "").lower()
        if lbl == "person":
            if trk.mean_speed_px_per_sec >= 8.0 and trk.total_displacement_px >= 15.0:
                e_end = min(trk.end_frame, trk.start_frame + entry_window_frames)
                preds.append(
                    PredictedActivityEvent(
                        video_id=trk.video_id,
                        activity_name="person_enters_scene_through_structure",
                        start_frame=trk.start_frame,
                        end_frame=e_end,
                        score=0.55 if not trk.starts_near_border else 0.70,
                        track_id=trk.track_id,
                        rationale="track_birth_with_person_motion",
                    )
                )
                x_start = max(trk.start_frame, trk.end_frame - entry_window_frames)
                preds.append(
                    PredictedActivityEvent(
                        video_id=trk.video_id,
                        activity_name="person_exits_scene_through_structure",
                        start_frame=x_start,
                        end_frame=trk.end_frame,
                        score=0.55 if not trk.ends_near_border else 0.70,
                        track_id=trk.track_id,
                        rationale="track_termination_with_person_motion",
                    )
                )

        elif lbl == "vehicle":
            # Detect moving -> stationary -> moving transitions
            for seg_start, seg_end in trk.stationary_segments:
                # If stationary span starts strictly after track start with prior motion -> vehicle_stops
                if seg_start > trk.start_frame + 10 and trk.max_speed_px_per_sec >= moving_speed_px_s:
                    preds.append(
                        PredictedActivityEvent(
                            video_id=trk.video_id,
                            activity_name="vehicle_stops",
                            start_frame=max(trk.start_frame, seg_start - 45),
                            end_frame=min(trk.end_frame, seg_start + 15),
                            score=0.72,
                            track_id=trk.track_id,
                            rationale="moving_to_stationary_transition",
                        )
                    )
                # If stationary span ends before track end and motion resumes -> vehicle_starts
                if seg_end < trk.end_frame - 10 and trk.max_speed_px_per_sec >= moving_speed_px_s:
                    preds.append(
                        PredictedActivityEvent(
                            video_id=trk.video_id,
                            activity_name="vehicle_starts",
                            start_frame=max(trk.start_frame, seg_end - 10),
                            end_frame=min(trk.end_frame, seg_end + 50),
                            score=0.72,
                            track_id=trk.track_id,
                            rationale="stationary_to_moving_transition",
                        )
                    )

            if trk.total_displacement_px >= 60.0 and abs(trk.heading_turn_deg) >= min_turn_deg:
                turn_cls = "vehicle_turns_right" if trk.heading_turn_deg > 0 else "vehicle_turns_left"
                preds.append(
                    PredictedActivityEvent(
                        video_id=trk.video_id,
                        activity_name=turn_cls,
                        start_frame=trk.start_frame,
                        end_frame=trk.end_frame,
                        score=min(0.95, 0.5 + abs(trk.heading_turn_deg) / 180.0),
                        track_id=trk.track_id,
                        rationale=f"heading_delta_{trk.heading_turn_deg:.1f}_deg",
                    )
                )
    return preds
