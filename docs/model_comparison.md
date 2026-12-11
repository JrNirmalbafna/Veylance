# Veylance Vision v0.1 — Pretrained Model Comparison

## 1. Selection Criteria for Veylance v0.1
- **Hardware constraint**: Local **4 GB VRAM** GPU for fine-tuning and evaluation, plus CPU/WebGPU edge compatibility for browser inference (`ONNXInferenceProvider`).
- **Target classes**: `Person`, `Car`, `Bus`, `Motorcycle`, `Backpack`, `Handbag` (all 6 are natively present in COCO 80-class pretrained checkpoints).
- **Licensing discipline**: Verify code license and pretrained checkpoint weight license independently, distinguishing AGPL-3.0 copyleft obligations from permissive Apache-2.0 options.

---

## 2. Candidate Lightweight Object Detectors

| Model | Architecture | Params | Model Size | COCO AP (`val2017`) | Code License | Weights License | ONNX Export | 4 GB VRAM Fine-Tuning |
|---|---|---|---|---|---|---|---|---|
| **YOLO26n** (Ultralytics, 2026) | End-to-end NMS-free CNN (dual head, DFL removed, ProgLoss + STAL, MuSGD) | ~2.4M (~5.4B FLOPs) | ~5.0–5.3 MB (`.pt`) | ~40.1% (NMS-free) / ~40.9% (standard) | **AGPL-3.0** (or commercial license) | **AGPL-3.0** (or commercial license) | Native `.onnx`, **38.9 ms** CPU ONNX, **1.7 ms** T4 TensorRT FP16 | **Excellent** (~1.5–2.2 GB VRAM @ `640×640`, FP16) |
| **D-FINE-N** (ICLR 2025 / Peng et al.) | Real-time DETR w/ Fine-grained Distribution Refinement (NMS-free) | ~3.8M–4.0M | ~14 MB (raw ONNX) | **42.8%** | **Apache-2.0** | **Apache-2.0** | Static `[1,3,640,640]` ONNX, NMS-free output | **Good** (fits in 4 GB VRAM @ `640×640`, `batch=4..8`, FP16 AMP) |
| **YOLOX-S** / **YOLOX-Tiny** (Megvii) | Anchor-free CNN w/ decoupled head + SimOTA | 9.0M (`S`) / 5.06M (`Tiny`) | ~35 MB (`S` `.pth`) | **40.5%** (`S` @ 640) / **32.8%** (`Tiny` @ 416) | **Apache-2.0** | **Apache-2.0** | Built-in `tools/export_onnx.py` (requires post-graph stride decode) | **Good** (`YOLOX-S` @ `batch=8`, FP16; `Tiny` @ `batch=16`) |
| **RT-DETRv2-R18** (`rtdetr_r18vd`) | ResNet-18vd + hybrid encoder + NMS-free DETR decoder | ~20M | ~80 MB FP32 ONNX (~32 MB INT8) | ~46.4%–50.7% (schedule-dependent) | **Apache-2.0** | **Apache-2.0** | Built-in `tools/export_onnx.py` (NMS-free), ~217 FPS on T4 | **Tight** (requires small `batch=2..4` + gradient accumulation + FP16) |

---

## 3. Architectural & Licensing Evaluation

### 1. YOLO26n (Ultralytics)
- **Official Sources**: [github.com/ultralytics/ultralytics](https://github.com/ultralytics/ultralytics) · [huggingface.co/Ultralytics](https://huggingface.co/Ultralytics)
- **Strengths**:
  - Smallest parameter footprint (~2.4M) and fastest verified CPU ONNX latency (**38.9 ms** on Xeon 2.0 GHz; **1.7 ms** on T4 TensorRT FP16).
  - **ProgLoss + STAL** (Small-Target-Aware Label Assignment) directly addresses small distant pedestrians and bags in elevated CCTV footage.
  - Native NMS-free end-to-end head + DFL removal simplifies ONNX graphs.
- **Licensing Constraint**:
  - Both Ultralytics code and pretrained `yolo26n` weights are released under **AGPL-3.0**. Offering a modified or integrated closed-source SaaS API over a network triggers AGPL-3.0 source-disclosure obligations unless a paid Ultralytics Enterprise license is acquired.

### 2. D-FINE-N (Nano)
- **Official Sources**: [github.com/Peterande/D-FINE](https://github.com/Peterande/D-FINE) · [huggingface.co](https://huggingface.co)
- **Strengths**:
  - **Permissive Apache-2.0** license covering both source code and official COCO-pretrained checkpoints—fully compatible with closed or commercial SaaS deployment without copyleft disclosure obligations.
  - Achieves **42.8% COCO AP** at ~4M parameters, outperforming `YOLO26n` (~40.1–40.9%) and `YOLOX-S` (40.5%) while staying under ~14 MB in ONNX format.
  - **NMS-free** transformer decoder exports cleanly to static `[1, 3, 640, 640]` ONNX without custom NMS or anchor-stride post-processing layers, making browser ONNX Runtime Web and FastAPI ONNX integration straightforward.
- **Trade-offs**:
  - Attention layers consume slightly more training VRAM per batch than a pure 2.4M CNN (`batch=4..8` with FP16 AMP recommended on 4 GB VRAM) and typically have higher CPU inference latency than a 2.4M CNN.

### 3. YOLOX-S / YOLOX-Tiny
- **Official Source**: [github.com/Megvii-BaseDetection/YOLOX](https://github.com/Megvii-BaseDetection/YOLOX)
- **Strengths**:
  - **Apache-2.0** code and weights, battle-tested CNN backbone, low VRAM usage (`YOLOX-Tiny` at 416×416).
- **Trade-offs**:
  - ONNX export outputs raw multi-stride feature maps requiring custom grid/stride decoding and external NMS logic in TypeScript/Python, increasing deployment complexity compared to NMS-free `D-FINE-N` and `YOLO26n`.

### 4. RT-DETRv2-R18
- **Official Source**: [github.com/lyuwenyu/RT-DETR](https://github.com/lyuwenyu/RT-DETR)
- **Strengths**:
  - **Apache-2.0** code and weights, strong COCO accuracy (~46.4%+ AP) and NMS-free ONNX export.
- **Trade-offs**:
  - At ~20M parameters (~80 MB FP32 ONNX), it is too heavy for browser-side `ONNXInferenceProvider` downloads and requires aggressive batch reduction (`batch=2..4`) on a 4 GB VRAM GPU.

---

## 4. Recommended Pretrained Model for Veylance v0.1

### Primary Recommendation: **`D-FINE-N` (Apache-2.0)**
- **Rationale**:
  1. **License Safety**: Both code and pretrained COCO weights are **Apache-2.0**, aligning with Veylance's commercial SaaS architecture without AGPL-3.0 restrictions.
  2. **Accuracy-to-Size Ratio**: **42.8% COCO AP** at ~4M parameters (~14 MB ONNX) with native **NMS-free** ONNX export, clean for both FastAPI and ONNX Runtime Web.
  3. **4 GB VRAM Feasibility**: Fine-tunes within 4 GB VRAM using FP16 mixed precision (`AMP`), `640×640` input resolution, and `batch_size=4..8` with gradient accumulation.

### Open-Source / Edge Benchmark Comparator: **`YOLO26n` (AGPL-3.0)**
- Retained as the secondary baseline in Experiments A/B/C specifically to measure small-object CCTV recall (STAL) and CPU ONNX latency (`38.9 ms`) against `D-FINE-N`. If Veylance remains strictly AGPL-3.0 open-source or acquires a commercial Ultralytics license, `YOLO26n` provides the smallest edge footprint (~5 MB).
