import test from 'node:test';
import assert from 'node:assert/strict';
import {MovieTitleIndex,SearchMemory,searchDelay} from '../public/search-fast.mjs';
const f=(id,title,aliases=[],year=2020)=>({id,title,aliases,year});
test('title index caches normalized titles, aliases and title+year; handles incremental typing and backspace',()=>{
 const source=[f('a','Spider-Man',['Spiderman'],2002),f('b','Spirited Away',['千と千尋の神隠し'],2001),f('c','Café Society')];
 const index=new MovieTitleIndex();assert.equal(index.setSources([source]),true);
 assert.equal(index.setSources([source]),false);
 assert.deepEqual(index.match('spi').map(x=>x.id),['a','b']);assert.deepEqual(index.match('spider').map(x=>x.id),['a']);
 assert.deepEqual(index.match('spi').map(x=>x.id),['a','b']);assert.deepEqual(index.match('Spiderman').map(x=>x.id),['a']);
 assert.deepEqual(index.match('Spider Man 2002').map(x=>x.id),['a']);assert.deepEqual(index.match('千と千尋').map(x=>x.id),['b']);
 assert.deepEqual(index.match('CAFÉ').map(x=>x.id),['c']);assert.deepEqual(index.match(''),[]);
 assert.equal(index.setSources([source,[f('d','Spider Test')]]),true);assert.deepEqual(index.match('spider').map(x=>x.id),['a','d']);
});
test('query pages use exact text, TTL and bounded in-memory metadata and clear on account switch',()=>{
 let now=0;const m=new SearchMemory({maxPages:2,maxFilms:2,ttl:20,now:()=>now});
 const page=(id,p=1)=>({page:p,hasMore:false,films:[f(id,id)]});
 m.put('literal-x',1,page('a'));m.put('literal x',1,page('b'));assert.equal(m.get('literal-x',1).films[0].id,'a');
 assert.equal(m.get('literal-x',2),null);m.put('other',1,page('c'));
 assert.equal(m.get('literal x',1),null);assert.deepEqual(m.films().map(x=>x.id),['b','c']);
 now=25;assert.equal(m.get('other',1),null);m.clear();assert.equal(m.get('literal-x',1),null);assert.deepEqual(m.films(),[]);
});
test('adaptive delay favors complete titles and protects short prefixes and slower keystrokes',()=>{
 assert.equal(searchDelay('Arrival',7,Infinity),80);assert.equal(searchDelay('a',1,200),350);
 assert.equal(searchDelay('ab',1,200),230);assert.equal(searchDelay('arr',1,200),255);assert.equal(searchDelay('arrival',1,80),140);assert.equal(searchDelay('private note should never leave after leaving this page',52,20),320);
});
