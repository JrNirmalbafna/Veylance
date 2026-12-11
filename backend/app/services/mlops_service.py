from app.schemas.mlops import ModelRegistryItem, QdrantCollectionSchema


class MLOpsService:
    """Provides model registry metadata and Qdrant collection schemas."""

    def list_models(self) -> list[ModelRegistryItem]:
        return [
            ModelRegistryItem(
                id="mdl-yolo8",
                name="YOLOv8n Object Detector",
                family="Vision",
                version="8.2.0-onnx",
                runtime="ONNX Runtime Web",
                status="staged",
                avg_latency_ms=28,
                metric_label="mAP@50-95",
                metric_value="37.3%",
                hf_repo="ultralytics/yolov8n",
                mlflow_run_id="mlf_run_91a4c2",
                input_spec="640x640 RGB float32",
            ),
            ModelRegistryItem(
                id="mdl-openclip",
                name="OpenCLIP ViT-B/32",
                family="Multimodal",
                version="2.24.0",
                runtime="FastAPI GPU (CUDA)",
                status="ready",
                avg_latency_ms=19,
                metric_label="R@5 Video",
                metric_value="74.8%",
                hf_repo="laion/CLIP-ViT-B-32-laion2B-s34B-b79K",
                mlflow_run_id="mlf_run_78c301",
                input_spec="224x224 keyframe -> 512-d Qdrant vector",
            ),
            ModelRegistryItem(
                id="mdl-yamnet",
                name="YAMNet Audio Classifier",
                family="Audio",
                version="1.0.4",
                runtime="ONNX Runtime Web",
                status="staged",
                avg_latency_ms=12,
                metric_label="mAP AudioSet",
                metric_value="0.306",
                hf_repo="google/yamnet",
                mlflow_run_id="mlf_run_23f991",
                input_spec="16kHz mono 0.96s mel-spectrogram",
            ),
            ModelRegistryItem(
                id="mdl-whisper",
                name="Whisper Small ASR",
                family="Speech",
                version="2.0.1",
                runtime="FastAPI GPU (CUDA)",
                status="ready",
                avg_latency_ms=145,
                metric_label="WER (EN)",
                metric_value="4.6%",
                hf_repo="openai/whisper-small",
                mlflow_run_id="mlf_run_61e210",
                input_spec="16kHz PCM audio chunks",
            ),
        ]

    def list_collections(self) -> list[QdrantCollectionSchema]:
        return [
            QdrantCollectionSchema(
                name="veylance_keyframes_clip",
                vector_size=512,
                distance="Cosine",
                purpose="OpenCLIP ViT-B/32 keyframe embeddings + YOLO metadata payloads",
            ),
            QdrantCollectionSchema(
                name="veylance_audio_events",
                vector_size=1024,
                distance="Cosine",
                purpose="YAMNet acoustic embeddings + Whisper transcript chunks",
            ),
        ]


mlops_service = MLOpsService()

