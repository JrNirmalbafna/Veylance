# Veylance Model Development & MLOps Plan

## Development Policy
- **Initial Strategy**: Start from legally compatible pretrained computer vision and audio models, then fine-tune on verified CCTV datasets once dataset selection is finalized.
- **No Premature Training**: Training and export runners (`ml/training/train.py`, `ml/export/export_onnx.py`) enforce readiness gates (`license_verified: true` and resolved checkpoint paths) before execution.
- **No Fabricated Benchmarks**: All model metrics are left unpopulated until evaluated on held-out test splits.

## Planned Model Stack

| Capability | Candidate Pretrained Family | Target Runtime | Integration Point |
|---|---|---|---|
| Object Detection | YOLOv8n / RT-DETR (license-checked) | ONNX Runtime Web / FastAPI GPU | Live Surveillance & Lab |
| Pose & Fall Analysis | Pose keypoint model | FastAPI GPU | Investigation Lab |
| Multi-Object Tracking | ByteTrack (Kalman + IoU association) | FastAPI CPU/GPU | Track IDs & Zone Breaches |
| Visual Embeddings | OpenCLIP ViT-B/32 | FastAPI GPU -> Qdrant | Video RAG Search |
| Audio Events | YAMNet | ONNX Web / FastAPI | Audio Timeline |
| Speech ASR | Whisper Small | FastAPI GPU | Transcript Search |

## Separate Modality Confidence Policy
Visual classifier confidence (e.g., pose collapse) and acoustic classifier confidence (e.g., impact transient) represent different statistical distributions and are **never merged** into a single blended probability. Temporal alignment (`±2.0s` correlation window) is surfaced as an unverified candidate correlation until confirmed by an analyst.

## Experiment & Export Lifecycle
1. Log parameters, dataset manifest hash, and Git SHA to MLflow (`experiments/README.md`).
2. Evaluate held-out splits via `ml/evaluation/evaluate.py`.
3. Export verified checkpoints to ONNX opset 17 (`ml/configs/export.yaml`) for browser WebGPU/WASM or FastAPI inference.
