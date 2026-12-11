# Veylance Vision v0.1 — Manual Annotation & CVAT Evaluation Strategy

## 1. Purpose
Because MEVA ActEV annotations box only activity-participating actors rather than every visible person or vehicle, **formal object-detection metrics (`mAP@50`, `mAP@50-95`, precision, recall) MUST NOT be computed against raw MEVA KPF annotations**. Instead, Veylance v0.1 uses **CVAT (Computer Vision Annotation Tool)** to produce a **400-frame exhaustively annotated CCTV evaluation benchmark** (`ml/configs/cvat_eval_manifest.yaml`).

---

## 2. Frame Selection Strategy (400-Frame Evaluation Pilot)
- **Source Diversity**: Sample **100 frames per camera** across the 4 verified MEVA cameras (`G331`, `G328`, `G420`, `G424`) = **400 frames total** (within the 300–500 target range).
- **Temporal Stride**: Uniformly stride across `[0 .. ~9000]` (`~90 frames` / `~3.0s` apart per sample) to avoid near-duplicate consecutive video frames.
- **Scene & Lighting Coverage**:
  - Indoor waiting area (`G331`, `1920×1080`, `day_overcast`)
  - Outdoor parking & sidewalk (`G328`, `1920×1072`, `day_bright`)
  - Indoor stairwell / glass exit doors (`G420`, `1920×1072`, `day_shadow`)
  - Dusk outdoor multi-vehicle roadway (`G424`, `1920×1080`, `dusk_low_angle`)

---

## 3. CVAT Task Setup & Annotation Guidelines

### Target Labels (v0.1 Exhaustive Eval)
1. **`Person`** — Every visible human (standing, walking, sitting, bending, partially visible through glass doors or vehicle windows).
2. **`Vehicle`** — Every visible motor vehicle (`car`, `SUV`, `van`, `truck`, `bus`, `motorcycle`), **including stationary parked vehicles** that MEVA ActEV leaves unlabeled.

*(Note: `Bag` is excluded from v0.1 detector training/evaluation due to extreme scarcity and deferred to v0.2.)*

### Bounding-Box Conventions
- **Shape**: Axis-aligned `Rectangle` only (never polygons/masks; `iscrowd = 0`).
- **Tight Fit**: Box edges should hug visible outer silhouette pixels without excessive padding.
- **Occlusion & Truncation**:
  - Label occluded objects if `>= 20%` of the body/vehicle is visible or clearly identifiable by an analyst.
  - Clamp boxes strictly to `[0, width] × [0, height]`.
- **Minimum Size**: Box identifiable distant pedestrians/vehicles down to `>= 10×10 px`; ignore unrecognizable `< 8 px` blur artifacts consistently.

---

## 4. Quality Checks & Reviewer Verification Workflow
1. **Stage 1 — Pre-Annotation / Labeling**: Annotators label all 400 frames in CVAT (`Project: Veylance-v0.1-Eval`, Jobs split by camera).
2. **Stage 2 — Independent Reviewer QA**: A second reviewer audits **100% of evaluation frames** in CVAT (`Review` mode), specifically checking for missed parked vehicles, missed background pedestrians, and loose bounding boxes. Corrections are applied in CVAT—never hand-edited in exported JSON.
3. **Stage 3 — COCO 1.0 Export & Automated Validation**:
   - Export from CVAT using **`COCO 1.0`** (`images/` + `annotations/instances_default.json`).
   - Run `ml/data/validation/validate.py:validate_coco_dataset(..., check_image_files=True)` to confirm zero missing images, zero out-of-frame boxes, `iscrowd == 0`, valid `Person`/`Vehicle` category IDs, and zero duplicate boxes.
   - Verify camera/session metadata alignment against `ml/configs/cvat_eval_manifest.yaml`.
