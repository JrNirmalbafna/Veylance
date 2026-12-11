# Veylance Experiments

Stores experiment notes, configuration snapshots, and links to MLflow tracking runs.

## Conventions
- Every training or evaluation run must record its `ml/configs/*.yaml` snapshot, dataset manifest hash, and Git commit SHA.
- Do not commit large model checkpoints (`*.pt`, `*.onnx`) or raw datasets to this directory; track artifacts via MLflow and MinIO/S3.
