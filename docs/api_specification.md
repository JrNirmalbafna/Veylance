# Veylance Backend API Specification (`/api/v1`)

Base URL (local dev): `http://localhost:8000/api/v1`  
Interactive OpenAPI docs: `http://localhost:8000/docs`

---

## Endpoint Inventory & Implementation Status

| Method & Path | Status | Persistence | Description |
|---|---|---|---|
| `GET /health` | **Fully implemented** | Live DB `SELECT 1` | Reports service status, `ml_weights_loaded`, `ffmpeg_available`, and database connectivity |
| `GET /incidents` | **Fully implemented** | SQLAlchemy (`incidents`) | Lists incidents with `status`, `severity`, `limit` (`1..200`), `offset` (`>=0`) |
| `POST /incidents` | **Fully implemented** | SQLAlchemy (`incidents`) | Creates incident, validates optional `video_asset_id` FK (`404` if missing), builds `[10s + dur + 10s]` FFmpeg metadata |
| `GET /incidents/{incident_id}` | **Fully implemented** | SQLAlchemy (`incidents`) | Fetches single incident (`404` if missing) |
| `PATCH /incidents/{incident_id}` | **Fully implemented** | SQLAlchemy (`incidents`) | Updates `status` and/or `analyst_notes` (`404` if missing) |
| `GET /zones` | **Fully implemented** | SQLAlchemy (`restricted_zones`) | Lists restricted zones with optional `camera_id`, `limit`, `offset` |
| `POST /zones` | **Fully implemented** | SQLAlchemy (`restricted_zones`) | Creates normalized `[0,1]` zone with positive area (`width > 0`, `height > 0`) |
| `GET /zones/{zone_id}` | **Fully implemented** | SQLAlchemy (`restricted_zones`) | Fetches single restricted zone (`404` if missing) |
| `PATCH /zones/{zone_id}` | **Fully implemented** | SQLAlchemy (`restricted_zones`) | Updates `name`, `active`, `severity`, or `bbox` (`404` if missing) |
| `DELETE /zones/{zone_id}` | **Fully implemented** | SQLAlchemy (`restricted_zones`) | Deletes zone (`204 No Content`, `404` if missing) |
| `GET /videos` | **Fully implemented** | SQLAlchemy (`video_assets`) | Lists registered video assets with `limit`, `offset` |
| `POST /videos` | **Fully implemented** | SQLAlchemy (`video_assets`) | Registers video asset metadata (`duration_sec >= 0`, `width > 0`, `height > 0`) |
| `GET /videos/{video_id}` | **Fully implemented** | SQLAlchemy (`video_assets`) | Fetches single video asset (`404` if missing) |
| `POST /infer` | **Partially implemented / Mock** | None (stateless) | Returns honest `connected: false` when `simulate=false`; computes synthetic zone intersections when `simulate=true` |
| `POST /search/multimodal` | **Mock implementation** | None (in-memory catalog) | Keyword/tab/severity matching over `_DEMO_CATALOG`; Qdrant/OpenCLIP not yet connected |
| `POST /investigations/analyze` | **Mock implementation** | None (stateless) | Builds FFmpeg audio command + simulated correlated candidates with separate modality confidences |
| `GET /mlops/models` | **Mock implementation** | None (static list) | Returns seeded model specification metadata |
| `GET /mlops/collections` | **Mock implementation** | None (static list) | Returns planned Qdrant collection schemas |

---

## Detailed Contracts

### 1. Health
- **`GET /api/v1/health`** -> `200 OK`
  ```json
  {
    "status": "ok",
    "service": "Veylance Multimodal Video Intelligence API",
    "version": "1.0.0",
    "ml_weights_loaded": false,
    "ffmpeg_available": false,
    "integrations": {
      "database": "sqlite:connected",
      "qdrant": "http://localhost:6333",
      "mlflow": "http://localhost:5000",
      "object_storage": "http://localhost:9000"
    }
  }
  ```

### 2. Incidents
- **`GET /api/v1/incidents`**
  - Query params: `status` (`open` | `investigating` | `confirmed` | `dismissed`), `severity` (`low` | `medium` | `high` | `critical`), `limit` (`1..200`, default `50`), `offset` (`>=0`, default `0`).
  - Returns `200 OK` (`list[IncidentResponse]`) or `422` on invalid query values.
- **`POST /api/v1/incidents`** -> `201 Created` (`404` if `video_asset_id` does not exist; `422` if `event_start_sec < 0` or `event_duration_sec < 1`).
- **`GET /api/v1/incidents/{incident_id}`** -> `200 OK` or `404 Not Found`.
- **`PATCH /api/v1/incidents/{incident_id}`** -> `200 OK` or `404 Not Found`.

### 3. Restricted Zones
- **`GET /api/v1/zones`**
  - Query params: `camera_id`, `limit` (`1..200`, default `50`), `offset` (`>=0`, default `0`).
  - Returns `200 OK` (`list[RestrictedZoneResponse]`).
- **`POST /api/v1/zones`** -> `201 Created` (`422` if `bbox` values leave `[0,1]` or `width <= 0` / `height <= 0`).
- **`GET /api/v1/zones/{zone_id}`** -> `200 OK` or `404 Not Found`.
- **`PATCH /api/v1/zones/{zone_id}`** -> `200 OK` or `404 Not Found`.
- **`DELETE /api/v1/zones/{zone_id}`** -> `204 No Content` or `404 Not Found`.

### 4. Video Assets
- **`GET /api/v1/videos`** -> `200 OK` (`limit`, `offset`).
- **`POST /api/v1/videos`** -> `201 Created` (`422` if `duration_sec < 0`, `width <= 0`, or `height <= 0`).
- **`GET /api/v1/videos/{video_id}`** -> `200 OK` or `404 Not Found`.

### 5. Inference, Search, Investigations & MLOps (Mock / Prepared Interfaces)
- **`POST /api/v1/infer`**: `{ frame_id, camera_id, simulate, zones[] }` -> `InferenceResponse` (`connected`, `is_simulated`, `detections[]`, `zone_breaches[]`).
- **`POST /api/v1/search/multimodal`**: `{ query, tab, filters }` -> `SearchResponse` (`results[]`, `totalCount`, `latencyMs`, `engineLabel`, `isDemonstration`).
- **`POST /api/v1/investigations/analyze`**: `{ filename, duration_sec, object_detection, object_tracking, loitering, restricted_zone_intrusion, pose_analysis, audio_analysis, video_anomaly_analysis }` -> `InvestigationAnalyzeResponse`.
- **`GET /api/v1/mlops/models`** -> `list[ModelRegistryItem]`.
- **`GET /api/v1/mlops/collections`** -> `list[QdrantCollectionSchema]`.
