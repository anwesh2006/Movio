"""Reproduce synthetic, fixed-latency HTTP measurements on two local Go source trees.
Usage: python tests/bench_backend.py --baseline /path/to/old/tree --candidate . --output /tmp/result.json
No TMDB credential, actual provider requests, Vercel access or external media.
"""
import argparse, json, os, pathlib, shutil, subprocess, tempfile
a=argparse.ArgumentParser();a.add_argument('--baseline',required=True);a.add_argument('--candidate',default='.');a.add_argument('--output',required=True); args=a.parse_args()
HARNESS=r'''
package main
import("encoding/json";"fmt";"io";"net/http";"net/http/httptest";"os";"sort";"sync/atomic";"testing";"time")
func TestControlledBenchMeasurement(t *testing.T){
 var n atomic.Int64
 p:=httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  n.Add(1);time.Sleep(50*time.Millisecond)
  if r.URL.Path!="/movie/329865"{t.Errorf("unexpected %s",r.URL.Path);w.WriteHeader(404);return}
  fmt.Fprint(w,`{"id":329865,"adult":false,"title":"Arrival","original_language":"en","release_date":"2016-11-11","runtime":116,"poster_path":"/synthetic.jpg","backdrop_path":"/synthetic-wide.jpg","vote_average":7.8,"vote_count":200,"credits":{"crew":[{"name":"Denis Villeneuve","job":"Director"}],"cast":[{"id":1,"name":"Fixture Cast"}]},"videos":{"results":[{"type":"Trailer","site":"YouTube","official":true,"key":"fixture0001"}]},"release_dates":{"results":[]},"watch/providers":{"results":{"IN":{"link":"https://www.themoviedb.org/movie/329865/watch","flatrate":[{"provider_name":"Synthetic Service"}]}}}}`)
 }));defer p.Close()
 type bench struct{Name string;Setup,Path string}
 art:="/api/artwork?id=arrival-2016";det:="/api/movie?id=arrival-2016&region=IN"
 results:=map[string]any{}
 for _,b:=range []bench{{"entry HTML","","/"},{"app module","","/app.mjs"},{"configuration","","/api/config"},{"poster metadata cold","",art},{"poster metadata warm",art,art},{"full film info cold","",det},{"info after artwork",art,det},{"info after same-region detail",det,det},{"info after region change",det,"/api/movie?id=arrival-2016&region=US"}}{
  var elapsed []float64;var calls []int
  for k:=0;k<15;k++{
   handler:=newApp(settings{token:"synthetic",base:p.URL+"/"}); srv:=httptest.NewServer(handler)
   h:=srv.Client();h.Timeout=2*time.Second
   get:=func(path string){res,e:=h.Get(srv.URL+path);if e!=nil{t.Fatal(e)};body,e:=io.ReadAll(res.Body);res.Body.Close();if e!=nil||res.StatusCode!=200||len(body)==0{t.Fatal(path,e,res.StatusCode)}}
   // Establish loopback HTTP connection before both variants. Cold means empty
   // application data cache, not a cold TLS/TCP/serverless/browser start.
   get("/api/config");if b.Setup!=""{get(b.Setup)}
   before:=n.Load();start:=time.Now();get(b.Path);elapsed=append(elapsed,float64(time.Since(start).Nanoseconds())/1e6);calls=append(calls,int(n.Load()-before))
   srv.Close()
  };sort.Float64s(elapsed);sort.Ints(calls);results[b.Name]=map[string]any{"median_ms":elapsed[7],"p95_ms":elapsed[14],"provider_calls_per_timed_load":calls[7],"n":15}
 }
 buf,e:=json.Marshal(results);if e!=nil{t.Fatal(e)};if e=os.WriteFile(os.Getenv("MOVIO_BENCH_OUT"),buf,0600);e!=nil{t.Fatal(e)}
}
'''
def run(src):
 src=pathlib.Path(src).resolve()
 with tempfile.TemporaryDirectory() as tmp:
  dest=pathlib.Path(tmp)
  for path in [*src.glob('*.go'),src/'go.mod',src/'catalog-data.json']:
   if not path.name.endswith('_test.go'):shutil.copy2(path,dest/path.name)
  shutil.copytree(src/'public',dest/'public')
  (dest/'bench_test.go').write_text(HARNESS);out=dest/'bench.json'
  subprocess.run(['go','test','-run','^TestControlledBenchMeasurement$','-count=1','.'],cwd=dest,env={**os.environ,'MOVIO_BENCH_OUT':str(out)},check=True)
  return json.loads(out.read_text())
base=run(args.baseline);cand=run(args.candidate)
result={'method':'15 fresh app instances per scenario per variant; local HTTP; 50 ms per synthetic provider request; populated setup excluded from timed loads where named. No live CDN, media, Vercel cold start or browser playback.', 'results':{k:{'before':v,'after':cand[k],'median_speedup':v['median_ms']/cand[k]['median_ms']} for k,v in base.items()}}
pathlib.Path(args.output).write_text(json.dumps(result,indent=2)+'\n')
for k,v in result['results'].items():print(f"{k:30s} {v['before']['median_ms']:9.3f} → {v['after']['median_ms']:9.3f} ms | {v['median_speedup']:.2f}× | provider calls {v['before']['provider_calls_per_timed_load']} → {v['after']['provider_calls_per_timed_load']}")
