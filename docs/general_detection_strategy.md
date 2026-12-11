# Veylance Vision v0.1 — Track A: General Object Detection Strategy (Open Images V7)

## 1. Track A Objective
Develop a reproducible, license-verified general object detection baseline using **Open Images V7** (`Person`, `Car`, `Bus`, `Motorcycle`, with `Backpack` and `Handbag` evaluated and tracked separately as `exploratory`), strictly separated from MEVA activity-centric modeling (Track B).

---

## 2. Official Boxable Taxonomy & Justified Hierarchy Mapping
Audited directly from Google Open Images `oidv7-class-descriptions-boxable.csv` (`601` boxable classes) and `bbox_labels_600_hierarchy.json` (`ml/configs/openimages_class_mapping.yaml`):

| Target Class | Role (v0.1) | Direct MID | Justified Child MIDs | Empirical Evidence (Val `41,620` imgs) |
|---|---|---|---|---|
| **Person** | `core` | `/m/01g317` | `Man` (`/m/04yx4`), `Woman` (`/m/03bt1vf`), `Boy` (`/m/01bl7v`), `Girl` (`/m/05r655`) | **`4,082`** val images carry child boxes (`Man`/`Woman`/`Boy`/`Girl`) **without** a duplicate `Person` box (`7,144` direct `Person` vs `11,226` combined); `2,074` overlapping parent+child boxes collapsed via `IoU >= 0.85` while retaining `merged_source_mids`. |
| **Car** | `core` | `/m/0k4j` | `Van` (`/m/0h2r6`), `Limousine` (`/m/01lcw4`) | **`139`** val images carry `Van`/`Limousine` boxes without `Car`. `Truck` (`/m/07r04`) and `Taxi` (`/m/0pg52`, sibling under `Land vehicle`) are NOT silently merged. |
| **Bus** | `core` | `/m/01bjv` | None (leaf) | `82` val bbox images (`103` boxes); `273` test bbox images (`386` boxes). |
| **Motorcycle** | `core` | `/m/04_sv` | None (leaf) | `151` val bbox images (`232` boxes); `442` test bbox images (`683` boxes). `Bicycle` (`/m/0199g`) excluded. |
| **Backpack** | `exploratory` (deferred) | `/m/01940j` | None | Only **`24`** val bbox images (`32` boxes) and **`74`** test bbox images (`94` boxes) — insufficient for stable v0.1 validation. |
| **Handbag** | `exploratory` (deferred) | `/m/080hkjn` | None | Only **`61`** val bbox images (`92` boxes) and **`198`** test bbox images (`217` boxes) — deferred to auxiliary/v0.2 expansion. |

---

## 3. Annotation Completeness & Negative Supervision Protocol
Open Images human image-level labels (`Confidence == 1.0` positive, `0.0` negative) are **sparse per image** rather than exhaustively checked across all `601` boxable classes:
- Across `15,571` eligible `validation` images containing at least one core target box:
  - Only **`3` images** have simultaneous human-verified status (`pos` or `neg`) for all 4 core classes, and **`0` images** across all 6 classes.
  - Unlabelled classes (`unknown_unlabelled`) **MUST NOT** be treated as background negatives.
- Therefore, [openimages.py](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/data/ingestion/openimages.py) attaches a per-image class verification vector (`verified_positive_boxed`, `verified_positive_unboxed`, `verified_negative`, `unknown_unlabelled`) so future supervised fine-tuning applies **class-aware loss masking** (backpropagating classification/negative losses only on verified classes per image).

---

## 4. Handling Open Images Box Metadata & Group-Of Regions
All five Open Images flags (`IsOccluded`, `IsTruncated`, `IsGroupOf`, `IsDepiction`, `IsInside`) are preserved verbatim inside COCO `attributes` (`iscrowd = 1` whenever `IsGroupOf = True`). During evaluation (`notebooks/02_general_detection_baseline.ipynb`), predictions falling inside an `IsGroupOf` box (`>= 50%` intersection-over-prediction-area for matching class) follow Open Images group-of protocol rather than penalizing multiple valid individual detections as false positives.

---

## 5. Pretrained Baseline & Experiment Tracking
- **Model**: COCO-pretrained **D-FINE-N** (`ustc-community/dfine-nano-coco`, `Apache-2.0`, `3.77M` params) executed zero-shot (no fine-tuning).
- **COCO -> Open Images Mapping**: `person -> Person`, `car -> Car`, `bus -> Bus`, `motorcycle -> Motorcycle`.
- **MLflow Experiment**: `veylance-general-detection-v0.1`, logging dataset manifest SHA-256, checkpoint ID, git commit SHA, latency, peak GPU memory, completeness-aware metrics, and prediction artifacts.
