"""Explainable ML: which urban factors drive surface temperature (LST) in Tashkent.

Input: ml_sample.csv exported from Google Earth Engine (gee/tashkent_uhi_v2.js, section 8):
5,000 random 90 m points inside the 12 districts with LST (mean of 3 summer 2025 scenes),
NDVI, NDBI, BUILT_pct (GHSL 2025), TREE_pct and WATER_m (ESA WorldCover).

Run:  pip install pandas scikit-learn shap
      python analysis/model.py            # uses data/ml_sample.csv
"""
import json
import sys

import numpy as np
import pandas as pd
import shap
from sklearn.ensemble import RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error
from sklearn.model_selection import GroupKFold, KFold, cross_val_predict, cross_val_score
from sklearn.preprocessing import StandardScaler

FACTORS = ['NDVI', 'NDBI', 'BUILT_pct', 'TREE_pct', 'WATER_m']

d = pd.read_csv(sys.argv[1] if len(sys.argv) > 1 else 'data/ml_sample.csv')
d['lon'] = d['.geo'].apply(lambda s: json.loads(s)['coordinates'][0])
d['lat'] = d['.geo'].apply(lambda s: json.loads(s)['coordinates'][1])
X, y = d[FACTORS].values, d['LST'].values

print('Pearson r with LST')
print(d[FACTORS].corrwith(d['LST']).round(3).to_string())

# Multiple linear regression on standardised factors (comparable coefficients)
xs = StandardScaler().fit_transform(X)
ols = LinearRegression().fit(xs, y)
print('\nLinear regression R2:', round(ols.score(xs, y), 3))
print('Standardised coefficients (°C per 1 SD):', dict(zip(FACTORS, ols.coef_.round(2))))

# Random Forest, evaluated with spatial block cross-validation (~6 km blocks)
# so the score is not inflated by neighbouring, near-identical pixels.
rf = RandomForestRegressor(n_estimators=300, min_samples_leaf=5, n_jobs=-1, random_state=42)
blocks = (np.floor((d.lon - 69.12) / 0.06) * 10 + np.floor((d.lat - 41.16) / 0.06)).astype(int)
r2_random = cross_val_score(rf, X, y, cv=KFold(5, shuffle=True, random_state=42), scoring='r2').mean()
r2_spatial = cross_val_score(rf, X, y, cv=GroupKFold(5), groups=blocks, scoring='r2').mean()
pred = cross_val_predict(rf, X, y, cv=GroupKFold(5), groups=blocks)
print(f'\nRandom Forest R2: random CV {r2_random:.3f}, spatial-block CV {r2_spatial:.3f}')
print(f'Spatial CV mean absolute error: {mean_absolute_error(y, pred):.2f} °C')

# SHAP: average contribution of each factor to the predicted LST
rf.fit(X, y)
idx = np.random.RandomState(0).choice(len(X), 1500, replace=False)
sv = shap.TreeExplainer(rf).shap_values(X[idx])
imp = np.abs(sv).mean(0)
print('\nMean |SHAP| (°C):', dict(zip(FACTORS, imp.round(2))))
print('Share of explained effect (%):', dict(zip(FACTORS, (imp / imp.sum() * 100).round(1))))

# Green reference: median LST where NDVI > 0.5 (dense vegetation)
green = d.loc[d.NDVI > 0.5, 'LST'].median()
print(f'\nGreen reference (NDVI > 0.5): {green:.2f} °C, city median {d.LST.median():.2f} °C, '
      f'persistent hotspots median {d.loc[d.hotspot == 1, "LST"].median():.2f} °C')
print(d.groupby(pd.cut(d.NDVI, [-1, 0.1, 0.2, 0.3, 0.4, 0.5, 1]), observed=True)['LST'].median().round(2).to_string())
