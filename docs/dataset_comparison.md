# Veylance Vision v0.1 — Dataset Comparison & Selection

## 1. First ML Objective: Veylance Vision v0.1
Build an object-detection pipeline for CCTV-like surveillance video footage targeting six initial classes:
- **Core Vehicles & People**: `Person`, `Car`, `Bus`, `Motorcycle`
- **Carried Objects**: `Backpack`, `Handbag`

> **Strict Annotation Rule**: Classes that are absent or collapsed in a dataset's ground-truth taxonomy must be separated explicitly rather than inferred or relabeled arbitrarily.

---

## 2. Candidate Public Datasets Evaluated

### A. Summary Comparison Matrix

| Dataset | Purpose | Scale | Format | Resolution | Perspectives | Day/Night | Storage | License | Detection vs Anomaly |
|---|---|---|---|---|---|---|---|---|---|
| **MEVA** (Public Ground Subset) | Multi-camera surveillance activity & tracking | 9,300+ hrs total; ~328+ hrs public ground video | KPF (YAML/JSON tracks) | 720p / 1080p COTS | Fixed ground CCTV (38+ cams) & UAV | Day + Thermal IR | ~150+ GB full public; ~15–30 GB curated slice | **CC BY 4.0** (Permissive) | **Object detection & tracking** |
| **VIRAT** (Release 2.0) | Stationary surveillance event & object tracking | ~8.6 hrs HD video across 11+ scenes | Text / KPF | Up to 1920×1080 (person 10–200 px) | Stationary elevated outdoor CCTV | Daytime | ~34.7 GB | **VIRAT Data Usage Agreement** (Restricted/Institutional) | **Object detection & tracking** |
| **VisDrone-DET** | Drone/elevated oblique object detection | 8,609 images (6,471 train / 548 val / 1,610 test) | Custom `.txt` boxes | Up to ~2000×1500 px | Elevated drone / oblique aerial | Day, dusk, night | ~2–3 GB | **CC BY-NC-SA 3.0** (Non-commercial) | **Object detection** |
| **UA-DETRAC** | Traffic surveillance vehicle detection & tracking | 100 videos (>140,000 frames, 1.21M boxes) | XML sequence tracks | 960×540 px @ 25 fps | Elevated traffic pole/bridge CCTV | Day, rain, night | ~15–20 GB | **CC BY 3.0 / 4.0** (Mirror-dependent) | **Object detection** (vehicles only) |
| **UCF-Crime** | Real-world CCTV video anomaly detection | 1,900 untrimmed videos (~128 hrs) | Video-level labels (train); temporal spans (test) | Heterogeneous CCTV | Indoor & outdoor real-world CCTV | Day & night | ~100 GB | **Academic / Research only** | **Anomaly classification ONLY** (no bounding boxes) |
| **Open Images V7** | General multi-class object detection | ~9M total; ~1.9M boxed images (~15.85M boxes) | CSV / TFRecord / FiftyOne | Variable web HD | General non-CCTV photography | Day & night | ~5–15 GB for 6-class subset | **CC BY 4.0** (annotations) / **CC BY 2.0** (images) | **Object detection** |
| **COCO 2017** | General scene detection benchmark | 118,287 train / 5,000 val / 40,670 test | COCO JSON | ~640×480 typical | General natural photography | Day & indoor | ~25 GB | **CC BY 4.0** (annotations) / **Flickr Terms** (images) | **Object detection** |

---

### B. Target Class Support Breakdown (Strict Separation)

| Dataset | `Person` | `Car` | `Bus` | `Motorcycle` | `Backpack` | `Handbag` | Notes on Unsupported / Collapsed Classes |
|---|---|---|---|---|---|---|---|
| **MEVA** | Yes (`Person`, ~90.7%) | Collapsed into `Vehicle` (~4.5%) | Collapsed into `Vehicle` | Collapsed into `Vehicle` | Collapsed into `Bag` (~0.15%) | Collapsed into `Bag` (~0.15%) | Does not separate vehicle subtypes or bag subtypes in core track taxonomy |
| **VIRAT 2.0** | Yes | Yes / `Vehicle` | Partial (schema-dependent) | Partial (schema-dependent) | Collapsed/Sparse (`object`/`bag`) | No | Carried-bag subtypes are not cleanly separated as `Backpack` vs `Handbag` |
| **VisDrone-DET** | Yes (`pedestrian` + `person`) | Yes (`car`) | Yes (`bus`) | Yes (`motor`) | **No** | **No** | No carried-bag annotations; adds `van`, `truck`, `tricycle` |
| **UA-DETRAC** | **No** | Yes (`car`) | Yes (`bus`) | **No** | **No** | **No** | Vehicle-only benchmark (`car`, `bus`, `van`, `others`) |
| **UCF-Crime** | **No** (video-level only) | **No** | **No** | **No** | **No** | **No** | 13 crime anomaly classes only; zero frame-level object bounding boxes |
| **Open Images V7** | Yes | Yes | Yes | Yes | Yes | Yes | Supports all 6 classes cleanly, but images are not stationary CCTV feeds |
| **COCO 2017** | Yes | Yes | Yes | Yes | Yes | Yes | Supports all 6 classes cleanly; used for standard pretrained checkpoints |

---

## 3. Detailed Dataset Profiles & Official Sources

### 1. MEVA (Multiview Extended Video with Activities)
- **Official Source**: [mevadata.org](https://mevadata.org) / AWS Open Data (`mevadata-public-01`) / Kitware
- **Purpose**: Multi-viewpoint human activity, tracking, and object detection in realistic security environments (Muscatatuck Urban Training Center).
- **Scale & Resolution**: 9,300+ hours total corpus (~328+ hours publicly released ground camera footage across 38+ COTS RGB and thermal IR sensors; 720p/1080p ground nodes).
- **Camera Perspectives, Lighting & Occlusion**: Stationary wall/pole-mounted indoor and outdoor security cameras plus overlapping/non-overlapping fields of view, realistic scale drops, and multi-actor occlusion.
- **License**: **CC BY 4.0** — commercially and academically usable with attribution.
- **Assessment**: Best authentic stationary CCTV dataset with a clean permissive license, though large storage requires downloading a curated camera-node subset and mapping `Vehicle`/`Bag` carefully.

### 2. VIRAT Video Dataset (Release 2.0)
- **Official Source**: [viratdata.org](https://viratdata.org) / Kitware
- **Purpose**: Stationary ground surveillance event recognition and tracking.
- **Scale & Resolution**: ~8.6 hours HD footage (~34.7 GB) across 11+ outdoor scenes; person height ranges from 10 to 200 pixels at 2–30 Hz.
- **Camera Perspectives, Lighting & Occlusion**: Elevated stationary outdoor CCTV (parking lots, streets, building entrances), daytime, moderate vehicle/pedestrian occlusion.
- **License**: Kitware / VIRAT Data Usage Agreement (historically restricted distribution terms; requires explicit legal review before commercial deployment).
- **Assessment**: Strong CCTV perspective match, but inferior license clarity compared to MEVA.

### 3. VisDrone2019-DET
- **Official Source**: [aiskyeye.com](http://aiskyeye.com) / [github.com/VisDrone/VisDrone-Dataset](https://github.com/VisDrone/VisDrone-Dataset)
- **Purpose**: Object detection from drone-mounted cameras.
- **Scale & Resolution**: 8,609 images (~2–3 GB) up to ~2000×1500 px across 10 classes (`pedestrian`, `person`, `bicycle`, `car`, `van`, `truck`, `tricycle`, `awning-tricycle`, `bus`, `motor`).
- **Camera Perspectives, Lighting & Occlusion**: Steep elevated oblique angles, dense crowds, heavy occlusion, small objects, day/dusk/night coverage.
- **License**: **CC BY-NC-SA 3.0** — strictly non-commercial and ShareAlike.
- **Assessment**: Useful only for academic comparison; disqualifies commercial SaaS usage and lacks `Backpack`/`Handbag`.

### 4. UA-DETRAC
- **Official Source**: [detrac-db.rit.albany.edu](https://detrac-db.rit.albany.edu)
- **Purpose**: Multi-object vehicle detection and tracking from traffic surveillance cameras.
- **Scale & Resolution**: 100 sequences (>140,000 frames, ~1.21M bounding boxes) at 960×540 px, 25 fps (~15–20 GB).
- **Camera Perspectives, Lighting & Occlusion**: Stationary elevated traffic CCTV across sunny, cloudy, rainy, and nighttime scenes with heavy vehicle occlusion.
- **License**: CC BY 3.0 / CC BY 4.0 (attribution required).
- **Assessment**: Strong CCTV traffic vehicle source, but excludes `Person`, `Motorcycle`, `Backpack`, and `Handbag`.

### 5. UCF-Crime
- **Official Source**: [crcv.ucf.edu/projects/real-world](https://www.crcv.ucf.edu/projects/real-world/)
- **Purpose**: Weakly supervised surveillance video anomaly detection.
- **Scale & Resolution**: 1,900 untrimmed videos (~128 hours, ~100 GB) across 13 crime anomaly categories + normal footage.
- **License**: **Academic / Research use only** (YouTube/LiveLeak source videos).
- **Assessment**: **Unsuitable for Veylance Vision v0.1 object detection** because it provides no object bounding-box annotations.

### 6. Open Images V7 (Targeted Subset) & COCO 2017
- **Official Sources**: [storage.googleapis.com/openimages/web/index.html](https://storage.googleapis.com/openimages/web/index.html) and [cocodataset.org](https://cocodataset.org)
- **Scale & Classes**: Both cover **all 6 exact Veylance target classes** (`Person`, `Car`, `Bus`, `Motorcycle`, `Backpack`, `Handbag`).
- **License Distinction**: COCO annotations are CC BY 4.0, while source images remain governed by Flickr Terms of Use (mixed photographer licenses). Open Images V7 annotations are **CC BY 4.0** and source images are **CC BY 2.0**.
- **Assessment**: Essential for pretrained checkpoints and fine-grained `Backpack`/`Handbag`/`Motorcycle` coverage, but lacks stationary CCTV geometry.

---

## 4. Recommended Dataset for Veylance v0.1

### Recommendation: **MEVA Public Ground Camera Subset (CC BY 4.0)**
- **Why MEVA is selected for v0.1**:
  1. **True CCTV Domain**: Stationary indoor/outdoor security cameras with realistic distance, scale drops, and multi-actor occlusion.
  2. **Permissive Commercial License**: Released under **CC BY 4.0** by Kitware, avoiding the non-commercial lock-in of VisDrone (`CC BY-NC-SA 3.0`) and UCF-Crime.
  3. **Manageable Ingestion via Subsetting**: Selecting a curated multi-camera ground slice (~15–30 GB extracted keyframes at 2–5 FPS) fits standard workstation storage without downloading the multi-terabyte full corpus.
- **Explicit Trade-Off & Class-Mapping Strategy**:
  - MEVA's ground-truth KPF tracks support **`Person`**, **`Vehicle`** (collapsed `Car`/`Bus`/`Motorcycle`), and **`Bag`** (sparse ~0.15%, collapsed `Backpack`/`Handbag`).
  - Therefore, **v0.1 Experiment B** fine-tunes on MEVA using its verified supported taxonomy (`person`, `vehicle`, `bag`), while **`Car`, `Bus`, `Motorcycle`, `Backpack`, and `Handbag`** are preserved from the COCO-pretrained baseline (Experiment A) and slated for fine-grained CCTV + **Open Images V7 (CC BY 4.0 / CC BY 2.0)** augmentation in v0.2.
