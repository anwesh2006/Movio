// Separate CPU-only fixture: 500 generated public title descriptors, no network.
import {performance} from 'node:perf_hooks';
import assert from 'node:assert/strict';
import {normalizeTitle} from '../public/engine.mjs';
import {MovieTitleIndex} from '../public/search-fast.mjs';
const films=Array.from({length:500},(_,i)=>({id:'tmdb-'+(10000+i),title:'Synthetic Cinema '+i,aliases:['Fixture Picture '+i],year:1990+i%35}));
const queries=Array.from({length:50},(_,i)=>'Synthetic Cinema '+i);
const old=q=>{const t=normalizeTitle(q);return films.filter(f=>[f.title,...f.aliases,f.title+' '+f.year].some(x=>normalizeTitle(x).includes(t)));};
const index=new MovieTitleIndex();let start=performance.now();index.setSources([films]);const buildMs=performance.now()-start;
const previous=[],next=[];
for(let n=0;n<10;n++)for(const q of queries){
 let t=performance.now();const a=old(q);previous.push(performance.now()-t);
 t=performance.now();const b=index.match(q);next.push(performance.now()-t);
 assert.deepEqual(a.map(f=>f.id),b.map(f=>f.id));
}
const median=a=>{a.sort((x,y)=>x-y);return (a[a.length/2-1]+a[a.length/2])/2;};
console.log(JSON.stringify({fixtureFilms:films.length,queries:previous.length,indexBuildMs:buildMs,oldMedianMs:median(previous),newMedianMs:median(next)},null,2));
