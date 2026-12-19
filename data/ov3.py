import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq, time
s3=fs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options="http://127.0.0.1:37695")
R="overturemaps-us-west-2/release/2026-12-16.0/"
xmin,xmax,ymin,ymax=69.12,69.42,41.20,41.42
def bb():
    return (pc.field("bbox","xmin")>=xmin)&(pc.field("bbox","xmax")<=xmax)&(pc.field("bbox","ymin")>=ymin)&(pc.field("bbox","ymax")<=ymax)
t0=time.time()
d=ds.dataset(R+"theme=divisions/type=division_area/",filesystem=s3,format="parquet")
t=d.to_table(filter=bb(),columns={"id":pc.field("id"),"name":pc.field("names","primary"),"subtype":pc.field("subtype"),"cls":pc.field("class"),"geometry":pc.field("geometry")})
pq.write_table(t,"divisions.parquet"); print("div",t.num_rows,time.time()-t0)
print(t.select(["name","subtype"]).to_pandas().value_counts("subtype"))
t0=time.time()
d=ds.dataset(R+"theme=buildings/type=building/",filesystem=s3,format="parquet")
t=d.to_table(filter=bb(),columns={"lon":pc.field("bbox","xmin"),"lat":pc.field("bbox","ymin"),"x2":pc.field("bbox","xmax"),"y2":pc.field("bbox","ymax"),"h":pc.field("height"),"fl":pc.field("num_floors"),"cls":pc.field("class")})
pq.write_table(t,"buildings.parquet"); print("bld",t.num_rows,time.time()-t0)
