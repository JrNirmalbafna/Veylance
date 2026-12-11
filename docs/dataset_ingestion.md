# Veylance Vision v0.1 — MEVA Dataset Ingestion & Real-Data Smoke Test

## 1. Overview
This pipeline ingests Kitware **KPF (KWIVER Packet Format)** annotations from curated **MEVA (`CC BY 4.0`)** ground-camera clips, converts them into standard **COCO Object Detection JSON**, enforces **session-disjoint (Protocol A)** and **camera-held-out (Protocol B)** splits, and validates annotation & split integrity prior to training.

---

## 2. Module Responsibilities (Zero Duplication)

| Module | Responsibility |
|---|---|
| [ingest.py](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/data/ingestion/ingest.py) | Loads `dataset.yaml` & `pilot_manifest.yaml`, enforces license gates, filters corrupted/unannotated clips, and builds Protocol A & Protocol B splits |
| [meva_parser.py](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/data/ingestion/meva_parser.py) | Parses paired `.geom.yml` + `.types.yml` (via PyYAML `CSafeLoader` for multi-MB real streams), matches `id1` track IDs to `cset3` labels, preserves `id0`/`ts0`/`ts1`/`src`, and logs issues safely |
| [kpf_to_coco.py](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/data/preprocessing/kpf_to_coco.py) | Converts KPF `[xmin, ymin, xmax, ymax]` boxes to COCO `[x, y, width, height]`, maps verified MEVA classes (`Person`, `Vehicle`, `Bag`), optionally deduplicates split-track duplicate boxes (`deduplicate_boxes=True`), and preserves MEVA & camera/session metadata |
| [preprocess.py](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/data/preprocessing/preprocess.py) | Generates deterministic FFmpeg CLI arguments for frame and 16 kHz audio extraction |
| [validate.py](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/data/validation/validate.py) | Checks missing image files, invalid/out-of-frame boxes, missing labels, duplicate frames/annotations, empty frames, bbox dimensions, class imbalance, and cross-split leakage |

---

## 3. Verified MEVA Pilot Selection (`pilot_manifest.yaml`)
Selected 4 matched ground-camera clips across 4 distinct cameras (`G331`, `G328`, `G420`, `G424`) and 4 distinct dates/sessions from AWS Open Data (`mevadata-public-01`) and Kitware `meva-data-repo`:

| Clip ID | Camera | Session | Lighting | Resolution (`ffprobe`) | AVI Size | Parsed Detections |
|---|---|---|---|---|---|---|
| `pilot_g331_20180305` | `G331` | `2018-03-05_13-20` | `day_overcast` | `1920×1080` @ 30 fps | `64.1 MB` | 16,959 (`16,891 Person`, `43 Bag`, `25 other`) |
| `pilot_g328_20180311` | `G328` | `2018-03-11_11-15` | `day_bright` | `1920×1072` @ 30 fps | `99.4 MB` | 27,731 (`22,035 Person`, `5,599 Vehicle`, `97 Bag`) |
| `pilot_g420_20180315` | `G420` | `2018-03-15_14-50` | `day_shadow` | `1920×1072` @ 30 fps | `63.5 MB` | 956 (`956 Person`) |
| `pilot_g424_20180313` | `G424` | `2018-03-13_17-05` | `dusk_low_angle` | `1920×1080` @ 30 fps | `108.5 MB` | 24,073 (`18,621 Person`, `5,346 Vehicle`, `106 other`) |

---

## 4. Real-Data Smoke Test Findings
1. **PyYAML Performance (`CSafeLoader`)**: Pure-Python `yaml.safe_load` stalled (>60s) on multi-megabyte MEVA `.geom.yml` streams (~27k flow-mapping packets). Switching `_load_yaml_packets` to `yaml.CSafeLoader` (with `SafeLoader` fallback) parses 17k–27k packets in ~2s.
2. **Video Resolution Variance**: `ffprobe` and extracted frames confirmed `G328` and `G420` encode at **`1920×1072`**, whereas `G331` and `G424` encode at **`1920×1080`**.
3. **Duplicate Track-Segment Annotations**: Real Kitware MEVA KPF files contain `3,529` exact duplicate `(frame_id, class, bbox)` boxes across distinct `id1` track IDs (caught by `validate_coco_dataset`). Enabling `deduplicate_boxes=True` in `convert_clips_to_coco` cleanly resolves them.
4. **Activity-Centric Sparse Labeling**: Visual overlays (`G328`, `G424`) confirm that MEVA ActEV annotations box **only objects participating in annotated activities**—static parked cars and uninvolved pedestrians remain unlabeled. This means training directly on raw MEVA frames requires background-loss mitigation or curated dense slices so visible unannotated objects are not penalized as false positives.
5. **Severe Class Imbalance & Pilot Sufficiency**: Even across 4 clips (`23,415` annotated frames), `Bag` has only `140` boxes (`0.2%`) and appears only in `train` under Protocol A/B (`val`/`test` have `0` `Bag` instances). Therefore, this 4-clip pilot validates end-to-end ingestion, parsing, and splitting, **but is NOT yet sufficient for meaningful `Bag` evaluation or multi-camera training**—we should expand the pilot to 15–25 clips ensuring `Vehicle` and `Bag` representation across `train`, `val`, and `test` before Experiment B training.

---

## 5. Running Notebook 01 on Kaggle
1. Upload or clone `veylance` into `/kaggle/working/veylance` (or attach at `/kaggle/input/veylance-repo/veylance`).
2. Optionally attach a curated MEVA pilot dataset at `/kaggle/input/meva-pilot` (matching `ml/configs/pilot_manifest.yaml`) or set `VEYLANCE_MEVA_ROOT`.
3. Open [01_dataset_exploration.ipynb](file:///c:/Users/NIRMAL%20BAFNA/Veylance/notebooks/01_dataset_exploration.ipynb) and **Run All**. Without `/kaggle/input/meva-pilot`, it executes cleanly using `ml/tests/fixtures/`.
