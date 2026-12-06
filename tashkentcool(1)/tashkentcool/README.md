# TashkentCool — Urban Heat Islands of Tashkent

**Uzspace Hackathon 2026 · Challenge 3: Urban Heat Islands — An Urban Overheating Map**

**Team:** [TEAM NAME]

| Member | Role |
|---|---|
| [NAME] | Team lead, GEE pipeline (LST, cloud mask, hotspots), pitch |
| [NAME] | District boundaries, district statistics, validation |
| [NAME] | ML model (Random Forest + SHAP), priority ranking |
| [NAME] | Web dashboard (React + Leaflet), deployment |

**Live demo:** [VERCEL URL] · **MVP video:** [LINK]

---

## 1. What it does

> TashkentCool helps the **Tashkent city hokimiyat (landscaping & urban planning departments)** decide **where to plant trees, add shade and cool public roofs first**, using **Landsat 8/9 land surface temperature with QA_PIXEL cloud masking**. Results are verified with **hotspot persistence across 3 dates, spatial cross-validation, and benchmark sites**.

The interactive map shows:

1. **LST in °C** (cloud-masked, Landsat 8/9, summer 2025).
2. **Hotspots**, defined as LST > scene mean + 1σ. A hotspot is **persistent** if it is hot on ≥ 2 of 3 dates.
3. **District statistics**: mean, median and p90 LST, hotspot area (km²) and share (%), and the anomaly vs a green reference.
4. **Urban drivers of heat**: NDVI, NDBI, built surface, tree cover and distance to water, with correlation, regression and Random Forest + SHAP.
5. **Priority ranking** of 12 districts and 482 cells (~1 km), with a suggested type of intervention for each.
6. **Exportable results**: CSV and GeoJSON downloads in the dashboard.

## 2. Key results (summer 2025)

| Metric | Value |
|---|---|
| Persistent hotspot area | **45.5 km²** (10.4% of 437.7 km²) |
| Hottest district by hotspot share | **Sergeli**: 21.8% of its area, median 47.6 °C, p90 51.3 °C |
| Green reference (median LST where NDVI > 0.5) | **39.06 °C** |
| City median LST / median LST inside hotspots | 46.53 °C / 50.14 °C |
| Bare/sealed (NDVI < 0.1) vs dense vegetation (NDVI > 0.5) | 48.0 °C vs 39.1 °C (**≈ 9 °C**) |
| Strongest driver | NDVI: r = −0.73; 51.7% of the SHAP effect |
| Model accuracy | RF R² 0.63 (random CV), **0.52 (spatial-block CV)**, MAE **1.67 °C** |
| Hotspot stability | 74.6% of ever-hot pixels are hot on ≥ 2 dates; 54.7% on all 3 |

The full district table is in `public/data/district_stats.csv` and the cell ranking in `public/data/priority_cells.csv`.

## 3. Data sources

| Dataset | Use | Resolution | Dates | License |
|---|---|---|---|---|
| Landsat 8/9 Collection 2 Level-2 (`LANDSAT/LC08/C02/T1_L2`, `LC09`) | LST (ST_B10), NDVI, NDBI, QA_PIXEL | 30 m (thermal 100 m resampled) | 2025-07-25, 2025-08-10, 2025-08-26 | USGS, public domain |
| ESA WorldCover v200 | Tree share (class 10), water (class 80) | 10 m | 2021 | CC BY 4.0 |
| JRC GHSL GHS_BUILT_S (P2023A) | Built-up surface % | 100 m | 2025 | CC BY 4.0 |
| OpenStreetMap admin_level 6 | 12 district boundaries | vector | 2026 | ODbL |
| Esri World Imagery / CARTO | Basemaps only | — | — | Esri / CARTO terms |

Scenes were selected from June–August 2025 with < 10% cloud cover that fully cover the city. Processing was done in EPSG:32642 (UTM 42N) inside GEE; web layers use EPSG:4326.

## 4. Method

```
Landsat 8/9 L2 ──► QA_PIXEL mask (bits 1,3,4,5: dilated cloud, cloud, shadow, snow)
               ──► LST °C = ST_B10 × 0.00341802 + 149.0 − 273.15
               ──► NDVI = (B5−B4)/(B5+B4),  NDBI = (B6−B5)/(B6+B5)
               ──► per date: hotspot = LST > mean + 1σ (city)  ──► persistence 0–3
               ──► district stats (mean / median / p90 / hotspot km² & %)
               ──► 5,000 random 90 m points + factors ──► OLS, Random Forest, SHAP
               ──► priority = 50% heat anomaly + 30% hotspot share + 20% low vegetation
```

- **Why mean + 1σ per date?** It adapts to each date's overall temperature, so dates stay comparable. It is simple to audit. Persistence across ≥ 2 of 3 dates removes one-day noise.
- **Green reference.** This is the median LST of dense vegetation (NDVI > 0.5) across the city. It is computed from the data, so no manually placed park points are needed. Anomaly = LST − 39.06 °C.
- **Spatial-block cross-validation** (~6 km blocks, GroupKFold). Neighbouring points are correlated, so a random split would overstate accuracy. We report the stricter spatial number.
- **Priority score (0–100).**
  - heat = clip((LST − 39.06) / 12, 0, 1)
  - hotspot share = share of a cell's samples that are persistent hotspots
  - low vegetation = clip(1 − NDVI / 0.5, 0, 1)
  - The weights are transparent and can be changed by the city.
- **Suggested action** for each cell, based on simple rules:
  - very low NDVI and high built-up share → cool roofs on *public* buildings + street shade;
  - low NDVI → street trees + shade structures;
  - near water → green corridor along water;
  - otherwise → infill trees and protect existing green.

## 5. Validation

| Check | Result |
|---|---|
| Spatial-block CV (Random Forest) | R² 0.524, MAE 1.67 °C |
| Persistence | 74.6% of ever-hot pixels recur on ≥ 2 dates |
| Benchmark sites (600 m buffer around approximate centres; `benchmark_check.csv`) | Airport apron **+7.9 °C** vs city median (86% hotspot) · Botanical Garden **−8.6 °C** · Alisher Navoi National Park **−5.1 °C** · Ecopark **−4.5 °C** → 4/4 as expected |
| District pattern vs challenge brief | Sergeli, Yangihayot, Yashnabad and Bektemir (industrial south and south-east) rank highest; Mirzo Ulugbek and Chilanzar rank lowest |

## 6. Limitations (honest)

- **LST is surface temperature, not air temperature.** It is measured at Landsat overpass time (~10:30 local) and does not show night-time heat.
- The thermal band is natively **100 m**. Narrow streets and single roofs are blurred.
- The analysis uses **3 dates in one summer**. Multi-year data would make the persistence result stronger.
- Benchmark sites use **approximate coordinates** and 7–9 points each. They are indicative, not a full accuracy assessment.
- The mean + 1σ rule flags *relative* heat. Very large hot surfaces such as the airport and industrial zones dominate it.
- The priority score is a **decision aid**. It does not yet include population (the GHSL population layer is prepared in `gee/` section 9 but not yet in the dashboard), land ownership, or cost.
- Water distance has a weak correlation (r = 0.09) because rivers and canals in Tashkent are narrow at 30–100 m.

## 7. Repository structure

```
gee/tashkent_uhi_v2.js         Google Earth Engine script (sections 1–8): LST, hotspots, stats, factors, exports
analysis/model.py              Correlations, OLS, Random Forest + SHAP, spatial CV
analysis/build_web_data.py     Builds web layers, district ranking, priority cells, benchmark check
data/                          Raw GEE exports + district boundaries (inputs, reproducible)
public/data/                   Web layers (outputs): GeoJSON, CSV, PNG
src/                           React + Leaflet dashboard
```

## 8. How to run

**Dashboard** (requires Node.js 18+):

```bash
git clone [REPO URL] && cd tashkentcool
npm install
npm run dev          # open http://localhost:5173
```

**Reproduce the analysis** (requires Python 3.10+):

```bash
pip install -r requirements.txt
python analysis/model.py            # prints r, R², spatial CV, SHAP, green reference
python analysis/build_web_data.py   # regenerates everything in public/data/
```

**Reproduce the satellite processing** (free Google Earth Engine account):

1. Upload `data/tashkent_districts.geojson` as a table asset.
2. Open https://code.earthengine.google.com, paste `gee/tashkent_uhi_v2.js`, and set the asset path in section 1.
3. Click **Run**. The Console prints dates, cloud %, thresholds, stability, green reference, district table and correlations.
4. In **Tasks**, run `district_stats`, `hotspot_persistence` and `ml_sample`. Put the files in `data/` and re-run the Python steps.

To analyse another date range, change the `filterDate` values in section 2.

## 9. AI disclosure

We used **Claude (Anthropic)** as a coding assistant. Large parts of the code were drafted with AI help:
the GEE script, the Python analysis, the React dashboard, and this README text.

**Done by the team:**

- Chose the challenge, study area, datasets, dates and cloud threshold.
- Built the district boundaries from OSM, including the Yangihayot district, and uploaded them to GEE.
- Ran every GEE step ourselves, checked dates, cloud %, thresholds and map layers, and fixed errors.
- Decided the hotspot rule, the persistence rule, the green-reference definition and the priority weights.
- Checked results against the challenge brief's expected hot and cool sites, and documented the limitations.

Every number in this README comes from running the code in this repository on the GEE exports in `data/`.

## 10. Next steps (pilot)

1. Add GHSL population and night-time ECOSTRESS/MODIS LST, so priority reflects *people exposed*.
2. Review the Top-50 cells with the hokimiyat landscaping department and pick 3 pilot sites.
3. Re-run each summer to measure cooling after planting (before/after LST).
