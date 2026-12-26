"""Offline browser → actual Go app → synthetic TMDB integration, never live credentials."""
import json, os, pathlib, shutil, subprocess, tempfile, time
from playwright.sync_api import sync_playwright, expect
ROOT=pathlib.Path(__file__).resolve().parents[1]
FIXTURE=r'''package main
import("fmt";"net";"net/http";"net/http/httptest";"os";"strconv";"strings";"testing";"time")
func TestCatalogBrowserFixture(t *testing.T){
 provider:=httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  switch r.URL.Path{
  case "/search/movie","/discover/movie":
   page,_:=strconv.Atoi(r.URL.Query().Get("page"));if page==0{page=1}
   if r.URL.Path=="/search/movie"&&r.URL.Query().Get("query")!="Orbital Harbor"{fmt.Fprintf(w,`{"page":%d,"total_pages":0,"results":[]}`,page);return}
   id:=450+page;fmt.Fprintf(w,`{"page":%d,"total_pages":2,"results":[{"id":%d,"title":"Orbital Harbor %d","adult":false,"genre_ids":[878],"original_language":"en","release_date":"2024-01-31"}]}`,page,id,page)
  case "/movie/451","/movie/452":
   n,_:=strconv.Atoi(strings.TrimPrefix(r.URL.Path,"/movie/"));fmt.Fprintf(w,`{"id":%d,"title":"Orbital Harbor %d","adult":false,"original_language":"en","runtime":97,"release_date":"2024-01-31","overview":"Synthetic locally served movie.","genres":[{"id":878}],"credits":{"crew":[{"name":"Fixture Director","job":"Director"}],"cast":[{"id":567,"name":"Fixture Actor"}]}}`,n,n-450)
  case "/person/567/external_ids":fmt.Fprint(w,`{"id":567,"imdb_id":"nm0000567"}`)
  default:w.WriteHeader(404)}
 }));defer provider.Close()
 l,e:=net.Listen("tcp","127.0.0.1:0");if e!=nil{t.Fatal(e)}
 if e=os.WriteFile(os.Getenv("MOVIO_TEST_ADDRFILE"),[]byte("http://"+l.Addr().String()),0600);e!=nil{t.Fatal(e)}
 srv:=&http.Server{Handler:newApp(settings{token:"local-fixture",base:provider.URL+"/"}),ReadHeaderTimeout:time.Second};defer srv.Close();srv.Serve(l)
}'''
with tempfile.TemporaryDirectory() as t:
 t=pathlib.Path(t)
 for p in [*ROOT.glob('*.go'),ROOT/'go.mod',ROOT/'catalog-data.json']:
  if not p.name.endswith('_test.go'):shutil.copy2(p,t/p.name)
 shutil.copytree(ROOT/'public',t/'public');(t/'fixture_test.go').write_text(FIXTURE)
 subprocess.run(['go','test','-c','-o',str(t/'fixture-server'),'.'],cwd=t,check=True)
 addr=t/'addr';proc=subprocess.Popen([t/'fixture-server','-test.run','^TestCatalogBrowserFixture$'],cwd=t,env={**os.environ,'MOVIO_TEST_ADDRFILE':str(addr)},stdout=subprocess.PIPE)
 try:
  for _ in range(200):
   if addr.exists():break
   time.sleep(.025)
  base=addr.read_text().strip()
  with sync_playwright() as p:
   browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE'),args=['--no-sandbox'])
   page=browser.new_page(viewport={'width':390,'height':844},reduced_motion='reduce');requests=[];errors=[]
   page.on('request',lambda r:requests.append(r.url));page.on('pageerror',lambda e:errors.append(str(e)))
   page.goto(base)
   expect(page.locator('#catalog-status')).to_contain_text('TMDB discovery')
   # Browsing paginates using the actual API; no mass download.
   if not page.get_by_role('button',name='Load more movies').is_visible():page.get_by_role('button',name='Edit filters').click()
   page.get_by_role('button',name='Load more movies').click()
   expect(page.locator('#catalog-status')).to_contain_text('TMDB discovery')
   expect(page.get_by_role('button',name='Load more movies')).to_have_count(0)
   page.get_by_role('navigation').get_by_role('button',name='Search',exact=True).click()
   title=page.get_by_role('searchbox',name='Search films')
   title.fill('Or');title.fill('Orbital');title.fill('Orbital Harbor')
   expect(page.get_by_role('button',name='Load more results')).to_be_visible()
   assert sum('/api/catalog?' in u and 'mode=search' in u for u in requests)==1,requests
   assert not any('q=Or&' in u or 'q=Orbital&' in u for u in requests)
   assert 'local matches' not in page.locator('#main').inner_text()
   # Re-submitting the same completed title does not repeat page one.
   page.locator('#title-search button[type=submit]').click()
   expect(page.get_by_role('button',name='Load more results')).to_be_visible()
   page.get_by_role('button',name='Load more results').click()
   row=page.locator('.film-row[data-id="tmdb-452"]');expect(row).to_be_visible();row.click()
   expect(page.get_by_text('Directed by Fixture Director')).to_be_visible()
   expect(page.locator('#detail-cast')).to_contain_text('Fixture Actor')
   page.get_by_role('button',name='Save to Watchlist',exact=True).click()
   saved=page.evaluate("JSON.parse(localStorage.getItem('movio.local.v1'))")
   assert saved['remoteFilms']['tmdb-452']['runtime']==97 and 'tmdb-451' not in saved['remoteFilms']
   page.reload();page.get_by_role('navigation').get_by_role('button',name='My Movies').click()
   page.get_by_role('button',name='Watchlist',exact=True).click()
   expect(page.locator('.film-row[data-id="tmdb-452"]')).to_contain_text('Orbital Harbor 2')
   assert not errors, errors
   print('PASS: actual UI → protected-capable Go routes → local provider; discover/page 2, debounced title search/page 2, detail/cast hydration, save and reload.')
   browser.close()
 finally:
  proc.terminate();proc.wait(timeout=8)
