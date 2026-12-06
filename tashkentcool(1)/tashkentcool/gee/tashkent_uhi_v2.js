/**
 * TashkentCool - Urban Heat Islands of Tashkent (Uzspace Hackathon 2026, Challenge 3)
 * Google Earth Engine Code Editor script. Paste into https://code.earthengine.google.com and Run.
 * Requires the district asset (data/tashkent_districts.geojson uploaded as a table asset);
 * change the asset path in section 1 to your own.
 * Outputs (Tasks tab): district_stats.csv, hotspot_persistence.tif, ml_sample.csv
 */
// ===== 1. Districts (OSM admin_level 6, uploaded asset) =====
var districts = ee.FeatureCollection('projects/lofty-shine-478901-h2/assets/tashkent_districts');
var city = districts.geometry().dissolve();
Map.centerObject(city, 11);

// ===== 2. Cloud-masked LST, NDVI, NDBI (Landsat 8/9 C2 L2) =====
function prep(img) {
  var qa = img.select('QA_PIXEL');
  var clear = qa.bitwiseAnd(1 << 1).eq(0).and(qa.bitwiseAnd(1 << 3).eq(0))
    .and(qa.bitwiseAnd(1 << 4).eq(0)).and(qa.bitwiseAnd(1 << 5).eq(0));
  var lst = img.select('ST_B10').multiply(0.00341802).add(149.0).subtract(273.15).rename('LST');
  var sr = img.select(['SR_B4', 'SR_B5', 'SR_B6']).multiply(0.0000275).add(-0.2);
  var ndvi = sr.normalizedDifference(['SR_B5', 'SR_B4']).rename('NDVI');
  var ndbi = sr.normalizedDifference(['SR_B6', 'SR_B5']).rename('NDBI');
  return lst.addBands([ndvi, ndbi]).updateMask(clear).clip(city)
    .copyProperties(img, ['system:time_start', 'CLOUD_COVER', 'DATE_ACQUIRED']);
}

var scenes = ee.ImageCollection('LANDSAT/LC09/C02/T1_L2')
  .merge(ee.ImageCollection('LANDSAT/LC08/C02/T1_L2'))
  .filterDate('2025-06-01', '2025-08-31')
  .filter(ee.Filter.contains({leftField: '.geo', rightValue: city.bounds()}))
  .filter(ee.Filter.lt('CLOUD_COVER', 10))
  .sort('CLOUD_COVER')
  .limit(3)
  .map(prep);

print('Scene dates:', scenes.aggregate_array('DATE_ACQUIRED'));
print('Cloud cover %:', scenes.aggregate_array('CLOUD_COVER'));

// ===== 3. Hotspots: LST > scene mean + 1 sigma, per date; persistent if >= 2 of 3 =====
var hotCol = scenes.map(function (i) {
  var s = i.select('LST').reduceRegion({
    reducer: ee.Reducer.mean().combine(ee.Reducer.stdDev(), '', true),
    geometry: city, scale: 30, maxPixels: 1e10
  });
  var thr = ee.Number(s.get('LST_mean')).add(s.get('LST_stdDev'));
  return i.select('LST').gt(thr).rename('hot').set('threshold', thr);
});
print('Hotspot threshold per date (degC):', hotCol.aggregate_array('threshold'));

var persist = hotCol.sum().rename('hot_count');           // 0..3
var hotspot = persist.gte(2).rename('hotspot');           // persistent: hot on >= 2 of 3 dates
var lstMean = scenes.select('LST').mean().rename('LST');  // mean of the 3 dates

// Stability: share of ever-hot pixels that are hot on >= 2 dates
var stab = ee.Image.cat(persist.gte(1).rename('any'), hotspot.rename('stable'))
  .reduceRegion({reducer: ee.Reducer.sum(), geometry: city, scale: 30, maxPixels: 1e10});
print('Stability (%):', ee.Number(stab.get('stable')).divide(stab.get('any')).multiply(100));

// ===== 4. Green reference: median LST of dense vegetation (NDVI > 0.5) =====
var greenMask = scenes.select('NDVI').mean().gt(0.5);
var greenRef = ee.Number(lstMean.updateMask(greenMask).reduceRegion({
  reducer: ee.Reducer.median(), geometry: city, scale: 30, maxPixels: 1e10
}).get('LST'));
print('Green reference LST (degC):', greenRef);   // 39.06 for summer 2025
var green = ee.FeatureCollection([]);

// ===== 5. District statistics =====
var areaKm2 = ee.Image.pixelArea().divide(1e6);
var stats = lstMean.reduceRegions({
  collection: districts,
  reducer: ee.Reducer.mean()
    .combine(ee.Reducer.median(), '', true)
    .combine(ee.Reducer.percentile([90]), '', true),
  scale: 30
});
stats = hotspot.multiply(areaKm2).rename('hot_km2').reduceRegions({
  collection: stats, reducer: ee.Reducer.sum().setOutputs(['hot_km2']), scale: 30
});
stats = stats.map(function (f) {
  return f.set({
    share_pct: ee.Number(f.get('hot_km2')).divide(f.get('area_km2')).multiply(100),
    anomaly: ee.Number(f.get('mean')).subtract(greenRef)
  });
}).sort('share_pct', false);

print('Districts by hotspot share:',
  stats.select(['district', 'mean', 'median', 'p90', 'hot_km2', 'share_pct', 'anomaly'], null, false));

// ===== 6. Map layers =====
Map.addLayer(lstMean, {min: 30, max: 55, palette: ['313695', '74add1', 'ffffbf', 'f46d43', 'a50026']}, 'Mean LST (degC)');
Map.addLayer(hotspot.selfMask(), {palette: ['7f0000']}, 'Persistent hotspots');
Map.addLayer(districts.style({color: '222222', fillColor: '00000000', width: 1}), {}, 'Districts');

// ===== 7. Exports (Tasks -> RUN) =====
Export.table.toDrive({
  collection: stats, description: 'district_stats', fileFormat: 'CSV',
  selectors: ['district', 'dist_uz', 'mean', 'median', 'p90', 'hot_km2', 'area_km2', 'share_pct', 'anomaly']
});
Export.image.toDrive({
  image: persist.toByte(), description: 'hotspot_persistence',
  region: city.bounds(), scale: 30, maxPixels: 1e10
});
// ===== 8. Urban factors vs LST + ML sample export =====
var ndviMean = scenes.select('NDVI').mean().rename('NDVI');   // vegetation
var ndbiMean = scenes.select('NDBI').mean().rename('NDBI');   // built-up index

// Built-up surface share (%), GHSL 2025, 100 m
var built = ee.Image('JRC/GHSL/P2023A/GHS_BUILT_S/2025').select('built_surface')
  .divide(100).rename('BUILT_pct');

// ESA WorldCover: tree share and distance to water
var wc = ee.ImageCollection('ESA/WorldCover/v200').first();
var tree = wc.eq(10).reduceResolution({reducer: ee.Reducer.mean(), maxPixels: 1024})
  .reproject({crs: 'EPSG:32642', scale: 90}).multiply(100).rename('TREE_pct');
var waterDist = wc.eq(80).fastDistanceTransform(256).sqrt()
  .multiply(ee.Image.pixelArea().sqrt()).rename('WATER_m');

var factors = ee.Image.cat(lstMean, ndviMean, ndbiMean, built, tree, waterDist).clip(city);

// Pearson correlation of each factor with LST
['NDVI', 'NDBI', 'BUILT_pct', 'TREE_pct', 'WATER_m'].forEach(function (b) {
  var r = factors.select(['LST', b]).reduceRegion({
    reducer: ee.Reducer.pearsonsCorrelation(), geometry: city, scale: 90, maxPixels: 1e10
  });
  print('LST vs ' + b + ' (r):', r.get('correlation'));
});

// Sample for the ML model: 5000 points
var sample = factors.addBands(hotspot).sample({
  region: city, scale: 90, numPixels: 5000, seed: 42, geometries: true
});
Export.table.toDrive({collection: sample, description: 'ml_sample', fileFormat: 'CSV'});