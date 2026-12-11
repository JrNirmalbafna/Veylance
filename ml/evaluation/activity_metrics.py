"""Temporal event evaluation metrics and lightweight PyTorch temporal architecture candidates."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from typing import Any, Iterable, Sequence

from ml.data.ingestion.meva_activity_parser import (
    MevaActivityRecord,
    PredictedActivityEvent,
)


def compute_temporal_iou(
    start_a: int, end_a: int, start_b: int, end_b: int
) -> float:
    """Computes 1D frame-interval Intersection over Union."""
    inter = max(0, min(end_a, end_b) - max(start_a, start_b) + 1)
    if inter == 0:
        return 0.0
    union = max(end_a, end_b) - min(start_a, start_b) + 1
    return inter / union if union > 0 else 0.0


def _compute_average_precision(tp_flags: list[int], total_gt: int) -> float:
    if total_gt <= 0:
        return 0.0
    cum_tp = 0
    cum_fp = 0
    precisions: list[float] = []
    recalls: list[float] = []
    for is_tp in tp_flags:
        if is_tp:
            cum_tp += 1
        else:
            cum_fp += 1
        precisions.append(cum_tp / max(1, cum_tp + cum_fp))
        recalls.append(cum_tp / total_gt)

    # 101-point or continuous step interpolation (COCO / ActEV style monotone envelope)
    ap = 0.0
    prev_r = 0.0
    for idx in range(len(recalls)):
        max_p = max(precisions[idx:])
        ap += (recalls[idx] - prev_r) * max_p
        prev_r = recalls[idx]
    return float(ap)


def evaluate_temporal_events(
    predictions: Sequence[PredictedActivityEvent],
    ground_truth: Sequence[MevaActivityRecord],
    target_classes: Iterable[str],
    total_video_duration_sec: float,
    iou_threshold: float = 0.2,
) -> dict[str, Any]:
    """Evaluates event-level precision, recall, F1, Temporal mAP, mean IoU, and False Alarms/hour."""
    classes = list(target_classes)
    per_class: dict[str, dict[str, Any]] = {}
    total_tp = 0
    total_fp = 0
    total_fn = 0
    matched_ious: list[float] = []
    aps: list[float] = []

    hours = max(1e-6, total_video_duration_sec / 3600.0)

    for cls_name in classes:
        cls_gts = [g for g in ground_truth if g.activity_name == cls_name]
        cls_preds = sorted(
            [p for p in predictions if p.activity_name == cls_name],
            key=lambda p: -p.score,
        )

        gt_by_video: dict[str, list[tuple[int, MevaActivityRecord]]] = defaultdict(list)
        for idx, g in enumerate(cls_gts):
            gt_by_video[g.video_id].append((idx, g))

        matched_gt_indices: set[int] = set()
        tp_flags: list[int] = []
        cls_ious: list[float] = []

        for pred in cls_preds:
            best_iou = 0.0
            best_gt_idx: int | None = None
            for gt_idx, gt in gt_by_video.get(pred.video_id, []):
                if gt_idx in matched_gt_indices:
                    continue
                tiou = compute_temporal_iou(
                    pred.start_frame, pred.end_frame, gt.start_frame, gt.end_frame
                )
                if tiou >= iou_threshold and tiou > best_iou:
                    best_iou = tiou
                    best_gt_idx = gt_idx
            if best_gt_idx is not None:
                matched_gt_indices.add(best_gt_idx)
                tp_flags.append(1)
                cls_ious.append(best_iou)
                matched_ious.append(best_iou)
            else:
                tp_flags.append(0)

        tp = sum(tp_flags)
        fp = len(tp_flags) - tp
        fn = len(cls_gts) - tp
        prec = tp / max(1, tp + fp) if (tp + fp) > 0 else 0.0
        rec = tp / max(1, tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
        ap = _compute_average_precision(tp_flags, len(cls_gts))
        fa_hr = fp / hours

        total_tp += tp
        total_fp += fp
        total_fn += fn
        if len(cls_gts) > 0:
            aps.append(ap)

        per_class[cls_name] = {
            "gt_count": len(cls_gts),
            "pred_count": len(cls_preds),
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1": round(f1, 4),
            "ap": round(ap, 4),
            "mean_temporal_iou": round(sum(cls_ious) / len(cls_ious), 4) if cls_ious else 0.0,
            "false_alarms_per_hour": round(fa_hr, 2),
        }

    overall_prec = total_tp / max(1, total_tp + total_fp) if (total_tp + total_fp) > 0 else 0.0
    overall_rec = total_tp / max(1, total_tp + total_fn) if (total_tp + total_fn) > 0 else 0.0
    overall_f1 = (
        2 * overall_prec * overall_rec / (overall_prec + overall_rec)
        if (overall_prec + overall_rec) > 0
        else 0.0
    )

    return {
        "iou_threshold": iou_threshold,
        "evaluated_hours": round(hours, 4),
        "total_gt": total_tp + total_fn,
        "total_preds": total_tp + total_fp,
        "tp": total_tp,
        "fp": total_fp,
        "fn": total_fn,
        "micro_precision": round(overall_prec, 4),
        "micro_recall": round(overall_rec, 4),
        "micro_f1": round(overall_f1, 4),
        "temporal_map": round(sum(aps) / len(aps), 4) if aps else 0.0,
        "mean_temporal_iou": round(sum(matched_ious) / len(matched_ious), 4) if matched_ious else 0.0,
        "false_alarms_per_hour": round(total_fp / hours, 2),
        "per_class": per_class,
    }


def build_temporal_gru_candidate(
    input_dim: int,
    num_classes: int,
    hidden_dim: int = 64,
    num_layers: int = 2,
    dropout: float = 0.2,
) -> Any:
    """Instantiates an untrained lightweight BiGRU sequence classifier over track kinematics.

    Note: Kept strictly untrained until session-disjoint MEVA class balance is verified.
    """
    import torch
    import torch.nn as nn

    class TemporalTrackGRU(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.encoder = nn.GRU(
                input_size=input_dim,
                hidden_size=hidden_dim,
                num_layers=num_layers,
                batch_first=True,
                bidirectional=True,
                dropout=dropout if num_layers > 1 else 0.0,
            )
            self.head = nn.Sequential(
                nn.LayerNorm(hidden_dim * 2),
                nn.Linear(hidden_dim * 2, num_classes),
            )

        def forward(self, x: torch.Tensor) -> torch.Tensor:
            seq_out, _ = self.encoder(x)
            return self.head(seq_out)

    return TemporalTrackGRU()
