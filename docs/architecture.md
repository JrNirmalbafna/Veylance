# Veylance System Architecture

**Tagline:** *See Beyond the Frame.*

Veylance is structured as a modular monorepo separating the interactive React frontend, FastAPI operational backend, relational persistence, vector search, and ML/MLOps pipelines.

## High-Level Components

1. **Frontend (`frontend/`)** — *Preserved independently*
   - React + TypeScript + Vite + Tailwind CSS + Recharts.
   - Dark operations command shell (`Overview`, `Live Surveillance`, `Investigation Lab`, `Incident Center`, `Analytics`, `MLOps Center`, `Settings`) paired with a minimalist light-mode `Video Search` interface.
   - Defines provider contracts (`InferenceProvider`, `VideoSearchProvider`, `videoService`) with honest `Model Not Connected` and explicit `Simulated Demonstration` states.

2. **Backend API (`backend/`)**
   - Python FastAPI (`/api/v1`) with Pydantic v2 validation and clean service-layer separation.
   - **Relational Persistence**: SQLAlchemy 2.0 + Alembic migrations supporting PostgreSQL in production/Docker (`VEYLANCE_DATABASE_URL`) and SQLite fallback for local development and tests.
   - **Media & Storage Interfaces**: FFmpeg command builders for `[10s pre-roll + event + 10s post-roll]` evidence windows and S3/MinIO object storage URI abstractions.

3. **ML & MLOps Workspace (`ml/`, `notebooks/`, `experiments/`)**
   - Decoupled dataset ingestion/validation, training configuration templates, evaluation gates, ONNX export targets, and predictor interfaces.
   - Experiment tracking and artifact versioning prepared for MLflow + MinIO.

4. **Supporting Data Services (`docker-compose.yml`)**
   - **PostgreSQL 16**: Incidents, restricted zones, and video asset metadata.
   - **Qdrant**: Planned vector index for `veylance_keyframes_clip` (512-d OpenCLIP) and `veylance_audio_events` (1024-d YAMNet + Whisper chunks).
   - **MLflow**: Experiment tracking and model registry.
   - **MinIO**: S3-compatible object storage for raw footage, extracted keyframes, and evidence clips.
