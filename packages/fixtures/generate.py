# Генератор фикстур из data/grid_500m_tashkent.csv и data/districts_tashkent.csv.
# Запуск: python3 packages/fixtures/generate.py "$PWD" packages/fixtures/data

import csv, json, sys, os
root, out = sys.argv[1], sys.argv[2]
rows = {r["cell_id"]: r for r in csv.DictReader(open(f"{root}/data/grid_500m_tashkent.csv"))}
dist = {r["district"]: r for r in csv.DictReader(open(f"{root}/data/districts_tashkent.csv"))}
W = {"resident":.15,"daytime":.30,"pyatak":.15,"wealth":.25,"momentum":.05,"competition":.10}
S = {
 "score": {"id":"nuqta-grid-500m","name":"Грид Nuqta 500 м (Overture, SIAT, data.egov.uz)","asOf":"2026-12-16"},
 "overture": {"id":"overture-places","name":"Overture Maps, places","asOf":"2026-12-16"},
 "buildings": {"id":"overture-buildings","name":"Overture Maps, buildings","asOf":"2026-12-16"},
 "siat246": {"id":"siat-246","name":"SIAT, население районов","asOf":"2025"},
 "siat2157": {"id":"siat-2157","name":"SIAT, субъекты торговли","asOf":"2026"},
 "siatwage": {"id":"siat-3377","name":"SIAT, зарплата МСБ","asOf":"2025"},
 "atm": {"id":"egov-atm","name":"data.egov.uz, банкоматы ЦБ","asOf":"2026"},
 "mvd": {"id":"egov-mvd-cameras","name":"data.egov.uz, камеры МВД","asOf":"2026"},
 "dasy": {"id":"nuqta-dasymetric","name":"Дасиметрия Nuqta (SIAT 246 × здания Overture)","asOf":"2026-12-16"},
 "meta": {"id":"meta-hrsl","name":"Meta HRSL, доли","asOf":"2019"},
}
LBL = {"resident":"Жители рядом","daytime":"Дневной поток","pyatak":"Пятак (общепит в ячейке)","wealth":"Платёжеспособность","momentum":"Динамика района","competition":"Мало конкурентов"}
SRC = {"resident":S["dasy"],"daytime":S["overture"],"pyatak":S["overture"],"wealth":S["siatwage"],"momentum":S["siat2157"],"competition":S["overture"]}
def comp(r): return {k: float(r["s_"+k]) for k in W}
def coffee(r): return sum(W[k]*v for k,v in comp(r).items())
cells = [("C01530",None),("C01400",None),("C01466",None),("C01395","evos-chilanzar")]
places=[]
for i,(cid,pid) in enumerate(cells):
    r = rows[cid]; c = comp(r); sc = round(coffee(r)-0.0001)  # 76.5 -> 76 (контроль docs/08 §3)
    evos = pid is not None
    lat, lon = (41.27941, 69.19804) if evos else (float(r["lat"]), float(r["lon"]))
    title = "EVOS Chilanzar" if evos else f"Чиланзар, квартал {cid}"
    places.append(dict(cid=cid, placeId=pid or f"cell-{cid}", title=title, lat=lat, lon=lon, score=sc, c=c, r=r))
reasons = {
 "C01530":"Самый высокий дневной поток в выборке (97) и почти нет кофеен рядом.",
 "C01400":"Скор как у первого места; ниже по дневному потоку (93 против 97), поэтому второй.",
 "C01466":"Сильный дневной поток (93) и мало конкурентов.",
 "C01395":"Много жителей и дневной поток 94, но рядом уже есть общепит — конкуренция выше.",
}
teasers=[dict(placeId=p["placeId"],n=i+1,title=p["title"],score=p["score"],reason=reasons[p["cid"]],lat=p["lat"],lon=p["lon"]) for i,p in enumerate(places)]
lats=[p["lat"] for p in places]; lons=[p["lon"] for p in places]
mm=dict(bbox=[min(lons)-0.005,min(lats)-0.005,max(lons)+0.005,max(lats)+0.005],pins=[dict(placeId=t["placeId"],n=t["n"],lat=t["lat"],lon=t["lon"]) for t in teasers],cells=[dict(id=p["cid"],score=p["score"]) for p in places])
shortlist=dict(request=dict(format="coffee",districts=["Chilonzor"],rentMaxUsd=700),response=dict(requestId="req-demo-coffee-chilonzor",shortlistId="sl-demo-coffee-chilonzor",places=teasers,map=mm))
def F(label,value,src,unit=None,approx=None):
    f=dict(label=label,value=value,source=src)
    if unit: f["unit"]=unit
    if approx: f["approx"]=True
    return f
d=dist["Chilonzor"]
details=[]
for p in places:
    r=p["r"]; evos=p["placeId"]=="evos-chilanzar"
    people=[F("Зданий в квартале 500 м",int(float(r["buildings"])),S["buildings"]),F("Многоэтажек в квартале",int(float(r["apartment_blocks"])),S["buildings"])]
    nearby=[F("Общепит в квартале",int(float(r["food_all"])),S["overture"]),F("Кофейни в квартале",int(float(r["coffee_cafe"])),S["overture"]),F("Офисы в 1,5 км",int(float(r["office_1500m"])),S["overture"])]
    lst=None
    if evos:
        people=[F("Жители в 500 м",9600,S["dasy"],"чел.",True),F("Женщины",48,S["meta"],"%",True),F("Молодёжь 15–24",21.5,S["meta"],"%",True),F("Зданий в 500 м",274,S["buildings"]),F("Многоэтажек в 500 м",25,S["buildings"])]
        nearby=[F("Общепит в 500 м",11,S["overture"]),F("Банкоматы в 500 м",32,S["atm"]),F("Камеры МВД в 500 м",8,S["mvd"])]
        lst=[dict(name="McTown Hotdog",distanceM=88,category="fast_food"),dict(name="Rosh Chec",distanceM=103,category="restaurant"),dict(name="Ko'hinur",distanceM=244,category="restaurant")]
    secs=[dict(key="people",title="Люди рядом",facts=people),dict(key="nearby",title="Что рядом",facts=nearby,**({"list":lst} if lst else {})),
          dict(key="money",title="Деньги",facts=[F("Средняя зарплата МСБ в районе",float(r["avg_monthly_wage_msb_mln"]),S["siatwage"],"млн сум/мес")]),
          dict(key="district",title="Район",facts=[F("Население района",int(float(d["population_k"])*1000),S["siat246"],"чел."),F("Рост торговых субъектов за год",float(d["trade_growth_pct"]),S["siat2157"],"%"),F("Новые МСБ на 1000 жителей",float(d["new_small_biz_per_1000"]),S["siat2157"])])]
    verdict={"C01530":"Хорошее место для кофейни с собой: людей днём много, конкурентов почти нет.","C01400":"Почти так же хорошо, как лидер: сильный поток и мало кофеен.","C01466":"Надёжный вариант: поток высокий, конкуренция низкая.","C01395":"Живой угол с большим потоком, но общепита вокруг уже много."}[p["cid"]]
    details.append(dict(placeId=p["placeId"],title=p["title"],address=("Чиланзар, у EVOS Chilanzar" if evos else ""),district="Chilonzor",lat=p["lat"],lon=p["lon"],cellId=p["cid"],score=p["score"],verdict=verdict,
      components=[dict(key=k,label=LBL[k],value=v,source=SRC[k]) for k,v in p["c"].items()],sections=secs,formats=[dict(format="coffee",score=p["score"])],
      **({"measurement":{"measurementId":"ms-demo-evos-7d","status":"done"}} if evos else {})))
# демо-замер: профиль 07..23 (17 часов), будни 9840, выходные 7120, пик 18–19
wd=[2.2,4.5,5.2,4.8,4.9,5.8,6.4,5.9,5.6,6.1,7.4,9.6,8.9,8.1,6.2,4.6,3.3]
we=[1.2,2.3,3.4,4.6,5.5,6.6,7.0,7.1,7.0,7.2,7.6,8.9,8.4,8.0,6.6,5.2,3.9]
def scale(p,t):
    s=sum(p); v=[round(x*t/s) for x in p]; v[v.index(max(v))]+=t-sum(v); return v
hw, he = scale(wd,9840), scale(we,7120)
cam={"id":"nuqta-camera-demo","name":"Замер Nuqta у двери (демо-данные)","asOf":"2026-12-14"}
meas=dict(measurementId="ms-demo-evos-7d",placeTitle="EVOS Chilanzar",days=7,**{"from":"2026-12-08"},to="2026-12-14",status="done",demo=True,
  calibration=dict(manualCount=212,cameraCount=205,errorPct=3.3),hourly=dict(weekday=hw,weekend=he),
  kpis=[F("Прохожих в будний день",9840,cam,"чел./день",True),F("Прохожих в выходной",7120,cam,"чел./день",True),F("Пиковый час","18–19",cam),F("Сворачивают в кластер общепита",14,cam,"%"),F("Машин в день",4300,cam,"авто/день",True)],
  cars=[dict(model=m,share=s) for m,s in [("Cobalt",.24),("Spark",.21),("Nexia 3",.14),("Gentra",.11),("Damas",.08),("Matiz",.08),("Malibu",.05),("Tracker",.04),("другое",.05)]],
  incomeIndex=F("Индекс дохода по машинам",0.92,cam,approx=True),
  audience=[dict(ageBand="15-24",share=.26),dict(ageBand="25-44",share=.44),dict(ageBand="45-64",share=.22),dict(ageBand="65+",share=.08)],womenShare=.48,
  zones=[dict(id="line-sidewalk",label="Тротуар мимо двери",kind="line"),dict(id="zone-entrance",label="Наш вход",kind="zone"),dict(id="zone-food",label="Кластер общепита",kind="zone"),dict(id="zone-stop",label="Остановка",kind="zone")],
  quality=dict(hoursNoData=0,cameraOkPct=98))
options=[dict(days=1,label="1 день",gives="Суточный профиль потока по часам"),dict(days=3,label="3 дня",gives="Профиль и устойчивость по дням"),dict(days=7,label="Неделя",gives="Будни и выходные отдельно, пик, машины по моделям"),dict(days=30,label="Месяц",gives="Тренд, поправка на погоду и праздники")]
landlord={"id":"landlord-aziz","name":"Данные арендодателя","asOf":"2026-12-19"}
passport=dict(passportId="pp-katortol-12",title="Катортол, 12",areaM2=48,freeFrom="2027-01-01",
  facts=[F("Площадь",48,landlord,"м²"),F("Жители в 500 м",9600,S["dasy"],"чел.",True),F("Общепит в 500 м",11,S["overture"])],shareUrl="/p/kt12-demo",
  formats=[dict(format="coffee",score=71)],
  requests=[dict(id="rq-1",format="minimarket",date="2026-12-17",status="new"),dict(id="rq-2",format="coffee",date="2026-12-18",status="in_progress"),dict(id="rq-3",format="lavash",date="2026-12-19",status="new")])
users=[dict(id="user-dilshod",name="Дилшод",role="entrepreneur"),dict(id="user-aziz",name="Азиз",role="landlord")]
os.makedirs(out,exist_ok=True)
for n,o in [("shortlist-coffee-chilonzor",shortlist),("places",details),("measurement-demo-evos",meas),("measure-options",options),("passport-katortol-12",dict(passport=passport,placeId="katortol-12",shareToken="kt12-demo",ownerId="user-aziz")),("users",users)]:
    json.dump(o,open(f"{out}/{n}.json","w"),ensure_ascii=False,indent=2)
print([t["score"] for t in teasers], sum(hw), sum(he), hw.index(max(hw))+7)
