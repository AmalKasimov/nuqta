import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.csv as pcsv, time
s3=fs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options="http://127.0.0.1:37695")
path="overturemaps-us-west-2/release/2026-12-16.0/theme=places/type=place/"
d=ds.dataset(path, filesystem=s3, format="parquet")
print("go")
xmin,xmax,ymin,ymax=69.12,69.42,41.20,41.42
f=(pc.field("bbox","xmin")>=xmin)&(pc.field("bbox","xmin")<=xmax)&(pc.field("bbox","ymin")>=ymin)&(pc.field("bbox","ymin")<=ymax)
t0=time.time()
t=d.to_table(filter=f, columns={"id":pc.field("id"),"name":pc.field("names","primary"),"cat":pc.field("basic_category"),"tax":pc.field("taxonomy","primary"),"status":pc.field("operating_status"),"conf":pc.field("confidence"),"lon":pc.field("bbox","xmin"),"lat":pc.field("bbox","ymin")})
print(t.num_rows, time.time()-t0)
pcsv.write_csv(t,"places_tashkent.csv")
