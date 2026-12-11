# Veylance Vision v0.1 — Open Images V7 Ingestion, Licensing & Pilot Subset Specification

## 1. Implemented Pipeline Modules
- Ingestion & completeness engine: [openimages.py](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/data/ingestion/openimages.py)
- Configuration: [openimages.yaml](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/configs/openimages.yaml)
- Taxonomy mapping: [openimages_class_mapping.yaml](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/configs/openimages_class_mapping.yaml)
- Pilot manifest & subset audit: [openimages_manifest.yaml](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/configs/openimages_manifest.yaml), [openimages_subset_report.json](file:///c:/Users/NIRMAL%20BAFNA/Veylance/ml/configs/openimages_subset_report.json)

---

## 2. Official Open Images V7 Endpoints
- Boxable descriptions (`12 KB`): `https://storage.googleapis.com/openimages/v7/oidv7-class-descriptions-boxable.csv`
- Hierarchy tree (`86 KB`): `https://storage.googleapis.com/openimages/2018_04/bbox_labels_600_hierarchy.json`
- Human image-level verification: `oidv7-train-annotations-human-imagelabels.csv` (`2.74 GB`), `oidv7-val-annotations-human-imagelabels.csv` (`28.4 MB`), `oidv7-test-annotations-human-imagelabels.csv` (`93.6 MB`)
- Bounding boxes: `oidv6-train-annotations-bbox.csv` (`2.26 GB`), `validation-annotations-bbox.csv` (`25.1 MB`), `test-annotations-bbox.csv` (`77.5 MB`)
- Image metadata & attribution: `train-images-boxable-with-rotation.csv` (`638 MB`), `validation-images-with-rotation.csv` (`15.2 MB`), `test-images-with-rotation.csv` (`45.2 MB`)

---

## 3. Licensing & Attribution Policy
Open Images separates annotation rights from individual photograph rights:
- **Annotations (CSVs / boxes)**: Licensed by Google under **`CC BY 4.0`**.
- **Individual Images**: Verified row-by-row via `License`, `OriginalURL`, `OriginalLandingURL`, `Author`, and `AuthorProfileURL`.
- Our audit confirmed **`41,620 / 41,620` (`100%`)** of official `validation` images and **`125,436 / 125,436` (`100%`)** of `test` images carry `https://creativecommons.org/licenses/by/2.0/` (`CC BY 2.0`) with `missing_author = 0`. Any image with missing author attribution, missing `OriginalURL`, or non-permissive license URL is rejected automatically by `OpenImagesImageLicenseRecord.has_verifiable_rights()`.
- **Redistribution guard**: Image binaries are downloaded exclusively inside Kaggle runtime storage (`/kaggle/working/`) and are never committed or redistributed without their accompanying attribution manifest.

---

## 4. Empirical Class Counts & Pilot Subset Budgets
Full validation audit (`15,571` images containing at least 1 core box across `41,620` total val images):
- Raw boxes before hierarchy deduplication: `Person: 34,730`, `Car: 10,156`, `Motorcycle: 232`, `Bus: 103`, `Handbag: 92`, `Backpack: 32`.
- Box attribute flags across that slice: `IsOccluded: 21,596`, `IsTruncated: 14,175`, `IsGroupOf: 3,805`, `IsDepiction: 2,811`, `IsInside: 214`.

**Capped `validation` pilot subset (`max_images = 500`, rare-class-first balanced selection)**:
- Selected images: `500` -> `Person`: `368` imgs (`1,296` boxes), `Car`: `264` imgs (`570` boxes), `Motorcycle`: `127` imgs (`202` boxes), `Bus`: `82` imgs (`103` boxes — 100% of val Bus images).

**Estimated Pilot Storage (Images Only, Kaggle Storage)**:
- Train (`<= 3,000` images): `~900–2,100 MB` (`~300 MB` using `Thumbnail300KURL`).
- Validation (`<= 500` images) + Test (`<= 500` images): `~150–350 MB` each.
- Train CSV streaming stays inside Kaggle environment (`~5.6 GB` full train CSVs are never stored on the local developer PC).
