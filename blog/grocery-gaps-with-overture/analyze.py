#!/usr/bin/env python3
"""Grocery-access gaps in Duval County, FL, from Overture Maps Places GeoParquet.

Downloads Overture Places (release 2026-12-16.0) for Duval County plus 10 km with
DuckDB over S3, downloads the Census files, picks full-service grocery stores,
removes duplicates and reviewed bad records, and measures the straight-line
distance from each census tract's 2020 population center to the nearest store.

Run:  python analyze.py            (needs duckdb, pandas, geopandas, shapely, pyproj)
Writes out/stores_result.csv, out/tracts_result.csv, out/sensitivity.csv.
"""
import os, io, zipfile, urllib.request
import numpy as np, pandas as pd, geopandas as gpd
from shapely.geometry import Point

RELEASE = '2026-12-16.0'
PLACES = f"read_parquet('s3://overturemaps-us-west-2/release/{RELEASE}/theme=places/type=place/*', hive_partitioning = 1)"
# Duval County bounds (TIGER/Line 2025) expanded by 10 km
BOX = (-82.1534, 30.0135, -81.2126, 30.6765)
M_PER_MI = 1609.344
DATA, OUT = 'data', 'out'
os.makedirs(DATA, exist_ok=True); os.makedirs(OUT, exist_ok=True)

def fetch(url, path):
    if not os.path.exists(path):
        print('downloading', url)
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=300) as r, open(path, 'wb') as f:
            f.write(r.read())
    return path

# ---------------------------------------------------------------- 1. downloads
import duckdb
places_csv = os.path.join(DATA, 'buffer10km_places.csv')
if not os.path.exists(places_csv):
    con = duckdb.connect()
    con.sql("INSTALL spatial; LOAD spatial; INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
    x0, y0, x1, y1 = BOX
    con.sql(f"""
      COPY (SELECT id, names."primary" AS name, brand.names."primary" AS brand, basic_category,
                   taxonomy."primary" AS tax_primary, taxonomy.hierarchy AS hierarchy,
                   taxonomy.alternates AS alternates, confidence, operating_status,
                   addresses[1].freeform AS addr, addresses[1].locality AS locality,
                   addresses[1].postcode AS postcode,
                   list_transform(sources, lambda s: s.dataset) AS datasets,
                   ST_X(geometry) AS lon, ST_Y(geometry) AS lat
            FROM {PLACES}
            WHERE bbox.xmin BETWEEN {x0} AND {x1} AND bbox.ymin BETWEEN {y0} AND {y1})
      TO '{places_csv}' (HEADER, DELIMITER ',')""")
CENSUS = 'https://www2.census.gov'
tracts_zip = fetch(f'{CENSUS}/geo/tiger/TIGER2025/TRACT/tl_2025_12_tract.zip', f'{DATA}/tl_2025_12_tract.zip')
county_zip = fetch(f'{CENSUS}/geo/tiger/TIGER2025/COUNTY/tl_2025_us_county.zip', f'{DATA}/tl_2025_us_county.zip')
ACS = f'{CENSUS}/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData'
pop_f = fetch(f'{ACS}/acsdt5y2024-b01003.dat', f'{DATA}/acs5_2024_b01003.dat')
veh_f = fetch(f'{ACS}/acsdt5y2024-b08201.dat', f'{DATA}/acs5_2024_b08201.dat')
inc_f = fetch(f'{ACS}/acsdt5y2024-b19013.dat', f'{DATA}/acs5_2024_b19013.dat')
cp_f = fetch(f'{CENSUS}/geo/docs/reference/cenpop2020/tract/CenPop2020_Mean_TR12.txt', f'{DATA}/CenPop2020_Mean_TR12.txt')

# ---------------------------------------------------------------- 2. geography
cty = gpd.read_file('zip://' + county_zip)
duval = cty[cty.GEOID == '12031'].to_crs(26917)
near = cty.to_crs(26917)
near = near[near.intersects(duval.buffer(15000).iloc[0])]

b = pd.read_csv(places_csv)
bp = gpd.GeoDataFrame(b, geometry=gpd.points_from_xy(b.lon, b.lat), crs=4326).to_crs(26917)
j = gpd.sjoin(bp, near[['GEOID', 'NAMELSAD', 'geometry']], how='left', predicate='within')
j = j[~j.index.duplicated()]
b['GEOID'] = j.GEOID.values
b['in_duval'] = (j.GEOID == '12031').values
b['in_buffer'] = bp.geometry.within(duval.buffer(10000).iloc[0]).values
b = b[b.in_buffer].copy()
b['nm'] = b['name'].fillna('')
n = b.nm.str.lower()
closed = b.operating_status.isin(['permanently_closed', 'temporarily_closed'])
print('places in Duval + 10 km:', len(b), '| inside Duval:', int(b.in_duval.sum()))

# ---------------------------------------------------------------- 3. pick stores
# Chain stores that sell a full line of groceries. The name must BE the chain,
# not a department, pharmacy, office, or pickup point inside it.
chain_rules = {
 'Publix':        r'^publix( super market( at .*)?)?$',
 'Winn-Dixie':    r'^winn-?dixie$',
 'Harveys / Fresco y Mas': r"^(harvey'?s|harveys supermarkets?|fresco y m[aá]s)$",
 "Rowe's":        r"^(rowe'?s( iga)?( supermarket)?|rowe'?s iii|iga)$",
 'ALDI':          r'^aldi$',
 'Walmart':       r'^(walmart|wal mart|walmart supercenter( jacksonville - omni dr)?|walmart neighborhood market)$',
 'Target':        r'^target$',
 'Save A Lot':    r'^save.?a.?lot$',
 'Whole Foods Market': r'^whole foods market$',
 "Trader Joe's":  r"^trader joe'?s$",
 'The Fresh Market': r'^the fresh market$',
 'Sprouts Farmers Market': r'^sprouts farmers market$',
 'Key Food':      r'^key food supermarket jacksonville$',
 'Warehouse club': r"^(costco|sam'?s club|bj'?s wholesale club)$",
 'Family Fare':   r'^family fare supermarket$',
}
store_cats = {'grocery_store', 'superstore', 'department_store', 'discount_store', 'warehouse_club_store',
              'wholesale_grocer', 'specialty_foods_store', 'international_grocery_store', 'supermarket'}
b['chain'] = None
for k, p in chain_rules.items():
    m = n.str.match(p) & b.tax_primary.isin(store_cats) & ~closed
    b.loc[m & b.chain.isna(), 'chain'] = k
b['family'] = b.chain.replace({'Harveys / Fresco y Mas': 'Winn-Dixie'})

# Independent supermarkets: the name says supermarket, the category is grocery.
indep = n.str.contains(r'supermarket|super market') & b.tax_primary.isin({'grocery_store', 'asian_grocery_store', 'international_grocery_store'}) \
        & ~closed & b.chain.isna() & ~n.str.contains(r'solutions|metal')
b.loc[indep, 'chain'] = 'Independent supermarket'
b.loc[indep, 'family'] = 'Independent supermarket'

# Proxies: the store record is missing from Overture, but a department or
# service record sits at the store's location.
proxies = {'b4d26828': 'Walmart',          # Walmart Grocery Pickup & Delivery, 10251 Shops Ln
           '692a4bdb': 'Warehouse club'}  # Sam's Club Floral, 6373 Youngerman Cir
for pid, ch in proxies.items():
    m = b.id.str.startswith(pid)
    b.loc[m, 'chain'] = ch; b.loc[m, 'family'] = ch
b['proxy'] = b.id.str[:8].isin(proxies)

cand = b[b.chain.notna()].copy()
print('candidate records:', len(cand), '| in Duval:', int(cand.in_duval.sum()))

# Records dropped after manual review (id prefix: reason)
drop = {
 'efa6bc6f': 'Save A Lot duplicate geocoded about 3.5 km north of its address, 5995 University Blvd S',
 '3e71e7b5': 'Save-A-Lot duplicate geocoded about 1.1 km east of its address, 6014 Merrill Rd',
 'cbd69c58': 'Walmart record at 9119 Merrill Rd, a strip center; confidence 0.63',
 '44e6817b': 'Wal Mart record at River City Marketplace, confidence 0.56, 2.5 km from the Walmart Supercenter',
 'e4073952': 'Your Cafe & Supermarket, confidence 0.38',
 'b2a34d14': 'Los Amigos Supermarket, confidence 0.27',
 '936c3f4f': 'Harveys at 49 Arlington Rd S, closed May 2026 (Jax Daily Record) but listed as open',
 'bfa01695': 'Harveys at 3000 Dunn Ave, listed closed (Yelp, March 2026); source record from 2016',
 '4e838cca': "BJ's at 4500 Directors Rd, the BJ's distribution center, not a retail club",
}
cand['drop_reason'] = cand.id.str[:8].map(drop)
keep = cand[cand.drop_reason.isna()].copy()

# Duplicates: same chain family within 300 m, or an independent within 100 m of any store.
g = gpd.GeoDataFrame(keep, geometry=gpd.points_from_xy(keep.lon, keep.lat), crs=4326).to_crs(26917).reset_index(drop=True)
par = list(range(len(g)))
def find(i):
    while par[i] != i:
        par[i] = par[par[i]]; i = par[i]
    return i
for i in range(len(g)):
    for k in range(i + 1, len(g)):
        dd = g.geometry[i].distance(g.geometry[k])
        if (dd <= 300 and g.family[i] == g.family[k]) or (dd <= 100 and 'Independent supermarket' in (g.family[i], g.family[k])):
            par[find(i)] = find(k)
g['store'] = [find(i) for i in range(len(g))]
print('kept records:', len(g), '| in Duval:', int(g.in_duval.sum()), '| stores:', g.store.nunique(),
      '| Duval stores:', g[g.in_duval].store.nunique(), '| outside stores:', g[~g.in_duval].store.nunique())
g.drop(columns='geometry').to_csv(f'{OUT}/stores_result.csv', index=False)

# ---------------------------------------------------------------- 4. tracts
tr = gpd.read_file('zip://' + tracts_zip)
tr = tr[tr.COUNTYFP == '031'].copy()
def acs(path, cols):
    a = pd.read_csv(path, sep='|', dtype={'GEO_ID': str})
    a['GEOID'] = a.GEO_ID.str[-11:]
    return a[['GEOID'] + list(cols)].rename(columns=cols)
tr = tr.merge(acs(pop_f, {'B01003_E001': 'pop'}), on='GEOID')
tr = tr.merge(acs(veh_f, {'B08201_E001': 'hh', 'B08201_E002': 'hh_noveh'}), on='GEOID')
tr = tr.merge(acs(inc_f, {'B19013_E001': 'med_income'}), on='GEOID')
cp = pd.read_csv(cp_f, dtype={'STATEFP': str, 'COUNTYFP': str, 'TRACTCE': str}, encoding='utf-8-sig')
cp['GEOID'] = cp.STATEFP + cp.COUNTYFP + cp.TRACTCE
tr = tr.merge(cp[['GEOID', 'LATITUDE', 'LONGITUDE']], on='GEOID')
tr['water_only'] = tr.ALAND == 0
pts = gpd.GeoDataFrame(tr[['GEOID']], geometry=[Point(xy) for xy in zip(tr.LONGITUDE, tr.LATITUDE)], crs=4269).to_crs(26917)
tr['px'] = pts.geometry.x.values; tr['py'] = pts.geometry.y.values
land = tr[~tr.water_only].copy()
P = land['pop'].sum()

def nearest(tracts, stores):
    sx = stores.geometry.x.values; sy = stores.geometry.y.values
    out = []
    for x, y in zip(tracts.px, tracts.py):
        dd = np.hypot(sx - x, sy - y)
        k = dd.argmin()
        out.append((dd[k] / M_PER_MI, stores.iloc[k]['name'], stores.iloc[k]['chain'], bool(stores.iloc[k]['in_duval'])))
    return pd.DataFrame(out, columns=['mi', 'near_name', 'near_chain', 'near_in_duval'], index=tracts.index)

res = nearest(land, g)
land = land.join(res.rename(columns={'mi': 'd'}))
land.drop(columns='geometry').to_csv(f'{OUT}/tracts_result.csv', index=False)

print(f'tracts: {len(land)} | population (ACS 2020-2024): {P:,}')
print('distance mi: median %.2f mean %.2f min %.2f max %.2f' % (land.d.median(), land.d.mean(), land.d.min(), land.d.max()))
for lo, hi in [(0, .5), (.5, 1), (1, 2), (2, 3), (3, 99)]:
    m = (land.d > lo) & (land.d <= hi)
    print(f'{lo}-{hi} mi: {m.sum()} tracts, {land["pop"][m].sum():,} people, {land["pop"][m].sum()/P*100:.1f}%')
for t in [1, 2, 3]:
    m = land.d > t
    nv = land.hh_noveh[m].sum() / land.hh[m].sum() * 100
    print(f'> {t} mi: {m.sum()} tracts, {land["pop"][m].sum():,} people, {land["pop"][m].sum()/P*100:.1f}%, no-vehicle households {nv:.1f}%')
cols = ['NAMELSAD', 'd', 'pop', 'near_name', 'near_in_duval', 'med_income']
print(land.sort_values('d', ascending=False)[cols].head(10).to_string(index=False))

# ---------------------------------------------------------------- 5. sensitivity
def as_stores(df):
    return gpd.GeoDataFrame(df.copy(), geometry=gpd.points_from_xy(df.lon, df.lat), crs=4326).to_crs(26917)
groc = ['grocery_store', 'superstore', 'international_grocery_store', 'asian_grocery_store',
        'organic_grocery_store', 'mexican_grocery_store', 'specialty_foods_store']
variants = {
 'A. taxonomy.primary = grocery_store, not closed (raw records)': b[(b.tax_primary == 'grocery_store') & ~closed],
 'B. A plus superstore': b[b.tax_primary.isin(['grocery_store', 'superstore']) & ~closed],
 'C. A, confidence >= 0.9': b[(b.tax_primary == 'grocery_store') & ~closed & (b.confidence >= 0.9)],
 'D. A, confidence >= 0.5': b[(b.tax_primary == 'grocery_store') & ~closed & (b.confidence >= 0.5)],
 'E. grocery-type categories incl. specialty/international/asian, not closed': b[b.tax_primary.isin(groc) & ~closed],
 'F. curated full-service stores (main result)': None,
}
rows = []
for label, v in variants.items():
    st = g if v is None else as_stores(v)
    mi = nearest(land, st).mi
    row = {'set': label, 'records': len(st), 'records_in_duval': int(st.in_duval.sum())}
    for t in [1, 2, 3]:
        row[f'pop_share_gt_{t}mi'] = round(land.loc[mi > t, 'pop'].sum() / P * 100, 1)
    row['median_tract_mi'] = round(mi.median(), 2)
    row['max_tract_mi'] = round(mi.max(), 2)
    rows.append(row)
sens = pd.DataFrame(rows)
sens.to_csv(f'{OUT}/sensitivity.csv', index=False)
print(sens.to_string(index=False))
