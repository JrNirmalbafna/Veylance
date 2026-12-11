# Veylance — See Beyond the Frame

**Multimodal Video Intelligence & Incident Investigation Platform**

Veylance combines computer vision, audio event intelligence, natural-language video retrieval (Video RAG), relational incident persistence, and MLOps pipelines into a modular full-stack platform.

## Project Structure

```text
veylance/
├── frontend/                 # React + TypeScript + Vite + Tailwind + Recharts UI
├── backend/                  # FastAPI + SQLAlchemy 2.0 + Alembic + Pytest
│   ├── alembic/              # Database migrations (PostgreSQL & SQLite)
│   ├── app/
│   │   ├── api/              # Versioned REST routes (/api/v1)
│   │   ├── core/             # Config, database session, logging, seed script
│   │   ├── models/           # SQLAlchemy ORM entities
│   │   ├── schemas/          # Pydantic v2 request/response schemas
│   │   ├── services/         # Persistence, Inference, Search, Video, MLOps, Storage
│   │   └── main.py
│   ├── tests/                # Pytest suite with isolated SQLite fixture
│   └── requirements.txt
├── ml/                       # ML & MLOps foundation (no premature training)
│   ├── configs/              # dataset.yaml, training.yaml, export.yaml templates
│   ├── data/                 # ingestion/, preprocessing/, validation/
│   ├── training/             # Pretrained fine-tuning entrypoint (gated)
│   ├── evaluation/           # Evaluation & MLflow logging contract
│   ├── inference/            # Predictor protocol
│   └── export/               # ONNX export configuration & runner
├── notebooks/                # EDA & qualitative error analysis conventions
├── experiments/              # MLflow run notes & config snapshot conventions
├── docs/                     # architecture, dataset_strategy, model_development, api_specification
├── .github/workflows/        # CI pipeline (frontend build + backend pytest)
├── docker-compose.yml        # Full-stack services (Frontend, FastAPI, Postgres, Qdrant, MLflow, MinIO)
└── .gitignore
```

## Documentation

- [System Architecture](docs/architecture.md)
- [Dataset Strategy](docs/dataset_strategy.md)
- [Model Development & MLOps](docs/model_development.md)
- [API Specification](docs/api_specification.md)

## Local Development

### Frontend

```bash
cd frontend
npm install
npm run dev
```

### Backend (FastAPI + SQLite Fallback or PostgreSQL)

By default, the backend uses local SQLite (`sqlite:///./veylance_dev.db`) when `VEYLANCE_DATABASE_URL` is unset, so you can develop and test without Docker.

```bash
cd backend
pip install -r requirements.txt

# Run Alembic migrations
alembic upgrade head

# Seed demonstration records (idempotent)
python -m app.core.seed

# Start FastAPI
uvicorn app.main:app --reload --port 8000
```

### Verification

```bash
# Backend pytest suite (isolated in-memory SQLite fixture)
cd backend && pytest -v

# Frontend typecheck & production build
cd frontend && npm run build
```

### Docker Compose (PostgreSQL + Qdrant + MLflow + MinIO)

```bash
docker compose up --build
```

The stack runs Alembic migrations before starting FastAPI and persists database,
vector-store, MLflow, and object-storage data in named Docker volumes. Open the
frontend at `http://localhost:5173`, the API docs at `http://localhost:8000/docs`,
MLflow at `http://localhost:5000`, Qdrant at `http://localhost:6333/dashboard`,
and the MinIO console at `http://localhost:9001`. Local MinIO credentials default
to `veylance` / `veylance_dev_password`; override them with `MINIO_ROOT_USER` and
`MINIO_ROOT_PASSWORD` for non-local use. Create a `veylance-evidence` bucket in
the MinIO console before using evidence object storage. PostgreSQL credentials can
likewise be overridden with `POSTGRES_DB`, `POSTGRES_USER`, and `POSTGRES_PASSWORD`.

Model training and ONNX export are not part of `docker compose up`: the configured
training run remains gated until exhaustive CVAT annotations are complete, and
the training/export adapters have not yet been implemented. See
`docs/model_development.md` before enabling those stages.
