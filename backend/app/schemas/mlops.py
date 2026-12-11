from pydantic import BaseModel


class ModelRegistryItem(BaseModel):
    id: str
    name: str
    family: str
    version: str
    runtime: str
    status: str
    avg_latency_ms: int
    metric_label: str
    metric_value: str
    hf_repo: str
    mlflow_run_id: str
    input_spec: str


class QdrantCollectionSchema(BaseModel):
    name: str
    vector_size: int
    distance: str
    purpose: str

