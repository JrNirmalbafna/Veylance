"""Modular parser for Kitware KPF (KWIVER Packet Format) annotations used in MEVA.

Supports:
- Paired MEVA files: `<clip>.geom.yml` + `<clip>.types.yml`
- Combined single-file KPF streams containing both `geom` and `types`/`type` packets
- Both space-delimited string (`"xmin ymin xmax ymax"`) and list (`[xmin, ymin, xmax, ymax]`) `g0` packets
- Safe handling of `meta` packets, missing object types, malformed packets, and unmapped labels
"""

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
import yaml


@dataclass(frozen=True)
class KpfBoundingBox:
    xmin: float
    ymin: float
    xmax: float
    ymax: float

    @property
    def width(self) -> float:
        return self.xmax - self.xmin

    @property
    def height(self) -> float:
        return self.ymax - self.ymin

    def is_valid_geometry(self) -> bool:
        return (
            self.xmin >= 0.0
            and self.ymin >= 0.0
            and self.xmax > self.xmin
            and self.ymax > self.ymin
        )


@dataclass(frozen=True)
class KpfTypeRecord:
    track_id: str
    label: str
    confidence: float
    source: str | None = None
    raw_cset: dict[str, float] = field(default_factory=dict)


@dataclass(frozen=True)
class KpfGeomRecord:
    object_id: str
    track_id: str
    frame_id: int
    bbox: KpfBoundingBox
    timestamp_sec: float | None = None
    source: str | None = None


@dataclass(frozen=True)
class MevaObjectDetection:
    object_id: str
    track_id: str
    frame_id: int
    label: str | None
    confidence: float | None
    bbox: KpfBoundingBox
    timestamp_sec: float | None = None
    source: str | None = None


@dataclass(frozen=True)
class MevaParseIssue:
    packet_index: int
    severity: str
    code: str
    message: str


@dataclass
class MevaParseResult:
    detections: list[MevaObjectDetection]
    issues: list[MevaParseIssue]
    meta_records: list[dict[str, Any]]
    total_geom_packets: int
    total_type_packets: int
    unmatched_track_ids: list[str]


def _extract_cset_label_and_score(
    packet: dict[str, Any]
) -> tuple[str | None, float, dict[str, float]]:
    """Extracts highest-confidence label from KPF `cset3` dict or `cset` list."""
    cset3 = packet.get("cset3")
    if isinstance(cset3, dict) and cset3:
        cleaned: dict[str, float] = {}
        for k, v in cset3.items():
            try:
                cleaned[str(k).strip().lower()] = float(v)
            except (TypeError, ValueError):
                continue
        if cleaned:
            best_label = max(cleaned, key=lambda lbl: cleaned[lbl])
            return best_label, cleaned[best_label], cleaned

    cset_list = packet.get("cset")
    if isinstance(cset_list, list) and cset_list:
        cleaned_list: dict[str, float] = {}
        for item in cset_list:
            if isinstance(item, (list, tuple)) and len(item) >= 2:
                try:
                    cleaned_list[str(item[0]).strip().lower()] = float(item[1])
                except (TypeError, ValueError):
                    continue
        if cleaned_list:
            best_label = max(cleaned_list, key=lambda lbl: cleaned_list[lbl])
            return best_label, cleaned_list[best_label], cleaned_list

    return None, 0.0, {}


def _parse_g0(raw_g0: Any) -> KpfBoundingBox | None:
    """Parses KPF `g0` coordinates from string `'x1 y1 x2 y2'` or 4-item list."""
    parts: list[Any]
    if isinstance(raw_g0, str):
        parts = raw_g0.strip().split()
    elif isinstance(raw_g0, (list, tuple)):
        parts = list(raw_g0)
    else:
        return None

    if len(parts) != 4:
        return None

    try:
        xmin, ymin, xmax, ymax = (float(p) for p in parts)
    except (TypeError, ValueError):
        return None

    return KpfBoundingBox(xmin=xmin, ymin=ymin, xmax=xmax, ymax=ymax)


def _load_yaml_packets(path: Path) -> list[Any]:
    loader = getattr(yaml, "CSafeLoader", yaml.SafeLoader)
    with path.open("r", encoding="utf-8") as handle:
        content = yaml.load(handle, Loader=loader)
    if content is None:
        return []
    if isinstance(content, list):
        return content
    raise ValueError(f"Expected YAML list of KPF packets in '{path}', got {type(content).__name__}.")


def parse_kpf_packets(
    geom_packets: list[Any],
    type_packets: list[Any] | None = None,
) -> MevaParseResult:
    """Parses raw KPF geometry and type packets into matched MEVA detections."""
    issues: list[MevaParseIssue] = []
    meta_records: list[dict[str, Any]] = []
    types_by_track: dict[str, KpfTypeRecord] = {}
    geom_records: list[KpfGeomRecord] = []

    type_packet_count = 0
    geom_packet_count = 0

    def _consume_type_dict(idx: int, body: dict[str, Any]) -> None:
        nonlocal type_packet_count
        type_packet_count += 1
        raw_id1 = body.get("id1")
        if raw_id1 is None:
            issues.append(
                MevaParseIssue(idx, "error", "missing_track_id", "Type packet missing 'id1'.")
            )
            return
        label, conf, raw_cset = _extract_cset_label_and_score(body)
        if label is None:
            issues.append(
                MevaParseIssue(
                    idx,
                    "warning",
                    "missing_object_label",
                    f"Type packet for track '{raw_id1}' has no valid cset3/cset label.",
                )
            )
            return
        types_by_track[str(raw_id1)] = KpfTypeRecord(
            track_id=str(raw_id1),
            label=label,
            confidence=conf,
            source=str(body["src"]) if body.get("src") is not None else None,
            raw_cset=raw_cset,
        )

    def _consume_geom_dict(idx: int, body: dict[str, Any]) -> None:
        nonlocal geom_packet_count
        geom_packet_count += 1
        raw_id1 = body.get("id1")
        raw_ts0 = body.get("ts0")
        if raw_id1 is None or raw_ts0 is None:
            issues.append(
                MevaParseIssue(
                    idx,
                    "error",
                    "missing_geom_keys",
                    "Geom packet missing required 'id1' or 'ts0'.",
                )
            )
            return
        try:
            frame_id = int(raw_ts0)
        except (TypeError, ValueError):
            issues.append(
                MevaParseIssue(
                    idx,
                    "error",
                    "invalid_frame_id",
                    f"Geom packet has non-integer ts0={raw_ts0!r}.",
                )
            )
            return

        bbox = _parse_g0(body.get("g0"))
        if bbox is None:
            issues.append(
                MevaParseIssue(
                    idx,
                    "error",
                    "malformed_bbox",
                    f"Geom packet for track '{raw_id1}' frame {frame_id} has malformed g0.",
                )
            )
            return

        raw_id0 = body.get("id0")
        object_id = str(raw_id0) if raw_id0 is not None else f"{raw_id1}@{frame_id}"

        ts1_val: float | None = None
        if body.get("ts1") is not None:
            try:
                ts1_val = float(body["ts1"])
            except (TypeError, ValueError):
                issues.append(
                    MevaParseIssue(
                        idx,
                        "warning",
                        "invalid_ts1",
                        f"Ignoring invalid ts1={body.get('ts1')!r}.",
                    )
                )

        geom_records.append(
            KpfGeomRecord(
                object_id=object_id,
                track_id=str(raw_id1),
                frame_id=frame_id,
                bbox=bbox,
                timestamp_sec=ts1_val,
                source=str(body["src"]) if body.get("src") is not None else None,
            )
        )

    # First pass over type_packets (if separate file provided)
    for idx, pkt in enumerate(type_packets or []):
        if not isinstance(pkt, dict):
            issues.append(
                MevaParseIssue(idx, "error", "malformed_packet", "Non-dict entry in types stream.")
            )
            continue
        if "meta" in pkt and isinstance(pkt["meta"], dict):
            meta_records.append(pkt["meta"])
            continue
        for key in ("types", "type"):
            if key in pkt and isinstance(pkt[key], dict):
                _consume_type_dict(idx, pkt[key])
                break

    # Second pass over geom_packets (may also include inline types/meta)
    for idx, pkt in enumerate(geom_packets):
        if not isinstance(pkt, dict):
            issues.append(
                MevaParseIssue(idx, "error", "malformed_packet", "Non-dict entry in geom stream.")
            )
            continue
        if "meta" in pkt and isinstance(pkt["meta"], dict):
            meta_records.append(pkt["meta"])
        for key in ("types", "type"):
            if key in pkt and isinstance(pkt[key], dict):
                _consume_type_dict(idx, pkt[key])
        if "geom" in pkt:
            if isinstance(pkt["geom"], dict):
                _consume_geom_dict(idx, pkt["geom"])
            else:
                issues.append(
                    MevaParseIssue(idx, "error", "malformed_geom", "'geom' value must be a mapping.")
                )
        elif "types" not in pkt and "type" not in pkt and "meta" not in pkt:
            issues.append(
                MevaParseIssue(
                    idx,
                    "warning",
                    "unknown_packet",
                    f"Unrecognized KPF packet keys: {sorted(pkt.keys())}",
                )
            )

    detections: list[MevaObjectDetection] = []
    unmatched_tracks: set[str] = set()

    for g_idx, g in enumerate(geom_records):
        type_rec = types_by_track.get(g.track_id)
        if type_rec is None:
            unmatched_tracks.add(g.track_id)
            issues.append(
                MevaParseIssue(
                    g_idx,
                    "warning",
                    "missing_type_for_track",
                    f"Track '{g.track_id}' at frame {g.frame_id} has no matching object type.",
                )
            )
        detections.append(
            MevaObjectDetection(
                object_id=g.object_id,
                track_id=g.track_id,
                frame_id=g.frame_id,
                label=type_rec.label if type_rec else None,
                confidence=type_rec.confidence if type_rec else None,
                bbox=g.bbox,
                timestamp_sec=g.timestamp_sec,
                source=g.source or (type_rec.source if type_rec else None),
            )
        )

    return MevaParseResult(
        detections=detections,
        issues=issues,
        meta_records=meta_records,
        total_geom_packets=geom_packet_count,
        total_type_packets=type_packet_count,
        unmatched_track_ids=sorted(unmatched_tracks),
    )


def parse_meva_annotations(
    geom_path: Path, types_path: Path | None = None
) -> MevaParseResult:
    """Loads MEVA `.geom.yml` (and optional `.types.yml`) files and returns parsed detections."""
    geom_packets = _load_yaml_packets(geom_path)
    type_packets = _load_yaml_packets(types_path) if types_path is not None else None
    return parse_kpf_packets(geom_packets=geom_packets, type_packets=type_packets)
