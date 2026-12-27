"""Before/after full browser + Go backend search benchmark. Same controlled
120ms synthetic provider, exact same browser process settings. No real TMDB,
timestamps or user data are sent to external systems. Measures first visible
matching row in a rendered frame, not network latency or worldwide averages."""
import argparse,json,os,pathlib,shutil,statistics,subprocess,tempfile,time,urllib.request,urllib.parse,base64
from playwright.sync_api import sync_playwright,expect
import re
ROOT=pathlib.Path(__file__).resolve().parents[1]
FIXTURE=r'''package main
import("context";"encoding/json";"fmt";"hash/fnv";"net";"net/http";"net/http/httptest";"net/url";"os";"strconv";"strings";"testing";"time")
const delay=120*time.Millisecond
func fixtureProvider() *httptest.Server {
 return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  switch r.URL.Path {
  case "/search/movie":
   select {case <-time.After(delay):case <-r.Context().Done():return}
   term:=r.URL.Query().Get("query");h:=fnv.New32a();h.Write([]byte(term));id:=100000000+int(h.Sum32()%100000000)
   page,_:=strconv.Atoi(r.URL.Query().Get("page"));if page==0{page=1}
   _=json.NewEncoder(w).Encode(map[string]any{"page":page,"total_pages":1,"results":[]map[string]any{{"id":id,"title":term,"adult":false,"genre_ids":[]int{18},"original_language":"en","release_date":"2024-01-01","poster_path":"/fixture.jpg"}}})
  case "/discover/movie":
   _=json.NewEncoder(w).Encode(map[string]any{"page":1,"total_pages":1,"results":[]map[string]any{}})
  default:
   if strings.HasPrefix(r.URL.Path,"/movie/"){id,_:=strconv.Atoi(strings.TrimPrefix(r.URL.Path,"/movie/"));fmt.Fprintf(w,`{"id":%d,"adult":false,"title":"Fixture detail","original_language":"en","release_date":"2024-01-01","runtime":90,"credits":{"crew":[],"cast":[]}}`,id);return}
   w.WriteHeader(404)
  }
 }))
}
func TestSearchFixture(t *testing.T) {
 upstream:=fixtureProvider();defer upstream.Close()
 l,e:=net.Listen("tcp","127.0.0.1:0");if e!=nil{t.Fatal(e)}
 if e=os.WriteFile(os.Getenv("MOVIO_TEST_ADDR"),[]byte("http://"+l.Addr().String()),0600);e!=nil{t.Fatal(e)}
 srv:=&http.Server{Handler:newApp(settings{token:"synthetic",base:upstream.URL+"/"}),ReadHeaderTimeout:time.Second};defer srv.Close();srv.Serve(l)
}
func TestSearchAbandonedFixture(t *testing.T) {
 for n:=0;n<5;n++{
  started:=make(chan struct{},1)
  upstream:=httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
   started<-struct{}{};select{case <-time.After(delay):fmt.Fprint(w,`{"page":1,"total_pages":0,"results":[]}`);case <-r.Context().Done():return}
  }))
  a:=newApp(settings{token:"synthetic",base:upstream.URL+"/"});ctx,cancel:=context.WithCancel(context.Background());done:=make(chan struct{})
  go func(){defer close(done);a.catalog(ctx,"bench",url.Values{"mode":{"search"},"q":{"abandoned fixture query"}})}()
  select{case <-started:case <-time.After(time.Second):t.Fatal("not started")}
  begin:=time.Now();cancel();select{case <-done:case <-time.After(2*time.Second):t.Fatal("not finished")}
  fmt.Printf("CANCEL_MS %.3f\n",float64(time.Since(begin).Nanoseconds())/1e6);upstream.Close()
 }
}
'''
JS=r'''async ({term,title})=>{
 const field=document.querySelector('#film-search');field.focus();
 const start=performance.now();field.value=term;field.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:term}));
 return await new Promise((resolve,reject)=>{
  const tick=()=>{const row=[...document.querySelectorAll('#search-results .film-row')].find(e=>e.querySelector('strong')?.textContent===title);
   if(row){const r=row.getBoundingClientRect();if(r.height>0&&r.width>0&&r.top<innerHeight&&r.bottom>=0){resolve(performance.now()-start);return;}}
   if(performance.now()-start>5000){reject(Error('No visible result for fixture'));return;}requestAnimationFrame(tick);};requestAnimationFrame(tick);
 });
}'''
def stats(vals):return {'median_ms':round(statistics.median(vals),2),'samples_ms':[round(x,2) for x in vals]}
def start(binary,stage):
 addr=stage/'addr'
 if addr.exists():addr.unlink()
 proc=subprocess.Popen([str(binary),'-test.run','^TestSearchFixture$'],cwd=stage,env={**os.environ,'MOVIO_TEST_ADDR':str(addr)},stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 for _ in range(400):
  if addr.exists():return proc,addr.read_text().strip()
  if proc.poll() is not None:raise RuntimeError('Fixture stopped')
  time.sleep(.025)
 proc.terminate();raise RuntimeError('Fixture did not start')
def stop(proc):proc.terminate();proc.wait(timeout=5)
def compile_fixture(root,stage):
 for f in [*root.glob('*.go'),root/'go.mod',root/'catalog-data.json']:
  if not f.name.endswith('_test.go'):shutil.copy2(f,stage/f.name)
 shutil.copytree(root/'public',stage/'public')
 # Both variants use the exact module source under test, not an older hashed startup bundle.
 idx=stage/'public/index.html';s=idx.read_text()
 import re
 idx.write_text(re.sub(r'<script type="module" src="[^"]+"></script>','<script type="module" src="app.mjs"></script>',s))
 (stage/'fixture_test.go').write_text(FIXTURE)
 binary=stage/'fixture-server';subprocess.run(['go','test','-c','-o',str(binary),'.'],cwd=stage,check=True,env={**os.environ,'GOFLAGS':'-buildvcs=false'});return binary
def browser_measure(binary,stage):
 proc,base=start(binary,stage)
 out={}
 try:
  with sync_playwright() as p:
   browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE','/tmp/chromium'),args=['--no-sandbox'])
   page=browser.new_page(viewport={'width':390,'height':844},service_workers='block',reduced_motion='reduce')
   failures=[];wire=[];art=[]
   page.on('pageerror',lambda exc:failures.append(str(exc)))
   def traffic(req):
    if '/api/catalog?' in req.url and 'mode=search' in req.url:wire.append(req.url)
    if '/api/artwork?' in req.url:art.append(req.url)
   page.on('request',traffic)
   page.route('https://image.tmdb.org/**',lambda r:r.abort())
   page.route('**/api/artwork?*',lambda r:r.fulfill(json={})) # isolate title rendering from art lookup work
   page.goto(base)
   page.get_by_role('button',name='Search movies').click()
   expect(page.locator('#search-help')).to_contain_text('sent to TMDB')
   def settle():expect(page.locator('#search-status')).not_to_contain_text(re.compile('Searching|Loading more'),timeout=5000)
   def sample(term):
    value=page.evaluate(JS,{'term':term,'title':term});settle();return value
   local=[sample(t) for t in ['Arrival','Interstellar','Blade Runner 2049','Ex Machina','Coherence','The Prestige']]
   cold=[];warm=[]
   for i in range(6):
    term='Synthetic Query '+str(i)
    cold.append(sample(term))
    page.locator('#film-search').fill('');page.wait_for_timeout(20)
    warm.append(sample(term))
   out={'known_title':stats(local),'cold_provider_only':stats(cold),'repeat_same_title':stats(warm),'search_http_requests':len(wire),'artwork_requests':len(art)}
   if failures:raise RuntimeError(failures)
   # Regression: rapid intermediate values are not sent; completed result stays visible.
   n=len(wire); inp=page.locator('#film-search');inp.fill('A');inp.fill('Abandoned');inp.fill('Final Synthetic')
   page.get_by_text('Final Synthetic',exact=True).wait_for();settle()
   assert len(wire)==n+1 and 'Final+Synthetic' in wire[-1],wire[n:]
   browser.close()
 finally:stop(proc)
 return out
def backend_measure(binary,stage):
 proc,base=start(binary,stage)
 try:
  def query(q):
   begin=time.perf_counter()
   with urllib.request.urlopen(base+'/api/catalog?'+urllib.parse.urlencode({'mode':'search','q':q}),timeout=5) as r:
    assert 'no-store' in r.headers.get('Cache-Control','');assert json.load(r)['films']
   return (time.perf_counter()-begin)*1000
  cold=[query('Backend Synthetic '+str(i)) for i in range(6)]
  query('Backend Warm Synthetic');warm=[query('Backend Warm Synthetic') for _ in range(6)]
 finally:stop(proc)
 run=subprocess.run([str(binary),'-test.run','^TestSearchAbandonedFixture$','-test.v'],cwd=stage,check=True,text=True,capture_output=True)
 abandoned=[float(line.split()[1]) for line in run.stdout.splitlines() if line.startswith('CANCEL_MS ')]
 return {'cold_http':stats(cold),'repeat_http':stats(warm),'cancel_to_return':stats(abandoned)}
def run_variant(root):
 with tempfile.TemporaryDirectory(prefix='movio-search-measure-') as tmp:
  stage=pathlib.Path(tmp);binary=compile_fixture(root,stage)
  return {'browser':browser_measure(binary,stage),'backend':backend_measure(binary,stage)}
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--baseline',type=pathlib.Path,required=True);parser.add_argument('--output',type=pathlib.Path);a=parser.parse_args()
 before=run_variant(a.baseline.resolve());print('BASELINE',json.dumps(before),flush=True);after=run_variant(ROOT)
 result={'fixture_provider_delay_ms':120,'before':before,'after':after}
 text=json.dumps(result,indent=2);print(text)
 if a.output:a.output.write_text(text+'\n')
