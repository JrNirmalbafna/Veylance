# Veylance Vision v0.1 — Revised Experimental Training & Evaluation Strategy

> **Status**: Revised following [annotation_completeness_audit.md](annotation_completeness_audit.md). Training has NOT started and no metrics are pre-populated.

---

## 1. Critical Revisions from Real-Data Audit
1. **MEVA is NOT Exhaustively Annotated**: MEVA Kitware ActEV files annotate activity-participating actors only. Training naively with standard background negatives penalizes uninvolved visible pedestrians and parked cars.
2. **Exclude `Bag` in v0.1**: Pilot verification recorded only `140` `Bag` annotations (`0.21%`) confined exclusively to `train` (`0` in `val`/`test`). Initial v0.1 detector training targets **`Person`** (`1`) and **`Vehicle`** (`2`) only.
3. **Formal mAP Gate**: Object-detection `mAP@50` / `mAP@50-95` must **only** be reported against the **400-frame exhaustively annotated CVAT evaluation set** ([manual_annotation_strategy.md](manual_annotation_strategy.md)), never against incomplete MEVA ActEV labels.

---

## 2. Actor-Centric Training vs. General-Purpose Object Detection
- **Actor-Centric Training (MEVA ActEV Raw)**: Trains/evaluates recall specifically on actors/vehicles involved in foreground activities, or serves as weak/sparse domain telemetry when paired with teacher pseudo-labels / background-ignore masks.
- **General-Purpose Exhaustive Object Detection (Veylance Goal)**: Requires every visible `Person` and `Vehicle` to be detected regardless of activity status. Achieved by:
  1. Establishing a **zero-shot COCO-pretrained `D-FINE-N` baseline** (`notebooks/02_pretrained_baseline.ipynb`).
  2. Evaluating formal `mAP` on the **400-frame CVAT-exhaustively-annotated evaluation set**.
  3. Combining dense/teacher-verified labels or curated dense subsets before running Experiment B fine-tuning.

---

## 3. Revised Experimental Plan

### Experiment A — Pretrained Baseline (`notebooks/02_pretrained_baseline.ipynb`)
- **Checkpoint**: `ustc-community/dfine-nano-coco` (`D-FINE-N`, `Apache-2.0`, COCO 80 classes).
- **Execution**: Run inference on real MEVA pilot frames without fine-tuning; map COCO `person` -> `Person` and `{car, bus, motorcycle, truck}` -> `Vehicle`; record latency (ms/frame), save visual prediction overlays, log config to MLflow.
- **Reporting Rule**: Qualitative visual inspection + latency only on un-audited MEVA frames; formal `mAP` deferred until CVAT 400-frame exhaustive ground truth is completed.

### Experiment B — Domain Fine-Tuning (`Person` & `Vehicle` Only)
- **Prerequisites**:
  - Complete the 400-frame CVAT exhaustive evaluation set (`ml/configs/cvat_eval_manifest.yaml`).
  - Address MEVA unannotated background actors (via dense pseudo-label / teacher filtering or curated dense frames) and use deduplicated COCO JSON (`deduplicate_boxes=True`, `allowed_category_ids={1, 2}`).
- **4 GB VRAM Budget**: `640×640` letterbox, `FP16 AMP`, `micro_batch_size=4`, `gradient_accumulation_steps=4` (`effective_batch=16`).

### Experiment C — Unseen-Camera & Unseen-Session Generalization
- Evaluate Experiment B checkpoints on held-out CVAT-audited frames from unseen cameras (`Protocol B`) and unseen sessions (`Protocol A`).

---

## 4. Data Splitting & Preprocessing Rules
- Partition strictly by `session_id` / `video_id` (Protocol A) and `camera_id` (Protocol B) via `ml/data/ingestion/ingest.py:partition_pilot_clips` (`check_session_leakage` enforced).
- Preserve original KPF files, raw tracking COCO JSON (`raw_tracking_coco.json`), and deduplicated detection COCO JSON (`detection_dedup_coco.json` with `merged_track_ids`).

## 5. Running the D-FINE-N Fine-Tuning Setup

The runnable trainer consumes exhaustive COCO-format annotations. Use Sama-COCO for model fine-tuning; do not use sparse MEVA ActEV labels as ordinary detector negatives. The runner also excludes images containing target-class crowd boxes until crowd-region loss masking is implemented.

1. Install the ML dependencies. For GPU training, first install the PyTorch build matching the machine's CUDA driver from the official PyTorch selector, then install the remaining requirements. The current checked environment reports CPU-only PyTorch, so training here will be slow:

  ```powershell
  python -m pip install -r ml/requirements.txt
  ```

2. Obtain complete official Sama-COCO train and validation annotation archives. The workspace's current train archive is incomplete; the archive files in `ml/artifacts/sama_coco_meta/` are not usable as a complete training set until their official SHA-256 checks match `ml/configs/sama_coco.yaml`.

3. Generate a licensed deterministic subset and download only the selected source images:

  ```powershell
  python -m ml.data.ingestion.prepare_sama_coco `
    --train-archives PATH_TO_TRAIN_ZIP `
    --val-archives PATH_TO_VAL_ZIP `
    --output-dir ml/data/processed/sama_coco `
    --download-images
  ```

  The default image-license pool is `[4, 5, 7, 8]`. It includes ShareAlike data; do not redistribute source images or resulting weights without completing the applicable licensing review. Use `--allowed-license-ids 4 7 8` when ShareAlike is not acceptable, noting that fewer images may be selected.

4. Finish the 400-frame CVAT exhaustive annotation and independent review described above. Export COCO annotations and images, then set `evaluation.exhaustive_eval_annotations` and `evaluation.exhaustive_eval_images` in `ml/configs/training.yaml`. Inspect `ml/data/processed/sama_coco/dataset_manifest.json`, then run readiness validation:

  ```powershell
  python -m ml.training.train --check-only
  ```

  Set `training.ready_to_train: true` in `ml/configs/training.yaml` only after the report is clean and a reviewer has confirmed the chosen image-license policy, exhaustive target annotations, disjoint splits, and all 400 CVAT frames. The existing config deliberately remains blocked until then.

5. Launch fine-tuning and monitor validation loss in MLflow:

  ```powershell
  python -m ml.training.train
  ```

  The best checkpoint is written to `ml/artifacts/dfine_n_person_vehicle/best/`. Validation loss controls early stopping only; it is not formal mAP. Complete the 400-frame CVAT evaluation in `ml/configs/cvat_eval_manifest.yaml` before making CCTV accuracy claims. `ml/training/train.py` does not automatically start training or download data.
