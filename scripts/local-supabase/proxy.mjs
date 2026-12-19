// /rest/v1/* → PostgREST :3101 (так supabase-js видит обычный Supabase URL).
import http from "node:http";
http.createServer((req, res) => {
  const path = req.url.replace(/^\/rest\/v1/, "") || "/";
  const up = http.request({ host: "127.0.0.1", port: 3101, path, method: req.method, headers: { ...req.headers, host: "127.0.0.1:3101" } }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    r.pipe(res);
  });
  up.on("error", (e) => { res.writeHead(502); res.end(String(e)); });
  req.pipe(up);
}).listen(3100);
