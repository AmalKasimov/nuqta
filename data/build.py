import pandas as pd, numpy as np, pyarrow.parquet as pq, json, shapely
from shapely import wkb
from shapely.geometry import Point, box, mapping
import sys
OUT = sys.argv[1]

# ---------- districts ----------
cty = pq.read_table('counties.parquet').to_pandas()
cty = cty[cty.region == 'UZ-TK'].copy()
cty['geom'] = cty.geometry.apply(lambda g: wkb.loads(g))
key = {
 'Bektemir Tumani':'Bektemir','Chilonzor Tumani':'Chilonzor','Mirobod Tumani':'Mirobod',
 'Mirzo Ulug‘bek Tumani':'Mirzo Ulugbek','Olmazor Tumani':'Olmazor','Sergeli tumani':'Sergeli',
 'Shayhontohur Tumani':'Shayhontohur','Uchtepa Tumani':'Uchtepa','Yakkasaroy Tumani':'Yakkasaroy',
 'Yashnobod Tumani':'Yashnobod','Yunusobod Tumani':'Yunusobod','Yangi hayot Tumani':'Yangihayot',
 'Yangi Toshkent Tumani':'Yangi Toshkent'}
cty['district'] = cty.name.map(key)

# district stats (sources in README)
pop = {'Uchtepa':303.3,'Bektemir':70.4,'Yunusobod':391.1,'Mirzo Ulugbek':340.9,'Mirobod':156.1,'Shayhontohur':372.7,
       'Olmazor':416.8,'Sergeli':177.7,'Yakkasaroy':143.8,'Yashnobod':315.8,'Yangihayot':198.4,'Chilonzor':277.0}
# siat 2157 active trade entities 2025, 2026
trade = {'Bektemir':(1086,1258),'Mirobod':(2216,2430),'Mirzo Ulugbek':(3063,3469),'Sergeli':(2130,2458),'Olmazor':(3238,3558),
 'Uchtepa':(3072,3314),'Chilonzor':(3825,4223),'Shayhontohur':(2614,2956),'Yunusobod':(3126,3533),'Yakkasaroy':(2397,2680),
 'Yashnobod':(2834,3326),'Yangihayot':(1148,1676)}
# siat 2166 new trade entities 2025
newtrade = {'Uchtepa':527,'Bektemir':245,'Yunusobod':703,'Mirzo Ulugbek':605,'Mirobod':428,'Shayhontohur':553,'Olmazor':635,
 'Sergeli':507,'Yakkasaroy':497,'Yashnobod':755,'Yangihayot':591,'Chilonzor':729}
# siat 264 new small businesses 2025
newsb = {'Uchtepa':1234,'Bektemir':520,'Yunusobod':2180,'Mirzo Ulugbek':1992,'Mirobod':1368,'Shayhontohur':1635,'Olmazor':1556,
 'Sergeli':1256,'Yakkasaroy':1696,'Yashnobod':1931,'Yangihayot':1257,'Chilonzor':1825}
# siat 3518 active private enterprises 2026
priv = {'Uchtepa':898,'Bektemir':288,'Yunusobod':703,'Mirzo Ulugbek':651,'Mirobod':389,'Shayhontohur':568,'Olmazor':780,
 'Sergeli':425,'Yakkasaroy':394,'Yashnobod':571,'Yangihayot':221,'Chilonzor':890}
# data.egov.uz 2-002-0055: micro firms, micro payroll, micro employees, small firms, small payroll, small employees (2025)
fot = {'Mirobod':(5167,273767992458.55,11556,1939,1003158995872.13,16687),
 'Mirzo Ulugbek':(7980,424097241088.03,17641,2589,1394045773017.80,22659),
 'Yunusobod':(8182,368754613398.42,17822,2515,1094734718607.00,21676),
 'Yakkasaroy':(5804,296830500259.86,12522,2252,975322666400.10,19638),
 'Shayhontohur':(6211,263797020219.44,13867,1871,851742839084.27,16744),
 'Chilonzor':(7863,314980356245.70,16880,2308,781987261946.12,19322),
 'Sergeli':(4223,175241022353.10,9255,1279,364376082983.01,9706),
 'Yashnobod':(6134,295143093357.87,13181,2174,844064427661.80,18184),
 'Olmazor':(6003,238736264694.86,13217,1910,535466495013.74,15198),
 'Uchtepa':(5638,207391007010.37,12327,1366,347562268886.53,10988),
 'Bektemir':(1871,71091590352.56,3923,677,170623283500.80,5010),
 'Yangihayot':(2986,95749026409.16,5426,789,225733214954.12,6452)}
rows=[]
for d in pop:
    mf,mp,me,sf,sp,se = fot[d]
    rows.append(dict(district=d, population_k=pop[d],
        trade_active_2025=trade[d][0], trade_active_2026=trade[d][1],
        trade_growth_pct=round((trade[d][1]/trade[d][0]-1)*100,1),
        new_trade_2025=newtrade[d], new_small_biz_2025=newsb[d], private_ent_2026=priv[d],
        msb_firms=mf+sf, msb_employees=me+se, msb_payroll_bn_sum=round((mp+sp)/1e9,1),
        avg_monthly_wage_msb_mln=round((mp+sp)/(me+se)/12/1e6,2),
        msb_jobs_per_1000=round((me+se)/(pop[d]),1),
        new_small_biz_per_1000=round(newsb[d]/pop[d],2)))
dist = pd.DataFrame(rows)
dist.to_csv(f'{OUT}/districts_tashkent.csv', index=False)

# ---------- grid ----------
DLAT, DLON = 0.0045, 0.006   # ~500 m
city = shapely.union_all(list(cty.geom))
minx,miny,maxx,maxy = city.bounds
cells=[]
i=0
for y in np.arange(miny, maxy, DLAT):
    for x in np.arange(minx, maxx, DLON):
        c = Point(x+DLON/2, y+DLAT/2)
        for _,r in cty.iterrows():
            if r.geom.contains(c):
                cells.append(dict(cell_id=f'C{i:05d}', lon=round(c.x,5), lat=round(c.y,5), district=r.district,
                                  gx=int(round((x-minx)/DLON)), gy=int(round((y-miny)/DLAT))))
                i+=1; break
g = pd.DataFrame(cells)
def gidx(lon,lat):
    return ((lon-minx)//DLON).astype(int), ((lat-miny)//DLAT).astype(int)

# places
p = pd.read_csv('places_tashkent.csv')
food = {'restaurant','cafe','coffee_shop','fast_food_restaurant','casual_eatery','bar','food_service','food_and_drink','food_truck_stand'}
groups = {
 'food_all': lambda d: d.cat.isin(food),
 'fast_food': lambda d: (d.cat=='fast_food_restaurant') | d.name.str.contains('evos|maxway|oqtepa|kfc|feed up|bellissimo|les ailes|burger',case=False,na=False),
 'coffee_cafe': lambda d: d.cat.isin(['cafe','coffee_shop']),
 'office': lambda d: d.cat.isin(['corporate_or_business_office','b2b_office_and_professional_service','professional_service','financial_service','bank_or_credit_union','government_office','real_estate_service','media_service','b2b_service']),
 'education': lambda d: d.cat.isin(['college_university','place_of_learning','education','specialty_school','educational_service','campus_building']),
 'kids': lambda d: d.cat.isin(['preschool']),
 'retail_anchor': lambda d: d.cat.isin(['shopping_mall','shopping','market','farmers_market','food_and_beverage_store','fashion_and_apparel_store','electronics_store']),
 'health': lambda d: d.cat.isin(['hospital','health_care','dental_clinic','outpatient_care_facility','pharmacy_and_drug_store','diagnostics_imaging_or_lab_service']),
 'transit': lambda d: d.cat.isin(['public_transit_facility_or_service','train_station']),
 'hotel': lambda d: d.cat.isin(['hotel','lodging']),
}
p['gx'],p['gy'] = gidx(p.lon,p.lat)
for k,f in groups.items():
    cnt = p[f(p)].groupby(['gx','gy']).size().rename(k)
    g = g.merge(cnt, left_on=['gx','gy'], right_index=True, how='left')
# buildings
b = pq.read_table('buildings.parquet').to_pandas()
b['cx']=(b.lon+b.x2)/2; b['cy']=(b.lat+b.y2)/2
b['area_m2']=((b.x2-b.lon)*83800)*((b.y2-b.lat)*111000)*0.75  # bbox->footprint rough
b['gx'],b['gy']=gidx(b.cx,b.cy)
b['resid']=b.cls.isin(['apartments','house','detached','residential','dormitory'])
agg=b.groupby(['gx','gy']).agg(buildings=('area_m2','size'), built_area_m2=('area_m2','sum'),
                               apartment_blocks=('cls',lambda s:(s=='apartments').sum()))
g=g.merge(agg,left_on=['gx','gy'],right_index=True,how='left')
g=g.fillna(0)
for c in list(groups)+['buildings','built_area_m2','apartment_blocks']:
    g[c]=g[c].astype(float)
# 3x3 neighbourhood sums (~1.5 km window)
idx = {(r.gx,r.gy):k for k,r in g.iterrows()}
def nb(col):
    a=g[col].values; out=np.zeros(len(g))
    for k,r in g.iterrows():
        s=0
        for dx in (-1,0,1):
            for dy in (-1,0,1):
                j=idx.get((r.gx+dx,r.gy+dy))
                if j is not None: s+=a[j]
        out[k]=s
    return out
for c in ['built_area_m2','office','education','kids','retail_anchor','health','transit','hotel','food_all','fast_food','coffee_cafe']:
    g[c+'_1500m']=nb(c)
g=g.merge(dist[['district','avg_monthly_wage_msb_mln','trade_growth_pct','new_small_biz_per_1000','population_k']],on='district',how='left')
g['stats_missing']=g.avg_monthly_wage_msb_mln.isna()
# Аудит 20.12, п. 14: района нет в SIAT/egov (Yangi Toshkent) -> статистика пустая, медиану не подставляем
# (раньше fillna(median) выдавалась за официальную). Оценка (@nuqta/score) ставит таким компонентам нейтральные 50.

# ---------- score ----------
# Черновой скор для карты/xlsx. Боевая оценка — packages/score (TS) по сырым колонкам этого файла; s_* там не используются.
# Аудит 20.12, п. 10–11: процентили по одной базе — живые ячейки (buildings >= 5), не все 2 522 вместе с полями;
# momentum ранжируется по тому же числу, что показывается (trade_growth_pct); нет статистики района -> 50 (нейтрально).
live = g.buildings>=5   # drop empty cells (fields, rail yards)
def pr(s):
    r = s.where(live).rank(pct=True)*100
    return r.fillna(50)
S = pd.DataFrame(index=g.index)
S['resident'] = pr(g.built_area_m2_1500m)
S['daytime']  = pr(g.office_1500m*1.0 + g.education_1500m*1.5 + g.retail_anchor_1500m*1.0 + g.health_1500m*0.5 + g.hotel_1500m*0.5 + g.transit_1500m*2)
S['pyatak']   = pr(g.food_all)                  # cluster / proven food street
S['wealth']   = pr(g.avg_monthly_wage_msb_mln)  # district-level only!
S['momentum'] = pr(g.trade_growth_pct)          # то же число, что «Рост торговых субъектов за год» в карточке
S['competition'] = pr(g.coffee_cafe)            # same-format saturation (for coffee/cafe format)
W = dict(resident=0.20, daytime=0.25, pyatak=0.15, wealth=0.20, momentum=0.10, competition=-0.10)
g['score'] = sum(S[k]*w for k,w in W.items())
g.loc[~live,'score']=np.nan
mn,mx=g.score.min(),g.score.max(); g['score']=((g.score-mn)/(mx-mn)*100).round(1)
for k in W: g['s_'+k]=S[k].round(0)
g=g.drop(columns=['gx','gy'])
g.to_csv(f'{OUT}/grid_500m_tashkent.csv',index=False)
top=g.dropna(subset=['score']).sort_values('score',ascending=False).head(30)
# geojson
feats=[]
for _,r in g.iterrows():
    poly=box(r.lon-DLON/2,r.lat-DLAT/2,r.lon+DLON/2,r.lat+DLAT/2)
    props={k:(None if (isinstance(v,float) and np.isnan(v)) else (v if not isinstance(v,(np.floating,np.integer,np.bool_)) else v.item())) for k,v in r.items()}
    feats.append(dict(type='Feature',geometry=mapping(poly),properties=props))
json.dump(dict(type='FeatureCollection',features=feats),open(f'{OUT}/grid_500m_tashkent.geojson','w'),ensure_ascii=False)
# places (food + anchors) for map
keep=p[p.cat.isin(food|{'shopping_mall','college_university','public_transit_facility_or_service','train_station','corporate_or_business_office','preschool','market'})]
keep[['name','cat','conf','lon','lat']].to_csv(f'{OUT}/poi_tashkent_selected.csv',index=False)
with pd.ExcelWriter(f'{OUT}/location_scoring_tashkent.xlsx') as xw:
    top.to_excel(xw,sheet_name='top30',index=False)
    dist.to_excel(xw,sheet_name='districts',index=False)
    g.to_excel(xw,sheet_name='grid_500m',index=False)
    pd.DataFrame([dict(component=k,weight=w) for k,w in W.items()]).to_excel(xw,sheet_name='weights',index=False)
print(len(g), live.sum(), g.stats_missing.sum())
print(dist.sort_values('avg_monthly_wage_msb_mln',ascending=False)[['district','avg_monthly_wage_msb_mln','trade_growth_pct','new_small_biz_per_1000','msb_jobs_per_1000']].to_string())
print(top[['cell_id','district','lat','lon','score','food_all','office_1500m','education_1500m','s_wealth']].head(15).to_string())
