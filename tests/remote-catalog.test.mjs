import test from 'node:test';import assert from 'node:assert/strict';
import {safeRemoteFilm,discoverParams,fetchCatalogPage,persistedRemoteFilms,restoreRemoteFilms,boundedPageFilms} from '../public/remote-catalog.mjs';
import {blankIntent,isEligible,initialState,rankedDeck} from '../public/engine.mjs';
const film=(n,extra={})=>({id:'tmdb-'+n,title:'Film '+n,genres:['Mystery'],runtime:null,language:'en',traits:[],aliases:[],year:2025,...extra});
test('metadata sanitizer limits remote rows and excludes private values',()=>{
 const f=safeRemoteFilm(film(123,{poster:'https://not-tmdb.invalid/x.jpg',trailer:'madeup',review:'private',genres:['Mystery','<bad>'],aliases:['a']}));assert.deepEqual(f.genres,['Mystery']);assert.equal(f.poster,null);assert(!('review'in f));assert(!('trailer'in f));for(const id of [['tmdb-45'],'__proto__','tmdb-0','tmdb-9999999999','tmdb-03'])assert.equal(safeRemoteFilm(film(1,{id})),null);
});
test('only structured filters sent; strict runtime inequalities respected',()=>{
 const i={...blankIntent(),max:120,min:80,genres:['Sci-fi'],exclude:['Horror'],languages:['ko'],review:'never send private notes',traits:['Warm']};
 assert.deepEqual(Object.fromEntries(discoverParams(i)),{mode:'discover',genres:'Sci-fi',exclude:'Horror',language:'ko',minRuntime:'81',maxRuntime:'119'});
 assert.equal(discoverParams({...i,max:80}),null);assert.equal(discoverParams({...i,needsReview:true}),null);
});
test('online bounds are not fabricated runtimes and eligibility is constrained',()=>{
 const f=film(5,{runtimeMax:119,runtimeMin:81});const i={...blankIntent(),max:120,min:80};assert(isEligible(f,i,initialState()));assert(!isEligible(f,{...i,max:119},initialState()));assert(!isEligible({...f,runtimeMax:null},i,initialState()));
 assert(!isEligible({...f,runtime:150},i,initialState()));assert.match(rankedDeck(i,initialState(),{},[f])[0].reasons.join(' '),/requested runtime range/);
});
test('saved dynamic metadata survives reload; results outside library/favorites do not',()=>{
 const rows=[film(1),film(2),film(3)],s=initialState();s.library['tmdb-1']={watchlist:true};s.profile.favorites=['tmdb-2'];s.remoteFilms=persistedRemoteFilms(s,id=>rows.find(f=>f.id===id));assert.deepEqual(Object.keys(s.remoteFilms),['tmdb-1','tmdb-2']);assert.deepEqual(restoreRemoteFilms(JSON.parse(JSON.stringify(s))).map(f=>f.id),['tmdb-1','tmdb-2']);assert.deepEqual(restoreRemoteFilms({...s,profile:{favorites:[]},library:{}}),[]);
});
test('pages bounded/deduplicated; malformed remote pagination refused',async()=>{
 assert.deepEqual(boundedPageFilms([film(1),film(2),film(1),film(3)],2).map(x=>x.id),['tmdb-2','tmdb-3']);
 assert.equal((await fetchCatalogPage({mode:'search',q:'movie'},2,{fetcher:async(url)=>{assert.equal(url,'./api/catalog?mode=search&q=movie&page=2');return {ok:true,json:async()=>({page:2,totalPages:3,hasMore:true,films:[film(55)]})}}})).hasMore,true);
 await assert.rejects(fetchCatalogPage({mode:'discover'},1,{fetcher:async()=>({ok:true,json:async()=>({page:3,films:[],totalPages:4})})}),/Unexpected/);
});
