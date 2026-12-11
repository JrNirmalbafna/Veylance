# Veylance Vision v0.1 — Track B: MEVA Activity-Centric Intelligence Strategy

## 1. Scope Separation & Official MEVA Annotation Schema
Track B isolates **spatiotemporal event detection & tracking** on MEVA (`CC BY 4.0`) from Track A general object detection.

Inspected directly in Kitware `meva/meva-data-repo` (`annotation/DIVA-phase-2/MEVA/`):
- **Training tier (`kitware-meva-training/`)**: `1,443` EO clips, `35,174` non-empty ActEV activity instances across all `37` activities (generated with Kitware's reduced-audit training pipeline).
- **Evaluation tier (`kitware/`)**: `769` clips (`760` EO, `9` IR), `31,002` non-empty ActEV activity instances across all `37` activities (`45` clips marked `empty_37`).
- **Official `.activities.yml` KPF Packet Format**:
  - `- { meta: ... }` (clip summary & `empty_37` marker)
  - `- { act: { act2: {<activity_name>: <conf>}, id2: <activity_id>, timespan: [{tsr0: [start_frame, end_frame]}], src_status: <str>, actors: [{id1: <track_id>, timespan: [{tsr0: [start_frame, end_frame]}]}] } }`

Implementation modules (reusing `meva_parser.py` YAML loading and geometry parsing with zero duplication):
- Parser, actor-track linker, kinematic extractor & rule baseline: [meva_activity_parser.py](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/data/ingestion/meva_activity_parser.py)
- Temporal evaluation metrics & untrained BiGRU architecture: [activity_metrics.py](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/evaluation/activity_metrics.py)
- Track B config: [meva_activity.yaml](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/configs/meva_activity.yaml)

---

## 2. Official Activity Class Selection (`kitware-meva-training` vs `kitware`)
Classes with high representation in BOTH official tiers and strong kinematic/trajectory observability were selected; extreme long-tail classes (`person_abandons_package`: `1` train / `0` eval, `person_steals_object`: `3` train / `2` eval) were excluded:

| Selected MEVA Activity (`act2` exact name) | `kitware-meva-training` (1,443 clips) | `kitware` Evaluation (769 clips) | Kinematic Signal |
|---|---|---|---|
| `person_enters_scene_through_structure` | `3,111` | `2,993` | Person track birth + inward displacement |
| `person_exits_scene_through_structure` | `3,236` | `2,912` | Outward displacement + track termination |
| `vehicle_starts` | `1,183` | `904` | Stationary -> moving speed transition |
| `vehicle_stops` | `1,246` | `905` | Moving -> stationary dwell transition |
| `vehicle_turns_left` | `1,236` | `885` | Negative signed heading rotation |
| `vehicle_turns_right` | `1,213` | `817` | Positive signed heading rotation |

---

## 3. Pilot Verification & Rule-Based Temporal Baseline Results
Evaluated across the 4 downloaded real MEVA pilot clips (`G331`, `G328`, `G420`, `G424`; `1,200.34 s` / `0.3334` hours):
- **Track linking**: **`162 / 162` (`100%`)** activities matched cleanly to `.geom.yml` + `.types.yml` track IDs (`0` unmatched actor refs).
- **Rule-based baseline (`IoU >= 0.2`, across 64 GT instances of the 6 target classes)**:
  - `micro_precision = 0.0444`, `micro_recall = 0.2188`, `micro_f1 = 0.0739`, `temporal_map = 0.0684`, `mean_temporal_iou = 0.6848`, `false_alarms_per_hour = 902.74`.
  - Per-class recall highlights both utility and clear failure modes of naive rules: `person_enters_scene_through_structure` achieves `1.00` recall (`5/5`, `mean IoU 0.573`) but `0.0617` precision (`227.94 FA/hr`) because every unmasked track birth fires without doorway scene context; `vehicle_turns_left`/`right` score `0` recall under global first-to-last vector delta when tracks include straight segments before turning.

---

## 4. Next-Stage Neural Sequence Candidate (`TemporalTrackGRU`)
- **Model**: Lightweight 2-layer bidirectional GRU (`hidden_dim=64`, `dropout=0.2`, `LayerNorm + Linear` per-frame temporal head) operating over sliding windows of normalized track kinematics (`norm_cx, norm_cy, norm_vx, norm_vy, speed_norm, heading_sin, heading_cos, box_width_norm, box_height_norm, is_stationary`).
- **Training Gate (`ready_to_train: false`)**: Strict **session-disjoint & tier-disjoint** splits across `kitware-meva-training` (train/val) vs `kitware` evaluation (held-out test) are enforced prior to launching temporal training.
- **MLflow Experiment**: `veylance-activity-intelligence-v0.1`.
