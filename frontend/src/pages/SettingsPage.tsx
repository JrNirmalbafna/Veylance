import { useState } from "react";
import { Check, RotateCcw, Save } from "lucide-react";
import { PageHeader } from "@/components/common/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useVeylance } from "@/context/VeylanceContext";
import { DEFAULT_BACKEND_CONFIG } from "@/services/mlopsService";
import type { InferenceProviderType } from "@/types/veylance";

export function SettingsPage() {
  const {
    backendConfig,
    updateBackendConfig,
    inferenceProviderType,
    setInferenceProviderType,
  } = useVeylance();

  const [feedback, setFeedback] = useState<string | null>(null);

  const showFeedback = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 2500);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    showFeedback("Configuration saved to session state");
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        title="Platform & Integration Settings"
        description="Configure FastAPI, PostgreSQL, Qdrant, MLflow, Object Storage, and local-only investigation defaults."
        actions={
          feedback ? (
            <Badge variant="success">
              <Check className="h-3 w-3" /> {feedback}
            </Badge>
          ) : undefined
        }
      />

      <form onSubmit={handleSave} className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle>Backend Service Endpoints (Future Integration)</CardTitle>
            <Badge variant="muted">Client State</Badge>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FieldGroup label="Python FastAPI Base URL">
              <Input
                value={backendConfig.fastApiUrl}
                onChange={(e) => updateBackendConfig({ fastApiUrl: e.target.value })}
              />
            </FieldGroup>
            <FieldGroup label="Qdrant Vector DB URL">
              <Input
                value={backendConfig.qdrantUrl}
                onChange={(e) => updateBackendConfig({ qdrantUrl: e.target.value })}
              />
            </FieldGroup>
            <FieldGroup label="MLflow Tracking URI">
              <Input
                value={backendConfig.mlflowUri}
                onChange={(e) => updateBackendConfig({ mlflowUri: e.target.value })}
              />
            </FieldGroup>
            <FieldGroup label="S3 / MinIO Object Storage Endpoint">
              <Input
                value={backendConfig.objectStorageEndpoint}
                onChange={(e) =>
                  updateBackendConfig({ objectStorageEndpoint: e.target.value })
                }
              />
            </FieldGroup>
            <FieldGroup label="Hugging Face Model Repository Mirror">
              <Input
                value={backendConfig.huggingFaceMirror}
                onChange={(e) =>
                  updateBackendConfig({ huggingFaceMirror: e.target.value })
                }
              />
            </FieldGroup>
            <FieldGroup label="Active Live Surveillance Inference Provider">
              <select
                value={inferenceProviderType}
                onChange={(e) =>
                  setInferenceProviderType(e.target.value as InferenceProviderType)
                }
                className="flex h-9 w-full rounded-md border border-[#293448] bg-[#111827] px-3 text-sm text-[#F3F6FC]"
              >
                <option value="disconnected">Model Not Connected (Default)</option>
                <option value="mock">Simulated Demonstration Mode</option>
                <option value="onnx-web">ONNX Runtime Web (Interface)</option>
                <option value="fastapi-remote">FastAPI Remote (Interface)</option>
              </select>
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Evidence Clip & Privacy Policy</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FieldGroup label="Automated Evidence Pre-Roll (seconds)">
                <Input
                  type="number"
                  min={5}
                  max={60}
                  value={backendConfig.evidencePreRollSec}
                  onChange={(e) =>
                    updateBackendConfig({ evidencePreRollSec: Number(e.target.value) })
                  }
                />
              </FieldGroup>
              <FieldGroup label="Automated Evidence Post-Roll (seconds)">
                <Input
                  type="number"
                  min={5}
                  max={60}
                  value={backendConfig.evidencePostRollSec}
                  onChange={(e) =>
                    updateBackendConfig({ evidencePostRollSec: Number(e.target.value) })
                  }
                />
              </FieldGroup>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-md border border-[#293448] bg-[#111827] px-3.5 py-2.5 text-xs">
              <div>
                <div className="font-medium text-[#F3F6FC]">
                  Strict Local-Only Investigation Playback
                </div>
                <div className="text-[11px] text-[#94A3B8]">
                  Prevent Investigation Lab from automatically uploading local video files to remote endpoints.
                </div>
              </div>
              <input
                type="checkbox"
                checked={backendConfig.localOnlyInvestigation}
                onChange={(e) =>
                  updateBackendConfig({ localOnlyInvestigation: e.target.checked })
                }
                className="h-4 w-4 accent-[#6385FF]"
              />
            </label>
          </CardContent>
        </Card>

        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              updateBackendConfig(DEFAULT_BACKEND_CONFIG);
              setInferenceProviderType("disconnected");
              showFeedback("Restored default endpoints and safety policy");
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Defaults
          </Button>
          <Button type="submit">
            <Save className="h-3.5 w-3.5" />
            Save Configuration
          </Button>
        </div>
      </form>
    </div>
  );
}

function FieldGroup({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-[#94A3B8]">{label}</span>
      {children}
    </label>
  );
}

