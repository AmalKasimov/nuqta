import csv,math,json,sqlite3,collections
import pyarrow.parquet as pq, shapely, h3
from shapely import wkb
from shapely.geometry import Point
LAT,LON=41.27941,69.19804
def dist(a,b): 
    dy=(a-LAT)*111320; dx=(b-LON)*111320*math.cos(math.radians(LAT)); return math.hypot(dx,dy)
res={}
# Meta
for n in ['total','youth','elderly','kids','women']:
    s3=s5=0
    for r in csv.DictReader(open(f'/tmp/geo/meta_{n}_tash.csv')):
        d=dist(float(r['latitude']),float(r['longitude']))
        if d<=500:
            v=float(r.get('population_2020') or r.get('population') or 0); s5+=v
            if d<=300: s3+=v
    res['meta_'+n]=(round(s3),round(s5))
# Kontur
c=sqlite3.connect('/tmp/geo/kontur.gpkg')
cell=h3.latlng_to_cell(LAT,LON,8); ring=h3.grid_disk(cell,1)
q=dict(c.execute('select h3,population from population where h3 in (%s)'%','.join('?'*len(ring)),list(ring)).fetchall())
res['kontur_cell']=(cell,q.get(cell)); res['kontur_ring1_total']=sum(q.values())
# buildings
t=pq.read_table('/tmp/geo/bld_card.parquet').to_pylist()
P=Point(LON,LAT); inr=[];here=None
for b in t:
    g=wkb.loads(b['geometry']); cen=g.centroid; d=dist(cen.y,cen.x)
    if g.contains(P) or (here is None and g.distance(P)<0.00015): here=(b,round(d))
    if d<=500: inr.append((b,d,g))
res['bld_500_n']=len(inr)
res['bld_classes']=collections.Counter(b['class'] for b,_,_ in inr).most_common(8)
res['bld_subtype']=collections.Counter(b['subtype'] for b,_,_ in inr).most_common(8)
fl=[b['num_floors'] for b,_,_ in inr if b['num_floors']]; ht=[b['height'] for b,_,_ in inr if b['height']]
res['bld_with_floors']=len(fl); res['floors_dist']=collections.Counter(fl).most_common(10); res['height_n']=len(ht)
res['bld_5plus_floors']=sum(1 for x in fl if x>=5)
area=sum(shapely.area(shapely.transform(g,lambda xy: xy*[111320*math.cos(math.radians(LAT)),111320])) for _,_,g in inr)
res['built_footprint_m2_500']=round(area)
if here: res['building_here']={k:here[0][k] for k in ['class','subtype','height','num_floors']}|{'names':(here[0]['names'] or {}).get('primary') if here[0]['names'] else None,'dist_m':here[1]}
# POI
cats=collections.Counter(); comp=[]; anchors=collections.Counter(); transit=[]
for r in csv.DictReader(open('/mnt/project-files/location-scoring/overture_places_tashkent_all.csv')):
    d=dist(float(r['lat']),float(r['lon']))
    if d>500: continue
    cats[r['cat']]+=1
    if r['cat'] in ('fast_food_restaurant','restaurant','cafe','burger_restaurant','pizza_restaurant','coffee_shop'): comp.append((round(d),r['name'],r['cat']))
    if any(k in r['cat'] for k in ['school','college','university','education']): anchors['education']+=1
    if any(k in r['cat'] for k in ['office','bank','government','business']): anchors['offices/banks/gov']+=1
    if any(k in r['cat'] for k in ['shopping','supermarket','grocery','market','store']): anchors['retail']+=1
    if any(k in r['cat'] for k in ['hospital','clinic','doctor','medical','pharmacy']): anchors['health/pharmacy']+=1
    if any(k in (r['cat']+r['tax']) for k in ['metro','bus','transport','train','station']): transit.append((round(d),r['name'],r['cat']))
res['poi_500_total']=sum(cats.values()); res['anchors_500']=dict(anchors)
comp.sort(); res['food_500_n']=len(comp); res['food_300_n']=sum(1 for x in comp if x[0]<=300); res['food_nearest']=comp[:12]
res['transit']=sorted(transit)[:8]
# egov
cam=atm=0; camlist=[]
for r in csv.DictReader(open('/mnt/project-files/location-scoring/egov_cameras_atm_tashkent.csv')):
    try: d=dist(float(r['lat']),float(r['lon']))
    except: continue
    if d<=500:
        if r['type']=='atm': atm+=1
        else: cam+=1; camlist.append((round(d),r['label']))
res['mvd_cams_500']=cam; res['mvd_cam_list']=sorted(camlist)[:5]; res['atm_500']=atm
# grid
best=None
for r in csv.DictReader(open('/mnt/project-files/location-scoring/grid_500m_tashkent.csv')):
    d=dist(float(r['lat']),float(r['lon']))
    if best is None or d<best[0]: best=(d,r)
g=best[1]; res['grid']={k:g[k] for k in ['cell_id','district','score','s_resident','s_daytime','s_pyatak','s_wealth','s_momentum','s_competition']}
print(json.dumps(res,ensure_ascii=False,indent=1,default=str))
