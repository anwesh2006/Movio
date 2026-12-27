// Local title index + bounded in-memory search results. Query strings never
// enter browser storage or the cloud library; callers clear this instance on
// account changes. Results are public catalog descriptors, not private data.
import {normalizeTitle} from './engine.mjs';
export const LOCAL_SEARCH_BATCH=40;
export const searchDelay=(term,step=Infinity,interval=Infinity)=>{
 const normalized=normalizeTitle(term),n=Array.from(normalized).length;
 // Long multiword input can be pasted prose or a note rather than a settled
 // movie title. Keep the conservative delay for it so leaving search cancels
 // before accidentally transmitting abandoned text.
 if(n>36||normalized.split(' ').length>4)return 320;
 if(n<=1)return 350;
 if(n===2)return 230;
 if(step===1&&interval>=110&&interval<400)return Math.min(320,Math.max(140,interval+55));
 // Complete pasted titles and rapid typing don't need the fixed 320ms wait.
 return step>1&&n>=5?80:140;
};

export class MovieTitleIndex {
 constructor(){this.clear();}
 clear(){this.sources=[];this.entries=[];this.lastTerm='';this.lastMatches=[];}
 setSources(sources){
  if(sources.length===this.sources.length&&sources.every((r,i)=>r===this.sources[i]))return false;
  const seen=new Set(),entries=[];
  for(const films of sources)for(const f of films||[]){
   if(!f||seen.has(f.id))continue;seen.add(f.id);
   const fields=[f.title,...(f.aliases||[]),f.title+' '+f.year].map(normalizeTitle).filter(Boolean);
   entries.push({film:f,fields});
  }
  this.sources=sources.slice();this.entries=entries;this.lastTerm='';this.lastMatches=[];return true;
 }
 match(q){
  const term=normalizeTitle(q);if(!term)return [];
  if(term===this.lastTerm)return this.lastMatches.map(e=>e.film);
  const pool=this.lastTerm&&term.startsWith(this.lastTerm)?this.lastMatches:this.entries;
  const rows=pool.filter(e=>e.fields.some(x=>x.includes(term)));
  this.lastTerm=term;this.lastMatches=rows;return rows.map(e=>e.film);
 }
}
const pageKey=(term,page)=>JSON.stringify([String(term).trim(),page]);
export class SearchMemory {
 constructor({ttl=5*60*1000,maxPages=32,maxFilms=480,now=()=>Date.now()}={}){
  Object.assign(this,{ttl,maxPages,maxFilms,now});this.clear();
 }
 clear(){this.pages=new Map();this.known=new Map();this.knownRows=[];}
 get(term,page){
  const k=pageKey(term,page),hit=this.pages.get(k);if(!hit)return null;
  if(this.now()-hit.at>=this.ttl){this.pages.delete(k);return null;}
  this.pages.delete(k);this.pages.set(k,hit);return hit.value;
 }
 put(term,page,value){
  const k=pageKey(term,page);
  this.pages.delete(k);this.pages.set(k,{at:this.now(),value});
  while(this.pages.size>this.maxPages)this.pages.delete(this.pages.keys().next().value);
  for(const film of value.films){
   this.known.delete(film.id);this.known.set(film.id,film);
  }
  while(this.known.size>this.maxFilms)this.known.delete(this.known.keys().next().value);
  this.knownRows=[...this.known.values()];
 }
 films(){return this.knownRows;}
}
