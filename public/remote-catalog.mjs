// Only structured discovery constraints and an explicitly submitted title query
// cross the network. View history, preferences, raw mood prose, ratings, notes
// and imported files are never sent to the movie metadata service.
const idPattern = /^tmdb-[1-9][0-9]{0,9}$/;
const genreSet = new Set(['Action','Adventure','Animation','Comedy','Crime','Documentary','Drama','Family','Fantasy','History','Horror','Music','Mystery','Romance','Sci-fi','TV Movie','Thriller','War','Western']);
const clean = (x,n)=>typeof x==='string'?x.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n):'';
const img = (u)=>typeof u==='string'&&/^https:\/\/image\.tmdb\.org\/t\/p\/(?:w342|w780)\/[a-zA-Z0-9_.-]+\.(?:jpg|jpeg|webp|png)$/i.test(u)?u:null;
export function safeRemoteFilm(v) {
 if(!v||typeof v.id!=='string'||!idPattern.test(v.id)||Number(v.id.slice(5))>2147483647||!clean(v.title,250))return null;
 const validGenres=Array.isArray(v.genres)?v.genres.filter(x=>genreSet.has(x)):[],score=v.score;
 return {id:v.id,title:clean(v.title,250),year:Number.isInteger(v.year)&&v.year>0&&v.year<=9999?v.year:null,
  runtime:Number.isInteger(v.runtime)&&v.runtime>0&&v.runtime<=1000?v.runtime:null,language:typeof v.language==='string'&&/^[a-z]{2}$/.test(v.language)?v.language:'',
  director:clean(v.director,200),genres:[...new Set(validGenres)],traits:[],description:clean(v.description,1800),
  aliases:Array.isArray(v.aliases)?v.aliases.slice(0,4).map(x=>clean(x,250)).filter(Boolean):[],source:'TMDB',
  poster:img(v.poster),backdrop:img(v.backdrop),score:score&&Number.isFinite(score.value)&&score.value>0&&score.value<=10&&Number.isInteger(score.count)&&score.count>0?{value:score.value,count:score.count}:null};
}
export function discoverParams(intent) {
 const p=new URLSearchParams({mode:'discover'});if(intent.needsReview)return null;
 for(const key of ['genres','exclude']){const v=[...new Set((intent[key]||[]).filter(x=>genreSet.has(x)))].sort();if(v.length)p.set(key,v.join(','));}
 if(intent.languages?.length===1&&/^[a-z]{2}$/.test(intent.languages[0]))p.set('language',intent.languages[0]);
 const lo=intent.min==null?null:intent.minInclusive?Math.ceil(intent.min):Math.floor(intent.min)+1;
 const hi=intent.max==null?null:intent.inclusive?Math.floor(intent.max):Math.ceil(intent.max)-1;
 if((lo!=null&&(lo>1000||lo<1))||(hi!=null&&(hi<1||hi>1000))||(lo!=null&&hi!=null&&lo>hi))return null;
 if(lo!=null)p.set('minRuntime',String(lo));if(hi!=null)p.set('maxRuntime',String(hi));return p;
}
export async function fetchCatalogPage(params,page,{fetcher=fetch,signal}={}) {
 const q=new URLSearchParams(params);q.set('page',String(page));
 const isPopular=page===1&&q.get('mode')==='discover'&&[...q.keys()].length===2;
 const r=await fetcher('./api/catalog?'+q,{cache:isPopular?'default':'no-store',signal});
 if(!r.ok)throw Error(r.status===429?'Too many requests. Try again in a minute.':'TMDB is unavailable. Try again.');
 const d=await r.json();if(d.page!==page||!Array.isArray(d.films)||!Number.isInteger(d.totalPages)||d.totalPages<0||d.totalPages>500)throw Error('Unexpected catalog response.');
 return {films:d.films.slice(0,20).map(safeRemoteFilm).filter(Boolean),hasMore:d.hasMore===true&&d.page<d.totalPages,page:d.page};
}
export function persistedRemoteFilms(state,lookup) {
 const required=new Set([...Object.keys(state.library||{}),...(state.profile?.favorites||[])]);const out={};
 for(const id of required){if(!idPattern.test(id))continue;const row=safeRemoteFilm(lookup(id)||state.remoteFilms?.[id]);if(row&&row.id===id)out[id]=row;}
 return out;
}
export function restoreRemoteFilms(state) {
 const source=state.remoteFilms;if(!source||typeof source!=='object')return [];
 return Object.values(persistedRemoteFilms(state,id=>source[id]));
}
export function boundedPageFilms(rows,limit=240) {
 const m=new Map();for(const f of rows)m.set(f.id,f);return [...m.values()].slice(-limit);
}
