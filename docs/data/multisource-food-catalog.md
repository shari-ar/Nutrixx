# Multi-source food catalog

| Field         | Value                             |
| ------------- | --------------------------------- |
| Status        | Catalog integration specification |
| Owner         | Nutrixx Data                      |
| Last reviewed | 2026-10-25                        |

## Source order and numeric lineage

The catalog integrates USDA FoodData Central, the Canadian Nutrient File,
the Australian Food Composition Database, the United Kingdom's CoFID, and
France's Ciqual. Nutrixx-reviewed claims enter through the reference proposal,
review, replay, and publication workflow. Each known numeric observation
carries its own source ID, source record ID, source nutrient identity,
provider, dataset, release, and retrieval time. Ciqual observations also
retain the native confidence code and a reference to the underlying cited
source. The food-detail view displays that observation-level origin.

The merge keeps each known USDA food-component value. A Canadian value fills a gap when the CNF USDA NDB crosswalk identifies one matching USDA food, or when a reviewed identity group identifies the same food. An Australian value fills a gap when an AFCD record explicitly cites one FDC ID and is marked as borrowed, or when a reviewed identity group identifies the same food. Exact normalized food descriptions converge automatically across every current and future provider. Preparation state, edible part, and other identity-bearing description terms preserve distinct foods.

The source policy file declares USDA, CNF, AFCD, CoFID, and Ciqual in priority order. Every future external provider enters that data-driven order, while Nutrixx curated fallback always remains last. The canonical food ID derives from the normalized food identity signature rather than any provider record ID, so source addition, removal, or reordering preserves the user-visible food identity. Each lower-priority source supplies a compatible component when higher-priority sources leave that component open. Every selected value retains its own source record, nutrient code, and citation.

## Reviewed food identities

`scripts/food-identity-links.json` records reviewed food-form groups, the external-source order, and pending identity decisions using native record IDs and exact source descriptions. Exact identity signatures merge automatically, and reviewed groups cover evidence-backed equivalents with aligned descriptions. Ambiguous records stay outside the candidate catalog and appear in the dedicated Food Identity Review page in the Data Quality Radar. This list remains nonblocking: catalog publication continues, the active catalog stays available, and an agent can supply the next deterministic identity decision. The same mechanism applies as providers and releases change.

CoFID foods use reviewed identity links where available; the remaining source records have independent identities. The integration maps 54 source columns with exact component and unit meanings. CoFID values marked `Tr` or `N` remain unquantified; numeric zeroes retain their published value. The 31 alcoholic-beverage rows use a per-100-ml basis and remain outside the per-100-g catalog. The source workbook reuses code `13-669` for two distinct foods; the source row number disambiguates their identities. The source's available-carbohydrate, retinol-equivalent, total-vitamin-E, and vitamin-K1 columns remain separate from broader Nutrixx components with different meanings.

Ciqual foods use reviewed identity links where available; the remaining source records retain identities keyed by their official food codes. The integration maps 48 source constituents with compatible definitions and units. Published numeric zeroes remain measured values. Missing values, traces, and bounded values remain unquantified. The official XML provides a native A–D confidence code and an underlying citation code per constituent; the catalog stores each distinct citation once and links applicable observations to it. Ciqual available carbohydrate, retinol equivalents, and vitamin K fractions remain distinct from the broader registry concepts. The native DFE folate constituent maps to Nutrixx DFE folate.

CNF assumed-zero and low-confidence source codes are excluded from this integration. AFCD zero values are excluded because the published profiles mix measured and imputed zeros with a shared representation. An explicit known zero from reviewed Nutrixx evidence remains supported by the reference proposal contract. AFCD kilojoules are converted to kilocalories using `1 kcal = 4.184 kJ`; compatible mass units are converted explicitly. Unknown values remain unknown wherever the sources supply no usable observation.

## Coverage comparison

Measure known food-component pairs against the recognized component registry.
Keep the original USDA cohort and component set fixed to compare gap filling,
and report whole-catalog coverage separately to include newly added foods.
Record counts, coverage, and identity reconciliation results in the report
for the measured release. The internal Data Quality Radar exposes composition
gaps and a separate, nonblocking Food Identity Review list.

## Reproduction and delivery

The source material comes from the [USDA FoodData Central downloads](https://fdc.nal.usda.gov/download-datasets/), [Canadian Nutrient File open data](https://open.canada.ca/data/en/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109), [AFCD Release 3 data files](https://www.foodstandards.gov.au/science-data/food-nutrient-databases/afcd/data-files), the [CoFID 2021 workbook and guide](https://www.gov.uk/government/publications/composition-of-foods-integrated-dataset-cofid), and the [official Ciqual 2025 workbook and XML files](https://zenodo.org/records/17550133). Cite the fifth dataset as “Anses. 2025. Ciqual French food composition table.” The integration report in the ignored reference workbench records input SHA-256 hashes, source-specific exclusions, component coverage, and the released artifact SHA-256. `scripts/extract-afcd-release.py`, `scripts/extract-cofid-2021.py`, and `scripts/extract-ciqual-2025.py` extract keyed source rows; `scripts/build-multisource-food-catalog.mjs` merges and audits the sources. `packages/food-knowledge/verify-food-catalog-release.mjs` verifies the compressed artifact against its receipt.

The active-catalog descriptor pins the release ID, compressed byte length, SHA-256 digest, and delivery URLs. DevContainer preparation downloads and verifies the published artifact and receipt. The documentation deployment copies the same verified release into the site's `/catalog/` path for same-origin browser installation. Generated source files and releases remain outside Git history.

## Catalog V2 browser installation

The release process derives extensionless static packages from the verified
release archive. GitHub Pages and DevContainer preparation generate the same
packages. The Web descriptor pins the SHA-256 of the package manifest.
The manifest identifies the source archive and records the SHA-256 and exact
compressed and expanded size of every part. Each independently compressed
part contains complete food revisions, their portions, observations, and
referenced sources. Each expanded part is at most 4 MiB.

Before downloading, the browser removes the previous offline catalog and its
derived caches. Meals, recipes, and profile data remain in local storage.

## Food and recipe photos

Photos are optional presentation data. A food can stand on its own without a
recipe, and each recipe version can have its own photo. A published recipe's
output food uses the photo of that exact recipe version.

The web [photo registry](../../apps/web/lib/food-photos.ts) matches catalog
photos by exact food release, ID, and revision or by recipe ID and version.
Each entry supplies separate same-origin static paths for the thumbnail and
detail image, a source credit, a license, and an illustrative flag when
applicable. Catalog content and planning work without these assets; the app
shows a placeholder when a photo is unavailable. Catalog photos can ship in a
separate offline package in a later release.

Users can attach, replace, or remove a photo when saving a custom food or
recipe. The browser accepts JPEG, PNG, and WebP files up to 8 MB and re-encodes
them as compact JPEGs at up to 640 pixels on the longest side. The bounded
JPEG payload is saved with the published version, so replacement or removal
applies to the new version while the prior version remains intact. See
[local portability](local-portability.md) for backup behavior.
A worker fetches, verifies, decompresses, and stores each part in IndexedDB
before fetching the next part. A retry resumes the same manifest from the
last committed part. The replacement becomes available after the last part
commits. An interrupted replacement leaves the catalog unavailable until
installation finishes. HTTP failures stop the installation.

[Package builder](https://github.com/shari-ar/Nutrixx/blob/main/scripts/build-catalog-v2.mjs) · [Browser implementation](https://github.com/shari-ar/Nutrixx/blob/main/apps/web/lib/README.md)
