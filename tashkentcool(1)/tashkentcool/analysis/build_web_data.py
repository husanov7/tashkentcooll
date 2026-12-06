"""Build the web-map layers from the Google Earth Engine exports (all real data).

Inputs (exported by gee/tashkent_uhi_v2.js):
  ml_sample.csv              5,000 random 90 m points: LST, NDVI, NDBI, BUILT_pct, TREE_pct, WATER_m, hotspot
  district_stats.csv         per-district LST stats + hotspot area
  hotspot_persistence.tif    0-3 = number of summer-2025 scenes in which a pixel was a hotspot
  public/data/districts.geojson  12 district boundaries (OpenStreetMap, admin_level 6)

Run:  pip install pandas numpy rasterio shapely pillow
      python analysis/build_web_data.py            # uses the files in data/
"""
import json, sys
import numpy as np, pandas as pd, rasterio
from PIL import Image
from shapely.geometry import shape, Point, box, mapping

OUT = 'public/data/'
GREEN_REF = 39.06   # median LST (°C) of dense vegetation (NDVI > 0.5), computed in GEE section 4
CELL = 0.01         # ~1 km grid (0.01° lat ≈ 1.11 km, 0.01° lon ≈ 0.84 km at 41.3°N)

ml_path, ds_path, tif_path = (sys.argv[1:4] + [None] * 3)[:3]
ml_path = ml_path or 'data/ml_sample.csv'; ds_path = ds_path or 'data/district_stats_raw.csv'
tif_path = tif_path or 'data/hotspot_persistence.tif'

districts = json.load(open(OUT + 'districts.geojson'))
dshapes = [(f['properties']['district'], shape(f['geometry'])) for f in districts['features']]
def district_of(x, y):
    p = Point(x, y)
    for n, s in dshapes:
        if s.contains(p): return n
    return None

# ---------- 1. LST sample points (map layer + CSV export) ----------
d = pd.read_csv(ml_path)
d['lon'] = d['.geo'].apply(lambda s: json.loads(s)['coordinates'][0])
d['lat'] = d['.geo'].apply(lambda s: json.loads(s)['coordinates'][1])
d['district'] = [district_of(x, y) for x, y in zip(d.lon, d.lat)]
d = d[d.district.notna()].copy()
pts = {'type': 'FeatureCollection', 'features': [
    {'type': 'Feature', 'geometry': {'type': 'Point', 'coordinates': [round(r.lon, 5), round(r.lat, 5)]},
     'properties': {'LST': round(r.LST, 2), 'NDVI': round(r.NDVI, 3), 'hot': int(r.hotspot)}}
    for r in d.itertuples()]}
json.dump(pts, open(OUT + 'lst_points.geojson', 'w'), separators=(',', ':'))

# ---------- 2. Priority grid (~1 km) ----------
d['gx'] = np.floor(d.lon / CELL).astype(int); d['gy'] = np.floor(d.lat / CELL).astype(int)
g = d.groupby(['gx', 'gy']).agg(n=('LST', 'size'), LST=('LST', 'median'), NDVI=('NDVI', 'mean'),
                                 TREE=('TREE_pct', 'mean'), BUILT=('BUILT_pct', 'mean'),
                                 WATER_m=('WATER_m', 'median'), hot=('hotspot', 'mean'),
                                 district=('district', lambda s: s.mode().iat[0])).reset_index()
g = g[g.n >= 4]                                     # need >= 4 samples for a stable cell median
heat = ((g.LST - GREEN_REF) / 12).clip(0, 1)        # 12 °C above green reference = max heat
lowgreen = (1 - g.NDVI / 0.5).clip(0, 1)            # little vegetation -> more room to gain from trees
g['priority'] = (100 * (0.5 * heat + 0.3 * g.hot + 0.2 * lowgreen)).round(1)
g['anomaly'] = (g.LST - GREEN_REF).round(2)
def action(r):
    if r.NDVI < 0.15 and r.BUILT > 30: return 'Cool roofs on public buildings + street shade'
    if r.NDVI < 0.2: return 'Street trees + shade structures'
    if r.WATER_m < 500: return 'Green corridor along water'
    return 'Infill trees / protect existing green'
g['action'] = g.apply(action, axis=1)
g = g.sort_values('priority', ascending=False).reset_index(drop=True)
g['rank'] = g.index + 1
cells = {'type': 'FeatureCollection', 'features': []}
for r in g.itertuples():
    geom = box(r.gx * CELL, r.gy * CELL, (r.gx + 1) * CELL, (r.gy + 1) * CELL)
    cells['features'].append({'type': 'Feature', 'geometry': mapping(geom), 'properties': {
        'rank': r.rank, 'district': r.district, 'priority': r.priority, 'LST_median': round(r.LST, 2),
        'anomaly_vs_green': r.anomaly, 'NDVI': round(r.NDVI, 3), 'tree_pct': round(r.TREE, 1),
        'built_pct': round(r.BUILT, 1), 'hotspot_share': round(r.hot, 3), 'samples': int(r.n),
        'action': r.action}})
json.dump(cells, open(OUT + 'priority_cells.geojson', 'w'), separators=(',', ':'))
g.drop(columns=['gx', 'gy']).to_csv(OUT + 'priority_cells.csv', index=False)

# ---------- 3. District stats with corrected anomaly + priority ----------
ds = pd.read_csv(ds_path)
ds['anomaly_vs_green'] = (ds['median'] - GREEN_REF).round(2)
ndvi = d.groupby('district').NDVI.mean()
ds['NDVI_mean'] = ds.district.map(ndvi).round(3)
h = ((ds['median'] - GREEN_REF) / 12).clip(0, 1)
ds['priority'] = (100 * (0.5 * h + 0.3 * (ds.share_pct / ds.share_pct.max()) +
                         0.2 * (1 - ds.NDVI_mean / 0.5).clip(0, 1))).round(1)
ds = ds.drop(columns=['anomaly']).sort_values('priority', ascending=False)
ds['rank'] = range(1, len(ds) + 1)
for c in ['mean', 'median', 'p90', 'hot_km2', 'share_pct']: ds[c] = ds[c].round(2)
ds.to_csv(OUT + 'district_stats.csv', index=False)

# ---------- 4. Hotspot persistence raster -> transparent PNG overlay ----------
with rasterio.open(tif_path) as r:
    a = r.read(1); b = r.bounds
rgba = np.zeros(a.shape + (4,), np.uint8)
for v, col in {1: (254, 217, 118, 150), 2: (240, 110, 50, 200), 3: (180, 20, 30, 230)}.items():
    rgba[a == v] = col
Image.fromarray(rgba).save(OUT + 'persistence.png', optimize=True)
json.dump({'bounds': [[b.bottom, b.left], [b.top, b.right]],
           'pixels': {str(v): int((a == v).sum()) for v in (1, 2, 3)}},
          open(OUT + 'persistence_meta.json', 'w'))

# ---------- 5. Benchmark check (brief's expected hot / cool sites) ----------
# Approximate site centres; LST = median of sample points within 600 m.
SITES = [('Tashkent Airport apron', 'hot', 69.2812, 41.2579), ('Botanical Garden', 'cool', 69.3196, 41.3448),
         ('Alisher Navoi National Park', 'cool', 69.2400, 41.3001), ('Ecopark', 'cool', 69.2885, 41.3086)]
cos = np.cos(np.radians(41.3)); rows = []
for name, exp, x, y in SITES:
    dist = np.hypot((d.lon - x) * 111.32 * cos, (d.lat - y) * 110.57) * 1000
    near = d[dist < 600]
    if len(near): rows.append({'site': name, 'expected': exp, 'n': len(near), 'LST_median': round(near.LST.median(), 2),
                               'vs_city_median': round(near.LST.median() - d.LST.median(), 2),
                               'hotspot_share': round(near.hotspot.mean(), 2)})
bm = pd.DataFrame(rows); bm.to_csv(OUT + 'benchmark_check.csv', index=False)
print(bm.to_string(index=False)); print(ds[['rank', 'district', 'median', 'share_pct', 'anomaly_vs_green', 'priority']].to_string(index=False))
print('cells:', len(g)); print(g.head(10)[['rank', 'district', 'LST', 'hot', 'NDVI', 'priority', 'action']].to_string(index=False))
