# Veylance Vision v0.1 — MEVA Annotation Completeness Audit

## 1. Purpose
This audit documents empirical findings from the 4-clip real MEVA smoke test (`G331`, `G328`, `G420`, `G424` — `69,719` parsed KPF packets across `23,415` annotated frames) and explains why MEVA Kitware ActEV annotations cannot be treated naively as an exhaustive object-detection ground truth.

---

## 2. Three Distinct Annotation Paradigms

| Paradigm | Semantics | Missing Box Meaning | Valid Uses |
|---|---|---|---|
| **1. Exhaustive Object Detection Annotations** | Every visible instance of target classes in a frame is boxed (e.g., COCO, Open Images dense subsets, CVAT-reviewed eval frames) | True background (negative sample) | Standard supervised detector training & formal `mAP` / `FP` evaluation |
| **2. Activity-Associated Actor Annotations** | **MEVA Kitware ActEV KPF**: Only people and vehicles participating in annotated activities are boxed | Ambiguous—may be an uninvolved visible person or parked vehicle | Actor-centric activity localization, pseudo-label / teacher-masked domain adaptation, qualitative visual checks |
| **3. Tracking Annotations** | Frame-by-frame trajectory linking via persistent `id1` track IDs across `ts0` frames; overlapping activity segments may emit duplicate boxes under different `id1`s | Track ended or outside activity window | Multi-object tracking (`ByteTrack`), velocity/loitering analysis, track-to-zone evaluation |

---

## 3. Empirical Findings on the Real MEVA Pilot

### A. Activity-Associated Semantics & Unannotated Visible Objects
Visual verification overlays (`ml/artifacts/meva_pilot/visual_checks/`) revealed clear unannotated visible objects in real MEVA frames:
- **`G328_frame_000764_overlay.png` (`1920×1072`)**: Active SUV (`Vehicle #529963...`) and walking actor (`Person #614567...`) are boxed accurately, while multiple stationary parked cars and two pedestrians on the grass/walkway have **no bounding boxes**.
- **`G424_frame_006876_overlay.png` (`1920×1080`)**: Active vehicles and distant actors are boxed, while a foreground person in red bending over a traffic cone and multiple parked foreground trucks/SUVs have **no bounding boxes**.

### B. Potential False-Negative Supervision Hazard
Standard object-detection losses (cross-entropy / focal classification + IoU regression) treat every unboxed region in a training image as background (`negative`). Training directly on MEVA ActEV frames without mitigation penalizes the model whenever it correctly detects an uninvolved pedestrian or parked car, degrading recall and destabilizing confidence calibration.

### C. Class Coverage & Severe Imbalance
Across the 4 real pilot clips (`69,719` parsed KPF packets):
- **Raw mapped detections (`69,588`)**: `Person: 58,503`, `Vehicle: 10,945`, `Bag: 140`, plus `other: 131` (unmapped).
- **Deduplicated detections (`66,059`)**: `Person: 55,967` (`84.72%`), `Vehicle: 9,952` (`15.07%`), `Bag: 140` (`0.21%`).
- **Imbalance**: `Person / Bag` ratio is **399.76×**, and under both Protocol A and Protocol B splits, `Bag` appears **only in `train` (`140` boxes)** and has **`0` instances in `val` and `test`**. Consequently, `Bag` is excluded from v0.1 detector training.

### D. Duplicate Bounding Boxes & Track-ID Preservation
Validation caught **3,529 exact duplicate `(frame_id, category_id, bbox)` boxes** across distinct `id1` track IDs (e.g., `G331` frame `142` where track `id1=34` and track `id1=3` share `[642.0, 409.0, 133.0, 295.0]`).
To prevent losing tracking identity while fixing detection duplicates, [kpf_to_coco.py](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/data/preprocessing/kpf_to_coco.py) maintains **separate non-destructive representations**:
1. **Original KPF sources** (`.geom.yml`, `.types.yml`) remain untouched.
2. **Raw tracking COCO JSON** (`deduplicate_boxes=False`) retains all `69,588` raw track-level boxes.
3. **Deduplicated detection COCO JSON** (`deduplicate_boxes=True`) collapses identical frame boxes while storing `merged_track_ids` and `merged_object_ids` in `annotation["attributes"]`.
