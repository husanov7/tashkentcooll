import React, { useEffect, useMemo, useState } from 'react';
import { MapContainer, TileLayer, GeoJSON, ImageOverlay, CircleMarker, Tooltip, useMap } from 'react-leaflet';
import { Layers, Flame, Thermometer, Map as MapIcon, Download, BarChart3, ShieldCheck, Info, Target } from 'lucide-react';
import { SCENES, GREEN_REF, CITY, PERSIST, CORR, SHAP, MODEL, NDVI_BINS } from './results.js';

const D = './data/';
const lstColor = (t) => {
  const stops = [[38, '#2c7bb6'], [42, '#abd9e9'], [45, '#ffffbf'], [48, '#fdae61'], [52, '#d7191c']];
  if (t <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) return stops[i][1];
  return stops[stops.length - 1][1];
};
const prioColor = (p) => (p >= 75 ? '#b2182b' : p >= 60 ? '#ef8a62' : p >= 45 ? '#fddbc7' : '#d1e5f0');
const shareColor = (s) => (s >= 15 ? '#99000d' : s >= 10 ? '#e34a33' : s >= 5 ? '#fc8d59' : s >= 3 ? '#fdcc8a' : '#fef0d9');

function parseCSV(t) {
  const [h, ...rows] = t.trim().split('\n');
  const keys = h.split(',');
  return rows.map((r) => Object.fromEntries(r.split(',').map((v, i) => [keys[i], isNaN(+v) ? v : +v])));
}

function Fly({ target }) {
  const map = useMap();
  useEffect(() => { if (target) map.flyToBounds(target, { duration: 0.8, maxZoom: 14 }); }, [target, map]);
  return null;
}

function Bar({ value, max, color }) {
  return <div className="bar"><span style={{ width: `${Math.min(100, (Math.abs(value) / max) * 100)}%`, background: color }} /></div>;
}

export default function App() {
  const [data, setData] = useState(null);
  const [base, setBase] = useState('sat');
  const [layers, setLayers] = useState({ districts: true, persist: true, hotspots: false, points: false, cells: false });
  const [tab, setTab] = useState('districts');
  const [fly, setFly] = useState(null);
  const [sel, setSel] = useState(null);

  useEffect(() => {
    Promise.all([
      fetch(D + 'districts.geojson').then((r) => r.json()),
      fetch(D + 'hotspots.geojson').then((r) => r.json()),
      fetch(D + 'lst_points.geojson').then((r) => r.json()),
      fetch(D + 'priority_cells.geojson').then((r) => r.json()),
      fetch(D + 'district_stats.csv').then((r) => r.text()).then(parseCSV),
      fetch(D + 'benchmark_check.csv').then((r) => r.text()).then(parseCSV),
      fetch(D + 'persistence_meta.json').then((r) => r.json()),
    ]).then(([districts, hotspots, points, cells, stats, bench, pmeta]) =>
      setData({ districts, hotspots, points, cells, stats, bench, pmeta }));
  }, []);

  const statsBy = useMemo(() => Object.fromEntries((data?.stats ?? []).map((s) => [s.district, s])), [data]);
  const toggle = (k) => setLayers((l) => ({ ...l, [k]: !l[k] }));

  const zoomTo = (geom) => {
    const c = geom.type === 'Polygon' ? geom.coordinates[0] : geom.coordinates.flat(2);
    const lats = c.map((p) => p[1]); const lons = c.map((p) => p[0]);
    setFly([[Math.min(...lats), Math.min(...lons)], [Math.max(...lats), Math.max(...lons)]]);
  };

  if (!data) return <div className="loading"><Thermometer /> Loading Landsat results…</div>;

  const topCells = data.cells.features.slice(0, 15);

  return (
    <div className="app">
      <header>
        <div className="brand"><Thermometer size={22} /><div><b>TashkentCool</b><small>Urban heat islands of Tashkent · Landsat 8/9 LST · summer 2025</small></div></div>
        <div className="kpis">
          <div><b>{CITY.hotKm2} km²</b><small>persistent hotspot ({CITY.hotShare}% of city)</small></div>
          <div><b>{(CITY.median - GREEN_REF).toFixed(1)} °C</b><small>city median vs green reference</small></div>
          <div><b>{PERSIST.ge2}%</b><small>hot pixels recur on ≥2 of 3 dates</small></div>
          <div><b>R² {MODEL.rfR2Spatial}</b><small>spatial-CV, MAE {MODEL.mae} °C</small></div>
        </div>
      </header>

      <main>
        <aside className="left">
          <h4><Layers size={15} /> Layers</h4>
          {[
            ['districts', 'District hotspot share (choropleth)'],
            ['persist', 'Hotspot persistence (1–3 dates)'],
            ['hotspots', 'Persistent hotspots (≥2 dates, vector)'],
            ['points', 'LST °C sample points (90 m)'],
            ['cells', 'Priority cells (~1 km)'],
          ].map(([k, label]) => (
            <label key={k} className="chk"><input type="checkbox" checked={layers[k]} onChange={() => toggle(k)} />{label}</label>
          ))}
          <h4><MapIcon size={15} /> Basemap</h4>
          <div className="seg">
            <button className={base === 'sat' ? 'on' : ''} onClick={() => setBase('sat')}>Satellite</button>
            <button className={base === 'map' ? 'on' : ''} onClick={() => setBase('map')}>Streets</button>
          </div>

          <h4>Legend</h4>
          {layers.persist && <div className="lg"><span>Persistence</span>
            <i style={{ background: '#fed976' }} />1 <i style={{ background: '#f06e32' }} />2 <i style={{ background: '#b4141e' }} />3 dates</div>}
          {layers.districts && <div className="lg"><span>Hotspot share</span>
            {[['<3', '#fef0d9'], ['3', '#fdcc8a'], ['5', '#fc8d59'], ['10', '#e34a33'], ['15%+', '#99000d']].map(([t, c]) => <React.Fragment key={t}><i style={{ background: c }} />{t} </React.Fragment>)}</div>}
          {layers.points && <div className="lg"><span>LST °C</span>
            {[[38, '≤38'], [42, '42'], [45, '45'], [48, '48'], [53, '52+']].map(([v, t]) => <React.Fragment key={t}><i style={{ background: lstColor(v) }} />{t} </React.Fragment>)}</div>}
          {layers.cells && <div className="lg"><span>Priority</span>
            {[[30, '<45'], [50, '45'], [65, '60'], [80, '75+']].map(([v, t]) => <React.Fragment key={t}><i style={{ background: prioColor(v) }} />{t} </React.Fragment>)}</div>}

          <h4><Download size={15} /> Export results</h4>
          <div className="dl">
            {['district_stats.csv', 'priority_cells.csv', 'priority_cells.geojson', 'hotspots.geojson', 'districts.geojson', 'benchmark_check.csv'].map((f) => (
              <a key={f} href={D + f} download>{f}</a>
            ))}
          </div>
          <p className="src">Sources: USGS Landsat 8/9 C2 L2 (ST_B10, QA_PIXEL), {SCENES.join(', ')}; ESA WorldCover 2021; JRC GHSL 2025; OSM boundaries (ODbL). CRS EPSG:4326 (analysis EPSG:32642).</p>
        </aside>

        <section className="map">
          <MapContainer center={[41.3, 69.27]} zoom={11} minZoom={10} maxZoom={17} style={{ height: '100%', width: '100%' }}>
            {base === 'sat'
              ? <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}" attribution="Esri World Imagery" />
              : <TileLayer url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png" attribution="© OpenStreetMap © CARTO" />}
            {layers.districts && <GeoJSON key="d" data={data.districts}
              style={(f) => ({ color: '#fff', weight: 1.5, fillColor: shareColor(statsBy[f.properties.district]?.share_pct ?? 0), fillOpacity: 0.35 })}
              onEachFeature={(f, l) => {
                const s = statsBy[f.properties.district];
                l.bindTooltip(`<b>${f.properties.district}</b><br/>Median LST ${s?.median} °C · p90 ${s?.p90} °C<br/>Hotspot ${s?.hot_km2} km² (${s?.share_pct}%)<br/>+${s?.anomaly_vs_green} °C vs green ref · priority #${s?.rank}`, { sticky: true });
                l.on('click', () => { setSel(f.properties.district); setTab('districts'); });
              }} />}
            {layers.persist && <ImageOverlay url={D + 'persistence.png'} bounds={data.pmeta.bounds} opacity={0.85} />}
            {layers.hotspots && <GeoJSON key="h" data={data.hotspots} style={{ color: '#ff3b30', weight: 1, fillOpacity: 0.45 }} />}
            {layers.cells && <GeoJSON key="c" data={data.cells}
              style={(f) => ({ color: '#333', weight: 0.4, fillColor: prioColor(f.properties.priority), fillOpacity: 0.65 })}
              onEachFeature={(f, l) => {
                const p = f.properties;
                l.bindTooltip(`<b>#${p.rank} · ${p.district}</b><br/>Priority ${p.priority}/100<br/>LST ${p.LST_median} °C (+${p.anomaly_vs_green} vs green)<br/>NDVI ${p.NDVI} · trees ${p.tree_pct}% · built ${p.built_pct}%<br/>Hotspot share ${(p.hotspot_share * 100).toFixed(0)}%<br/><i>${p.action}</i>`, { sticky: true });
              }} />}
            {layers.points && data.points.features.map((f, i) => (
              <CircleMarker key={i} center={[f.geometry.coordinates[1], f.geometry.coordinates[0]]} radius={2.5}
                pathOptions={{ stroke: false, fillColor: lstColor(f.properties.LST), fillOpacity: 0.9 }}>
                <Tooltip>{f.properties.LST} °C · NDVI {f.properties.NDVI}</Tooltip>
              </CircleMarker>
            ))}
            <Fly target={fly} />
          </MapContainer>
        </section>

        <aside className="right">
          <nav>
            {[['districts', 'Districts', BarChart3], ['priority', 'Priority', Target], ['drivers', 'Drivers', Flame], ['valid', 'Validation', ShieldCheck], ['method', 'Method', Info]].map(([k, l, I]) => (
              <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}><I size={14} />{l}</button>
            ))}
          </nav>

          {tab === 'districts' && <div className="pane">
            <p className="hint">12 districts ranked by priority = 50% heat vs green reference + 30% hotspot share + 20% lack of vegetation. Click a row to zoom.</p>
            <table>
              <thead><tr><th>#</th><th>District</th><th>Median °C</th><th>p90 °C</th><th>Hot km² (%)</th><th>Prio</th></tr></thead>
              <tbody>{data.stats.map((s) => (
                <tr key={s.district} className={sel === s.district ? 'sel' : ''} onClick={() => {
                  setSel(s.district);
                  const f = data.districts.features.find((x) => x.properties.district === s.district);
                  if (f) zoomTo(f.geometry);
                }}>
                  <td>{s.rank}</td><td>{s.district}</td><td>{s.median.toFixed(1)}</td><td>{s.p90.toFixed(1)}</td>
                  <td>{s.hot_km2.toFixed(1)} ({s.share_pct.toFixed(1)}%)</td><td><b>{s.priority}</b></td>
                </tr>))}</tbody>
            </table>
          </div>}

          {tab === 'priority' && <div className="pane">
            <p className="hint">Top-15 ~1 km cells for cooling interventions (482 cells, ≥4 Landsat samples each). Click to zoom.</p>
            {topCells.map((f) => {
              const p = f.properties;
              return <div key={p.rank} className="cell" onClick={() => { setLayers((l) => ({ ...l, cells: true })); zoomTo(f.geometry); }}>
                <div className="r">#{p.rank}</div>
                <div><b>{p.district}</b> · {p.LST_median} °C <span className="muted">(+{p.anomaly_vs_green})</span><br />
                  <small>NDVI {p.NDVI} · hot {(p.hotspot_share * 100).toFixed(0)}% · {p.action}</small></div>
                <div className="p" style={{ background: prioColor(p.priority) }}>{p.priority}</div>
              </div>;
            })}
          </div>}

          {tab === 'drivers' && <div className="pane">
            <h5>Pearson r with LST (n = 5,000 points)</h5>
            {CORR.map((c) => <div key={c.f} className="row"><span>{c.f}</span><Bar value={c.r} max={1} color={c.r < 0 ? '#2c7bb6' : '#d7191c'} /><b>{c.r > 0 ? '+' : ''}{c.r}</b></div>)}
            <h5>Random Forest + SHAP: share of explained effect</h5>
            {SHAP.map((c) => <div key={c.f} className="row"><span>{c.f}</span><Bar value={c.v} max={60} color="#5e8d4f" /><b>{c.v}%</b></div>)}
            <div className="note">Bare/sealed surfaces (NDVI &lt; 0.1) median <b>{NDVI_BINS.low} °C</b> vs dense vegetation (NDVI &gt; 0.5) <b>{NDVI_BINS.high} °C</b> — about <b>9 °C</b> difference. Vegetation is the strongest lever the city controls.</div>
          </div>}

          {tab === 'valid' && <div className="pane">
            <h5>Model accuracy</h5>
            <div className="row"><span>Linear regression R²</span><b>{MODEL.olsR2}</b></div>
            <div className="row"><span>Random Forest R² (random CV)</span><b>{MODEL.rfR2}</b></div>
            <div className="row"><span>Random Forest R² (spatial-block CV, ~6 km)</span><b>{MODEL.rfR2Spatial}</b></div>
            <div className="row"><span>MAE (spatial CV)</span><b>{MODEL.mae} °C</b></div>
            <h5>Hotspot stability across 3 dates</h5>
            <div className="row"><span>Ever-hot pixels hot on ≥2 dates</span><b>{PERSIST.ge2}%</b></div>
            <div className="row"><span>Hot on all 3 dates</span><b>{PERSIST.all3}%</b></div>
            <h5>Benchmark check (brief's expected hot/cool sites, 600 m buffer)</h5>
            <table><thead><tr><th>Site</th><th>Expected</th><th>LST °C</th><th>vs city</th><th>Hot</th></tr></thead>
              <tbody>{data.bench.map((b) => <tr key={b.site}><td>{b.site}</td><td>{b.expected}</td><td>{b.LST_median}</td>
                <td style={{ color: b.vs_city_median > 0 ? '#c0392b' : '#2c7bb6' }}>{b.vs_city_median > 0 ? '+' : ''}{b.vs_city_median}</td>
                <td>{Math.round(b.hotspot_share * 100)}%</td></tr>)}</tbody></table>
            <div className="note">4 / 4 sites behave as expected. Small sample (7–9 points per site) — indicative, not a full accuracy assessment.</div>
          </div>}

          {tab === 'method' && <div className="pane method">
            <ol>
              <li><b>LST:</b> Landsat 8/9 C2 L2 ST_B10 × 0.00341802 + 149 − 273.15 (°C, surface not air temperature).</li>
              <li><b>Clouds:</b> QA_PIXEL bits 1, 3, 4, 5 masked; 3 scenes with &lt;10% cloud, Jun–Aug 2025.</li>
              <li><b>Hotspot rule:</b> pixel LST &gt; scene mean + 1σ; persistent if hot on ≥2 of 3 dates.</li>
              <li><b>Green reference:</b> median LST where NDVI &gt; 0.5 = {GREEN_REF} °C.</li>
              <li><b>Factors:</b> NDVI, NDBI, GHSL built surface, WorldCover trees, distance to water.</li>
              <li><b>Model:</b> OLS + Random Forest, SHAP; spatial-block cross-validation.</li>
              <li><b>Priority:</b> 50% heat anomaly + 30% hotspot share + 20% low vegetation.</li>
            </ol>
            <h5>Limitations</h5>
            <ul>
              <li>LST is surface temperature at ~10:30 local time, not air temperature or night heat.</li>
              <li>Landsat thermal is 100 m resampled to 30 m — small streets/roofs are blurred.</li>
              <li>3 summer dates of one year; more years would strengthen persistence.</li>
              <li>Priority does not yet include population (GHSL export in progress) and is a decision aid, not a plan.</li>
            </ul>
          </div>}
        </aside>
      </main>
    </div>
  );
}
