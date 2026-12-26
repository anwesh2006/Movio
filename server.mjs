import http from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {resolve,dirname,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {films,countries} from './public/catalog.mjs';
import {normalizeTitle} from './public/engine.mjs';
const ROOT=dirname(fileURLToPath(import.meta.url)),PUBLIC=resolve(ROOT,process.env.MOVIO_PUBLIC||'public');
const token=process.env.TMDB_TOKEN?.trim();
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.webmanifest':'application/manifest+json','.svg':'image/svg+xml'};
const csp="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https://image.tmdb.org; connect-src 'self'; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";
export function createServer({fetchImpl=fetch,readToken=token}={}){
 let recent=new Map(),cache=new Map();
 const json=(res,status,data)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(data));};
 const provider=async(path)=>{
  const response=await fetchImpl('https://api.themoviedb.org/3/'+path,{headers:{authorization:'Bearer '+readToken,accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(7000)});
  if(!response.ok)throw Error('Metadata provider did not respond successfully.');return response.json();
 };
 const image=(path,size)=>typeof path==='string'&&/^\/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)$/i.test(path)?'https://image.tmdb.org/t/p/'+size+path:null;
 return http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');res.setHeader('Content-Security-Policy',csp);res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()');
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{'allow':'GET, HEAD'});return res.end();}
  let url;try{url=new URL(req.url,'http://localhost');}catch{return json(res,400,{error:'Invalid request'});}
  if(url.pathname==='/api/config')return json(res,200,{tmdb:!!readToken});
  if(url.pathname==='/api/movie'){
   if(!readToken)return json(res,503,{error:'Metadata provider not configured.'});
   const film=films.find(f=>f.id===url.searchParams.get('id')),region=url.searchParams.get('region');
   if(!film||!Object.hasOwn(countries,region||''))return json(res,400,{error:'Invalid movie or region'});
   const key=film.id+'|'+region,now=Date.now(),hit=cache.get(key);
   if(hit&&now-hit.at<15*60*1000)return json(res,200,hit.data);
   // Per IP budget, no trust in caller-supplied forwarding headers.
   const ip=req.socket.remoteAddress||'local';let recentCount=recent.get(ip);
   if(!recentCount||now-recentCount.at>=60000){recentCount={at:now,count:0};recent.set(ip,recentCount);}
   if(++recentCount.count>12)return json(res,429,{error:'Too many requests; try again in one minute.'});
   if(recent.size>5000)for(const[k,v]of recent)if(now-v.at>60000)recent.delete(k);
   try{
    const results=await provider('search/movie?include_adult=false&query='+encodeURIComponent(film.title)+'&year='+film.year);
    const names=[film.title,...film.aliases].map(normalizeTitle);
    const candidates=(results.results||[]).filter(x=>!x.adult&&x.original_language===film.language&&String(x.release_date||'').slice(0,4)===String(film.year)&&[x.title,x.original_title].some(v=>names.includes(normalizeTitle(v)))&&Number.isSafeInteger(x.id)&&x.id>0);
    if(candidates.length!==1)return json(res,200,{error:'No unambiguous provider match. No trailer or offers shown.',region});
    const found=candidates[0],data=await provider('movie/'+found.id+'?append_to_response=videos,watch/providers');
    const trailer=(data.videos?.results||[]).find(v=>v.official===true&&v.site==='YouTube'&&v.type==='Trailer'&&typeof v.key==='string'&&/^[A-Za-z0-9_-]{11}$/.test(v.key))?.key||null;
    const w=data['watch/providers']?.results?.[region];
    let link=null;try{const u=new URL(w?.link);if(u.protocol==='https:'&&['www.themoviedb.org','themoviedb.org'].includes(u.hostname))link=u.href;}catch{}
    const offers=Object.entries({flatrate:'Subscription',rent:'Rental',buy:'Purchase',ads:'With ads',free:'Free'}).flatMap(([k,kind])=>(Array.isArray(w?.[k])?w[k]:[]).slice(0,20).filter(o=>typeof o.provider_name==='string').map(o=>({name:o.provider_name.slice(0,100),kind})));
    const record={region,checkedAt:new Date().toISOString(),poster:image(data.poster_path,'w342'),backdrop:image(data.backdrop_path,'w780'),trailer,link,offers};
    cache.set(key,{at:now,data:record});if(cache.size>500)cache.delete(cache.keys().next().value);
    return json(res,200,record);
   }catch(e){return json(res,502,{error:'Could not verify metadata provider.'});}
  }
  if(url.pathname.startsWith('/api/'))return json(res,404,{error:'Not found'});
  let path;try{path=resolve(PUBLIC,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));}catch{return json(res,400,{error:'Invalid path'});}
  if(!path.startsWith(PUBLIC+sep)||!mime[extname(path)]||path.split(sep).some(x=>x.startsWith('.')&&x.length>1))return json(res,404,{error:'Not found'});
  try{if(!(await stat(path)).isFile())throw Error();const bytes=await readFile(path);res.writeHead(200,{'content-type':mime[extname(path)],'content-length':bytes.length,'cache-control':'no-cache'});res.end(req.method==='HEAD'?undefined:bytes);}catch{return json(res,404,{error:'Not found'});}
 });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){const port=Number(process.env.PORT||4173),host=process.env.HOST||'127.0.0.1';createServer().listen(port,host,()=>console.log('Movio listening at http://'+host+':'+port));}
