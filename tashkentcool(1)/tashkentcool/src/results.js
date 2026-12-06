// Model and validation results produced by analysis/model.py and gee/tashkent_uhi_v2.js
// (5,000 sample points, 3 cloud-free Landsat 8/9 scenes: 2025-07-25, 2025-08-10, 2025-08-26).
export const SCENES = ['2025-07-25', '2025-08-10', '2025-08-26'];
export const GREEN_REF = 39.06;
export const CITY = { median: 46.53, hotMedian: 50.14, hotKm2: 45.5, hotShare: 10.4, areaKm2: 437.7 };
export const PERSIST = { ge2: 74.6, all3: 54.7 };
export const CORR = [
  { f: 'NDVI (vegetation)', r: -0.728 },
  { f: 'NDBI (built-up index)', r: 0.703 },
  { f: 'Tree cover % (WorldCover)', r: -0.443 },
  { f: 'Built surface % (GHSL)', r: 0.248 },
  { f: 'Distance to water', r: 0.085 },
];
export const SHAP = [
  { f: 'NDVI', v: 51.7 }, { f: 'Tree cover', v: 17.9 }, { f: 'NDBI', v: 11.8 },
  { f: 'Built surface', v: 9.7 }, { f: 'Distance to water', v: 8.8 },
];
export const MODEL = { olsR2: 0.553, rfR2: 0.628, rfR2Spatial: 0.524, mae: 1.67 };
export const NDVI_BINS = { low: 48.0, high: 39.06 };
