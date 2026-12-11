# Veylance Dataset Strategy

## Principles
1. **License Compatibility First**: Every vision and audio dataset must pass commercial/portfolio license verification before ingestion. Unlicensed web scraping is prohibited (`ml/configs/dataset.yaml`).
2. **No Synthetic Metric Claims**: Baseline and fine-tuned performance will be measured solely after dataset splits are finalized and evaluated.
3. **Session-Grouped Splits**: Train (`70%`), validation (`15%`), and test (`15%`) splits must be grouped by camera source and recording session (`ml/data/validation/validate.py:check_session_leakage`) to prevent temporal frame leakage.

## Target Modalities & Taxonomies

### Vision (CCTV Object & Pose Events)
- **Primary classes**: `person`, `backpack`, `handbag`, `vehicle` (expandable upon dataset selection).
- **Pose / Safety events**: Fall/collapse posture indicators and sudden motion trajectories.
- **Candidate Licensed Sources (Under Review)**:
  - Open-licensed pedestrian/surveillance benchmarks (e.g., COCO-filtered subsets, MOT/pedestrian datasets, academic fall-detection datasets with permissive or explicitly documented research licenses).

### Audio & Speech
- **Acoustic events**: `speech`, `shouting`, `impact_thud`, `glass_shatter`.
- **Candidate Pretrained / Licensed Sources**: AudioSet ontology (YAMNet) and speech recognition benchmarks (Whisper).

## Ingestion & Validation Gates
1. Register verified source URI and license in `ml/configs/dataset.yaml`.
2. Validate manifest via `ml/data/ingestion/ingest.py:register_dataset_manifest`.
3. Extract keyframes & 16 kHz mono WAV via FFmpeg (`ml/data/preprocessing/preprocess.py`).
4. Enforce normalized `[0.0, 1.0]` bounding-box checks and zero session overlap before training.
