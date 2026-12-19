import pyarrow.fs as fs, pyarrow.dataset as ds, pyarrow.compute as pc, pyarrow.parquet as pq
s3=fs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options="http://127.0.0.1:37695")
R="overturemaps-us-west-2/release/2026-12-16.0/"
f=(pc.field("bbox","xmax")>=69.12)&(pc.field("bbox","xmin")<=69.42)&(pc.field("bbox","ymax")>=41.20)&(pc.field("bbox","ymin")<=41.42)&(pc.field("subtype")=="county")
d=ds.dataset(R+"theme=divisions/type=division_area/",filesystem=s3,format="parquet")
t=d.to_table(filter=f,columns={"id":pc.field("id"),"name":pc.field("names","primary"),"region":pc.field("region"),"geometry":pc.field("geometry")})
pq.write_table(t,"counties.parquet"); print(t.select(["name","region"]).to_pandas().to_string())
