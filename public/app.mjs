import {MovieTitleIndex,SearchMemory,searchDelay,LOCAL_SEARCH_BATCH} from './search-fast.mjs';
import {AVATAR_PRESETS, avatarGraphic, validAvatar} from "./avatars.mjs";
import {AccountSync,mountAccount,accountAction,accountSubmit,parseBackup,displayName,profileAvatar,cleanName} from './account.mjs';
import {HOME_CATEGORIES,attachHomeCarousel} from "./home.mjs";
import {films as seedFilms,genres,traits,languages,countries,fmtRuntime} from './catalog.mjs';
import {blankIntent,normalizeTitle,parseIntent,initialState,emptyProfile,rankedDeck,searchFilms,updateLibrary} from './engine.mjs';
import {readExport,previewImport,importPlan,commitImport,undoBatch} from './importer.mjs';
import {installPressFeedback,enterView} from './motion.mjs';
import {officialTrailer,attachReel,ratingMarkup,connectRating,ownPreview,supplyPreview,forgetPreview,forgetAllPreviews,mountPlayback,stopPlayback,playablePreview,togglePlayback} from './reel.mjs';
import {curatedFilms,curatedPreview,curatedClipFromHash,curatedShareUrl} from './reel-clips.mjs';
import {safeRemoteFilm,discoverParams,fetchCatalogPage,persistedRemoteFilms,restoreRemoteFilms,boundedPageFilms} from './remote-catalog.mjs';
const films=[...seedFilms,...curatedFilms];
let sharedClip=curatedClipFromHash(location.hash);
const KEY='movio.local.v1';
const $=s=>document.querySelector(s);
const main=$('#main'), header=$('#header'), nav=$('#nav');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(name,size=22)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+({discover:'<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',library:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4m-4 8h4M17 8h4m-4 8h4"/>',profile:'<circle cx="12" cy="7.5" r="3.5"/><path d="M4 21v-2a8 8 0 0 1 16 0v2H4Z"/>',filter:'<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2" fill="#000000"/><circle cx="15" cy="12" r="2" fill="#000000"/><circle cx="10" cy="18" r="2" fill="#000000"/>',back:'<path d="m15 5-7 7 7 7M8 12h13"/>',check:'<path d="m5 12 4 4L19 6"/>',x:'<path d="m6 6 12 12M18 6 6 18"/>',bookmark:'<path d="M6 4h12v17l-6-4-6 4V4Z"/>',play:'<path d="m9 5 11 7-11 7V5Z" fill="currentColor" stroke="none"/>',file:'<path d="M6 3h7l5 5v13H6zM13 3v6h5M9 13h6M9 17h6"/>',plus:'<path d="M12 5v14M5 12h14"/>',home:'<path d="m3 10 9-7.5 9 7.5v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1Z"/>',community:'<path d="M21 10.5a8.5 8.5 0 0 1-8.5 8.5H7l-4 2v-6.5A8.5 8.5 0 0 1 11.5 2H13a8 8 0 0 1 8 8.5Z"/><path d="M8 10h.1m4 0h.1m4 0h.1"/>',star:'<path d="m12 3 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4-5.7-3.1-5.7 3.1 1.1-6.4-4.6-4.5 6.4-.9Z"/>',right:'<path d="M3 12h17m-7-7 7 7-7 7"/>',film:'<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M4 8h4M4 16h4M16 8h4m-4 8h4m-8-7 4 3-4 3Z"/>',edit:'<path d="m16 4 4 4M4 20l4-.8L21 6l-4-4L4 15.2 4 20ZM14 5l4 4"/>',share:'<path d="m3 11 18-8-6 18-3.5-8L3 11Zm8.5 2L21 3"/>',heart:'<path d="M20.8 4.9a5.4 5.4 0 0 0-7.6 0L12 6.1l-1.2-1.2a5.4 5.4 0 0 0-7.6 7.6l1.2 1.2L12 21l7.6-7.3 1.2-1.2a5.4 5.4 0 0 0 0-7.6Z"/>'}[name]||'')+'</svg>';
let storageOK=true;
function loadGuest(){try{const saved=JSON.parse(localStorage.getItem(KEY)||'null');if(saved?.version===1&&saved.profile&&saved.library&&Array.isArray(saved.imports))return {...saved,profile:{...emptyProfile(),...saved.profile}};}catch{storageOK=false;}return initialState();}
let state=loadGuest(),accountGeneration=0,libraryScope='guest';
const accounts=new AccountSync({loadGuest,applyState(next,mode){
 const scope=mode==='account'?accounts.account.id:'guest';if(scope===libraryScope){state=next;render();return;}
 libraryScope=scope;accountGeneration++;state=next;resetSession();query='';intent=blankIntent();filterOpen=false;profileEditing=false;avatarPickerOpen=false;profileExpanded.clear();detailId=null;detailReason=[];searchQuery='';libraryQuery='';
 selectedImportFile=null;includeNotes=false;importEntries=null;importPreview=null;importSummary=null;importFileName='';importError='';importBusy=false;providerCache={};resetRemoteContext();forgetAllPreviews();
 if(sharedClip){page='discover';spotlightId=sharedClip.id;}else page='profile';render({scroll:true});
},onStatus(){mountAccount(document.querySelector('#movio-account'),accounts,{screen:page==='auth'});}});
function persist(next){next.remoteFilms=persistedRemoteFilms(next,byId);if(accounts.accountMode){if(!accounts.record(next))throw Error('Unable to store pending edits in this tab.');}else localStorage.setItem(KEY,JSON.stringify(next));}
let page=sharedClip?'discover':'home',detailId=null,backPage='home',detailReason=[],query='',intent=blankIntent(),session={passed:[],taken:[],interested:[]},lastSwipe=null,libraryTab='watched',libraryQuery='',searchQuery='',filterOpen=false,profileEditing=false,importEntries=null,importPreview=null,importFileName='',includeNotes=false,importError='',importSummary=null,importBusy=false,config=false,providerCache={};
const providerPending=new Set(),providerTasks=new Map();
let currentPick=null,toastTimer;const profileExpanded=new Set();let avatarPickerOpen=false;
const showToast=(s,tone='neutral')=>{const t=$('#toast');t.textContent=s;t.dataset.tone=tone;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true},3500);};
function save(){try{persist(state);storageOK=true;return true;}catch{storageOK=false;showToast('Could not save to this browser. Export before closing.','error');return false;}}
const byId=id=>films.find(f=>f.id===id);
// Current search/discovery views are ephemeral. Only saved/favorite film descriptors
// travel with the user's own state; no free-form mood, preferences or diary text is
// transmitted in a metadata request. Never convert an actor/title guess into an ID.
function freshPages(key=''){return {key,rows:[],page:0,more:true,pending:false,error:'',request:null};}
let browse=freshPages(),remoteSearch=freshPages(),remoteSearchSubmitted=false,searchTimer=null;
const searchMemory=new SearchMemory(),titleIndex=new MovieTitleIndex();
let searchLastInputAt=0,searchStep=99,searchInterval=Infinity,localSearchLimit=LOCAL_SEARCH_BATCH;
let savedIndexSource=null,savedIndexState=null,savedIndexRows=[];
let homePages=new Map(),homeCategory='Popular',homeSelectedId=null,homeExpanded=false,homeCarousel=null,homeFilms=[];
let discussionId=null,discussionBlind=false,discussionMode='all',discussionReturn='community',disposeCommunity=null,socialAbort=null;
function homeContext(){
 const key=homeCategory==='New'?'Popular':homeCategory;
 let g=homePages.get(key);if(!g){g=freshPages(key);homePages.set(key,g);}
 return g;
}
async function loadHome(manual=false){
 if(!config)return;const category=homeCategory,g=homeContext();
 if(g.pending||!g.more||(!manual&&(g.page||g.error)))return;
 const params=discoverParams({...blankIntent(),genres:g.key==='Popular'?[]:[g.key]});
 if(!params)return;const ctl=new AbortController();g.pending=true;g.request=ctl;g.error='';
 try{const d=await fetchCatalogPage(params,g.page+1,{signal:ctl.signal});if(homePages.get(g.key)!==g)return;
 g.rows=boundedPageFilms([...g.rows,...d.films]);g.page=d.page;g.more=d.hasMore;primeCatalogArt(d.films);refreshFilmIndex();}
 catch(e){if(!ctl.signal.aborted)g.error='Live catalog unavailable. Showing available films.';}
 finally{if(homePages.get(g.key)===g){g.pending=false;g.request=null;if(page==='home'&&homeContext()===g)render();}}
}
function homePool(){
 const g=homeContext(),pool=[...g.rows,...seedFilms,...curatedFilms,...restoreRemoteFilms(state)],result=new Map(),key=f=>normalizeTitle(f.title)+'|'+f.year+'|'+f.language;
 const saved=f=>state.library[f.id]||state.profile.favorites.includes(f.id);
 for(const f of pool){if(homeCategory!=='Popular'&&homeCategory!=='New'&&!f.genres.includes(homeCategory))continue;const k=key(f),old=result.get(k);if(!old||(!saved(old)&&saved(f)))result.set(k,f);}
 const list=[...result.values()];
 return homeCategory==='New'?list.sort((a,b)=>(b.year||0)-(a.year||0)):list;
}
function resetRemoteContext(){searchMemory.clear();titleIndex.clear();savedIndexSource=null;savedIndexState=null;savedIndexRows=[];localSearchLimit=LOCAL_SEARCH_BATCH;searchLastInputAt=0;for(const g of homePages.values())g.request?.abort();homePages.clear();homeCategory='Popular';homeSelectedId=null;homeExpanded=false;discussionId=null;discussionBlind=false;clearTimeout(searchTimer);clearTimeout(nextPrefetchTimer);feedAnchorId=null;nextReelId=null;browse.request?.abort();remoteSearch.request?.abort();browse=freshPages();remoteSearch=freshPages();remoteSearchSubmitted=false;searchQuery='';}
function refreshFilmIndex(){
 const all=new Map([...seedFilms,...curatedFilms].map(f=>[f.id,f]));for(const f of [...restoreRemoteFilms(state),...browse.rows,...searchMemory.films(),...remoteSearch.rows,...[...homePages.values()].flatMap(g=>g.rows)]){
  const detail=safeRemoteFilm(providerCache[f.id]?.film),known=curatedPreview(f.id)?.film;const entry=detail?{...f,...detail}:f;all.set(f.id,known?{...entry,runtime:entry.runtime||known.runtime,description:entry.description||known.description,director:entry.director||known.director}:entry);
 }
 films.splice(0,films.length,...all.values());
}
function primeCatalogArt(rows){for(const f of rows)if(imageUrl(f.poster)||imageUrl(f.backdrop))artState.set(f.id,{status:'ready',poster:imageUrl(f.poster),backdrop:imageUrl(f.backdrop),score:f.score});}
function livePool(){
 if(!config)return [...seedFilms,...curatedFilms];
 const dynamic=browse.rows.map(f=>({...f,...(safeRemoteFilm(providerCache[f.id]?.film)||{})}));
 // A catalog list carries no exact runtimes; trusted bounds apply only to THIS
 // provider query, never to search results or locally persisted descriptors.
 const homeLive=homePages.get('Popular')?.rows||[];const pool=[...dynamic,...homeLive,...curatedFilms.map(f=>byId(f.id)||f),...seedFilms,...restoreRemoteFilms(state)];
 // Prefer a prior interaction's own ID for otherwise indistinguishable rows;
 // keep the liked/disliked films in the ranker's comparison set even when the
 // eligibility filter correctly excludes them as recommendations.
 const key=f=>f.title.toLowerCase()+'|'+(f.year||'')+'|'+f.language,result=new Map();
 const interacted=f=>!!(state.library[f.id]||state.profile.favorites.includes(f.id)||session.passed.includes(f.id)||session.taken.includes(f.id)||session.interested.includes(f.id));
 for(const f of pool){const k=key(f),prev=result.get(k);if(!prev||(!interacted(prev)&&(interacted(f)||!playablePreview(prev.id)&&playablePreview(f.id))))result.set(k,f);}
 return [...result.values()];
}
function resetBrowseIfNeeded(){
 const params=discoverParams(intent);const key=params?.toString()||'-';if(key!==browse.key){browse.request?.abort();browse=freshPages(key);}return params;
}
async function loadBrowse(manual=false){
 if(!config)return;const params=resetBrowseIfNeeded(),g=browse;if(!params||g.pending||!g.more||(!manual&&g.error))return;
 g.pending=true;g.error='';const ctl=new AbortController();g.request=ctl;const next=g.page+1;
 try{const d=await fetchCatalogPage(params,next,{signal:ctl.signal});if(g!==browse)return;
 const lo=params.has('minRuntime')?Number(params.get('minRuntime')):null,hi=params.has('maxRuntime')?Number(params.get('maxRuntime')):null;
 g.rows=boundedPageFilms([...g.rows,...d.films.map(f=>({...f,runtimeMin:lo,runtimeMax:hi}))]);g.page=d.page;g.more=d.hasMore;primeCatalogArt(d.films);refreshFilmIndex();
 }catch(e){if(ctl.signal.aborted)return;g.error='Live catalog unavailable. The offline selection still works.';}
 finally{if(g===browse){g.pending=false;g.request=null;if(page==='discover'&&!currentPick)render();else patchCatalogStatus();}}
}
function patchCatalogStatus(){const el=$('#catalog-status');if(!el)return;el.replaceChildren();const text=document.createElement('span');text.textContent=!config?'Offline catalog available':browse.error||(!browse.page?'Loading live catalog…':'TMDB discovery');el.append(text);if(config&&browse.more&&!browse.pending){const b=document.createElement('button');b.type='button';b.dataset.action='more-discover';b.className='secondary full';b.textContent=browse.error?'Retry live catalog':'Load more movies';el.append(' ',b);}}
function knownTitleMatches(term){
 if(savedIndexSource!==state.remoteFilms||savedIndexState!==state){savedIndexSource=state.remoteFilms;savedIndexState=state;savedIndexRows=restoreRemoteFilms(state);}
 titleIndex.setSources([seedFilms,curatedFilms,savedIndexRows,browse.rows,...[...homePages.values()].map(g=>g.rows),searchMemory.films()]);
 return titleIndex.match(term);
}
function acceptSearchPage(g,d,{cached=false}={}){
 if(!cached)searchMemory.put(g.key,d.page,d);
 g.rows=boundedPageFilms([...g.rows,...d.films]);g.page=d.page;g.more=d.hasMore;primeCatalogArt(d.films);refreshFilmIndex();
}
function searchContext(term){
 if(remoteSearch.key===term)return remoteSearch;
 remoteSearch.request?.abort();
 remoteSearch=freshPages(term);remoteSearchSubmitted=false;
 if(term&&config){const hit=searchMemory.get(term,1);if(hit){remoteSearchSubmitted=true;acceptSearchPage(remoteSearch,hit,{cached:true});}}
 return remoteSearch;
}
function queueSearch(){
 clearTimeout(searchTimer);
 const term=searchQuery.trim();
 if(!config||!normalizeTitle(term)||page!=='search')return;
 const g=searchContext(term);if(g.pending||g.page||g.error)return;
 const delay=searchDelay(term,searchStep,searchInterval);
 searchTimer=setTimeout(()=>{if(page==='search'&&searchQuery.trim()===term)void runRemoteSearch();},delay);
}
async function runRemoteSearch(more=false){
 clearTimeout(searchTimer);
 const term=searchQuery.trim();if(!config||!normalizeTitle(term)||term.length>120||page!=='search')return;
 let g=searchContext(term);if(g.pending)return;
 if(!more&&g.page&&!g.error)return;
 if(!more&&g.error){g=freshPages(term);remoteSearch=g;}
 if(!g.more)return;
 remoteSearchSubmitted=true;g.error='';const next=g.page+1;
 const cached=searchMemory.get(term,next);
 if(cached){acceptSearchPage(g,cached,{cached:true});renderSearchResults({artChanged:true});return;}
 g.pending=true;const ctl=new AbortController();g.request=ctl;renderSearchResults();
 try{const d=await fetchCatalogPage(new URLSearchParams({mode:'search',q:term}),next,{signal:ctl.signal});if(remoteSearch!==g||ctl.signal.aborted)return;
 acceptSearchPage(g,d);}
 catch(e){if(!ctl.signal.aborted)g.error='Online search is unavailable. Showing available titles.';}
 finally{if(remoteSearch===g){g.pending=false;g.request=null;if(page==='search')renderSearchResults({artChanged:true});}}
}
const meta=f=>[f.year,fmtRuntime(f.runtime),languages[f.language]||f.language,f.genres.slice(0,2).join(', ')].join(' · ');
const btn=(label,action,cls='',id='',attrs='')=>'<button type="button" class="'+cls+'" data-action="'+action+'"'+(id?' data-id="'+esc(id)+'"':'')+' '+attrs+'>'+label+'</button>';
const link=(label,href,cls='')=>'<a class="'+cls+'" href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+label+'</a>';
const initials=f=>f.title.split(/\s+/).filter(x=>!/^(the|a|of|and|in)$/i.test(x)).slice(0,3).map(x=>x[0]).join('').toUpperCase();
const artState=new Map();let artQueue=[],artActive=0,artObserver=null;
const imageUrl=u=>typeof u==='string'&&/^https:\/\/image\.tmdb\.org\/t\/p\/(w185|w342|w780)\/[A-Za-z0-9_.-]+\.(jpg|jpeg|png|webp)$/i.test(u)?u:null;
function artwork(f,kind){
 const cls=kind==='poster'?'poster':'artwork-stage';
 return '<div class="'+cls+'" data-art-id="'+esc(f.id)+'" data-art-kind="'+kind+'" data-art-state="idle"><div class="art-fallback" aria-hidden="true"><span class="art-initial">'+esc(initials(f))+'</span><small>'+f.year+'</small></div><div class="art-skeleton" aria-hidden="true"></div></div>';
}
function poster(f){return artwork(f,'poster');}
function trailerLink(f,cls='play-trailer'){
 const url=officialTrailer(providerCache[f.id]?.trailer);if(!url)return '';
 return '<a class="'+cls+'" href="'+esc(url)+'" target="_blank" rel="noopener noreferrer" aria-label="Watch official trailer for '+esc(f.title)+' on YouTube (opens new tab)">'+icon('play',18)+'<span>Official trailer ↗</span></a>';
}
function hero(f,details=false){
 return '<div class="hero">'+artwork(f,'backdrop')+(details&&trailerLink(f)||'<span class="art-caption">'+(config?'Artwork via TMDB':'Offline artwork')+'</span>')+'</div>';
}
function artNodes(id){return [...main.querySelectorAll('[data-art-id]')].filter(el=>el.dataset.artId===id);}
const goodScore=s=>s&&Number.isFinite(s.value)&&s.value>0&&s.value<=10&&Number.isInteger(s.count)&&s.count>0;
function scoreText(id){const score=providerCache[id]?.score||artState.get(id)?.score;
 if(goodScore(score))return '★ '+score.value.toFixed(1)+' / 10 · TMDB';
 const my=state.library[id]?.rating;return my?'★ '+my.toFixed(1)+' / 5 · Your rating':'';
}
function scoreMarkup(id){const text=scoreText(id);return '<p class="film-score" data-score-id="'+esc(id)+'">'+esc(text)+'</p>';}
function patchScore(id){for(const el of main.querySelectorAll('[data-score-id]'))if(el.dataset.scoreId===id){const text=scoreText(id);el.textContent=text;}}
function setArtCaption(el,loaded){
 if(el.dataset.artKind==='poster')return;
 const cap=el.parentElement?.querySelector('.art-caption');if(!cap)return;
 const inDeck=el.dataset.artKind==='deck-poster';cap.textContent=loaded?'Artwork via TMDB':config?(inDeck?'Poster unavailable':'Artwork unavailable · check trailer below'):'Artwork unavailable offline';
}
function patchArt(el){
 const id=el.dataset.artId,entry=artState.get(id),detail=providerCache[id];
 const poster=imageUrl(detail?.poster)||imageUrl(entry?.poster),backdrop=imageUrl(detail?.backdrop)||imageUrl(entry?.backdrop);
 const isDeck=el.dataset.artKind==='deck-poster',isPoster=el.dataset.artKind==='poster',isBlind=el.dataset.artKind==='blind';
 const url=isBlind?backdrop:isPoster?poster:isDeck?(poster||backdrop):(backdrop||poster),old=el.querySelector('img');
 if(!url){
  if(old)old.remove();el.dataset.artState=entry?.status==='loading'||entry?.status==='queued'?'loading':'unavailable';if(el.dataset.artState==='loading'){const cap=el.parentElement?.querySelector('.art-caption');if(cap)cap.textContent='Loading artwork…';}else setArtCaption(el,false);return;
 }
 if(old?.getAttribute('src')===url){if(el.closest('#swipe-card,#detail-media,.home-poster[data-current=true]')){old.loading='eager';if('fetchPriority' in old)old.fetchPriority='high';}return;}
 if(old)old.remove();const img=document.createElement('img');img.alt='';img.decoding='async';img.draggable=false;const high=!!el.closest('#swipe-card,#detail-media,.home-poster[data-current=true]');img.loading=high?'eager':'lazy';if('fetchPriority' in img)img.fetchPriority=high?'high':'low';img.className='film-artwork'+(!isDeck&&!isPoster&&!backdrop?' poster-as-backdrop':isDeck&&!poster?' backdrop-as-poster':'');
 el.dataset.artState='loading';
 img.addEventListener('load',()=>{if(!el.contains(img))return;el.dataset.artState='loaded';setArtCaption(el,true);},{once:true});
 img.addEventListener('error',()=>{if(el.contains(img)){img.remove();el.dataset.artState='unavailable';setArtCaption(el,false);}},{once:true});
 el.append(img);img.src=url;
}
function pumpArt(){
 while(artActive<3&&artQueue.length){
  const id=artQueue.shift(),nodes=artNodes(id);if(!nodes.length){artState.delete(id);continue;}
  artActive++;artState.set(id,{status:'loading'});nodes.forEach(patchArt);
  fetch('./api/artwork?id='+encodeURIComponent(id),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json();})
   .then(d=>artState.set(id,{status:'ready',poster:imageUrl(d.poster),backdrop:imageUrl(d.backdrop),score:goodScore(d.score)?d.score:null}))
   .catch(()=>artState.set(id,{status:'error',retryAt:Date.now()+60000}))
   .finally(()=>{artActive--;artNodes(id).forEach(patchArt);patchScore(id);pumpArt();});
 }
}
function requestArt(el){
 if(!config||!el.isConnected)return;
 const id=el.dataset.artId,old=artState.get(id),detail=providerCache[id];
 if(!imageUrl(detail?.poster)&&!imageUrl(detail?.backdrop)&&(!old||old.status==='error'&&Date.now()>=old.retryAt)){
  artState.set(id,{status:'queued'});artQueue.push(id);
 }
 patchArt(el);pumpArt();
}
function observeArtwork(){
 artObserver?.disconnect();
 const waitForHome=page==='home'&&config&&homeCategory==='Popular'&&homeContext().pending&&!homeContext().page;
 if(config&&!waitForHome&&'IntersectionObserver'in window)artObserver=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){artObserver.unobserve(e.target);requestArt(e.target);}}, {rootMargin:'100px'});
 for(const el of main.querySelectorAll('[data-art-id]')){
  patchArt(el);patchScore(el.dataset.artId);
  if(config&&!waitForHome){if(artObserver)artObserver.observe(el);else if(el.getBoundingClientRect().top<innerHeight+100)requestArt(el);}
 }
}
let reel=null,disposeRating=null,undoHistory=[],spotlightId=sharedClip?.id||null,feedAnchorId=null,nextReelId=null,nextPrefetchTimer=null,reelLikeState=null;
function clearSharedClip(){if(!sharedClip)return;sharedClip=null;try{const u=new URL(location.href);if(curatedClipFromHash(u.hash)){u.hash='';history.replaceState(history.state,'',u.href);}}catch{}}
function feedDeck(pool,sess,limit=3){const available=pool.filter(f=>playablePreview(f.id));const clips=rankedDeck(intent,state,sess,available,limit);if(clips.length>=limit)return clips;const ids=new Set(clips.map(p=>p.film.id));return [...clips,...rankedDeck(intent,state,sess,pool,limit+clips.length).filter(p=>!ids.has(p.film.id))].slice(0,limit);}
function scheduleNext(active,id){clearTimeout(nextPrefetchTimer);if(!id||id===active||navigator.connection?.saveData||document.hidden)return;
 nextPrefetchTimer=setTimeout(()=>{if(page==='discover'&&!filterOpen&&currentPick?.film.id===active&&nextReelId===id&&!document.hidden&&!providerInFlight(id)&&!providerFresh(providerCache[id]))void loadProvider(id,{auto:true});},650);
}
function cancelSwipe(){reelLikeState=null;clearTimeout(nextPrefetchTimer);reel?.dispose();reel=null;homeCarousel?.dispose();homeCarousel=null;disposeRating?.();disposeRating=null;disposeCommunity?.();disposeCommunity=null;socialAbort?.abort();socialAbort=null;stopPlayback();}
function finishChoice(action,id){
 if(!currentPick||currentPick.film.id!==id)return;
 clearSharedClip();
 if(config&&browse.page>0&&browse.more&&browse.rows.filter(f=>!session.passed.includes(f.id)&&!session.taken.includes(f.id)&&!state.library[f.id]?.hidden&&!state.library[f.id]?.watched).length<=4)void loadBrowse();
 const prev=structuredClone(session);
 undoHistory.push({session:prev,spotlightId,id});if(undoHistory.length>40)undoHistory.shift();lastSwipe=prev;spotlightId=null;feedAnchorId=action==='pass'?nextReelId:null;
 if(action==='pass'){session.passed.push(id);render();}
 else{session.taken.push(id);session.interested.push(id);openDetails(id);}
}
function undoChoice(){
 if(!lastSwipe)return;
 const restore=undoHistory.pop();session=restore?.session||lastSwipe;spotlightId=restore?.spotlightId||null;feedAnchorId=restore?.id||null;lastSwipe=undoHistory.at(-1)?.session||null;
 render();showToast('Previous film restored.');
}
function profileAvatarId(){return profileAvatar(state.profile);}
function headerRender(){
 nav.hidden=page==='auth';
 if(page==='auth'){header.innerHTML=btn(icon('back')+'<span>Profile</span>','auth-back','back-link')+'<h1 class="wordmark">Movio<span>.</span></h1><span></span>';nav.replaceChildren();return;}
 const avatar=btn(avatarGraphic(profileAvatarId()),'avatar-picker','avatar-button','','aria-label="Choose profile avatar" aria-expanded="'+(page==='profile'&&avatarPickerOpen)+'"');
 const search=btn(icon('search',20),'nav','icon-btn header-search','search','aria-label="Search movies"');
 if(page==='details'||page==='import'){
 const label=page==='import'?'Import History':'Movie Details';
 header.innerHTML=btn(icon('back')+'<span>'+esc(page==='import'?'Profile':{library:'My Movies',search:'Search',profile:'Profile',home:'Home',community:'Community'}[backPage]||'Discover')+'</span>','back','back-link','','aria-label="Back"')+'<h1>'+label+'</h1>'+avatar;
 }else{
 const label={home:'Movio',discover:'Discover',community:'Community',search:'Search',library:'My Movies',profile:'Profile'}[page];
 header.innerHTML='<div class="header-leading"><h1 class="'+(page==='home'?'wordmark':'')+'"'+(page==='home'?' aria-label="Movio."':'')+'>'+(page==='home'?'<span class="brand-mark">'+icon('play',25)+'</span>':'')+label+(page==='home'?'<span class="brand-period">.</span>':'')+'</h1>'+(page==='discover'?btn(icon('filter',20),'filters','icon-btn','','aria-label="Edit filters"')+(lastSwipe?btn('Undo','undo','text-button deck-undo','','aria-label="Undo last choice"'):''):'')+'</div><div class="header-actions">'+(page==='search'?'':search)+avatar+'</div>';
 }
 const current=page==='details'?backPage:page==='import'?'profile':page==='search'?'home':page;
 nav.innerHTML=[['home','Home'],['discover','Discover'],['community','Community'],['library','My Movies'],['profile','Profile']].map(([p,label])=>btn(icon(p)+'<span>'+label+'</span>','nav',current===p?'nav-item active':'nav-item',p,current===p?'aria-current="page"':'')).join('');
}
function homeHeroActions(){
 const f=byId(homeSelectedId),host=$('#home-actions');if(page!=='home'||!host||!f)return;
 const key=officialTrailer(providerCache[f.id]?.trailer),saved=!!state.library[f.id]?.watchlist;
 host.innerHTML=(key?link(icon('play',19)+' Official trailer ↗',key,'primary home-trailer'):btn(icon('play',18)+' Movie details & trailer','details','primary home-trailer',f.id))+
 btn(icon('bookmark',19)+(saved?' Saved':' Save'),'home-save','secondary home-save'+(saved?' selected-action':''),f.id,'aria-pressed="'+saved+'" aria-label="'+(saved?'Remove from watchlist':'Save to Watchlist')+'"');
 const status=$('#home-trailer-status');if(status)status.textContent=key?'Opens official source in a new tab.':config?(providerInFlight(f.id)?'Checking for an official trailer…':'Movie details show verified trailer availability.'):'Details are available offline.';
}
function homePage(){
 const g=homeContext(),list=homePool();homeFilms=list;
 if(config&&!g.page&&!g.pending&&!g.error)void loadHome();
 const heroFilms=list.slice(0,7);if(!heroFilms.some(f=>f.id===homeSelectedId))homeSelectedId=heroFilms[0]?.id||null;
 const featured=heroFilms.length?list.filter(f=>f.id!==homeSelectedId):[];
 const cat=HOME_CATEGORIES.map(c=>btn(esc(c),'home-category','home-pill',c,'aria-pressed="'+(c===homeCategory)+'"')).join('');
 const cards=heroFilms.map((f,i)=>'<button class="home-poster" type="button" data-home-card="'+i+'" aria-label="Spotlight '+esc(f.title)+'" data-current="'+(f.id===homeSelectedId)+'">'+artwork(f,'deck-poster')+'<div class="home-poster-shade"></div><div class="home-poster-copy"><div class="home-tags">'+f.genres.slice(0,2).map(x=>'<span>'+esc(x)+'</span>').join('')+'</div><h2>'+esc(f.title)+'</h2><p>'+esc(f.description||[f.year,fmtRuntime(f.runtime)].filter(Boolean).join(' · '))+'</p></div></button>').join('');
 main.innerHTML='<div class="home-categories" aria-label="Movie categories">'+cat+'</div><section class="home-spotlight"><div class="home-section-line"><div><p class="micro">TONIGHT’S PICK</p><h2>Find your next obsession.</h2></div></div>'+
 (heroFilms.length?'<div class="home-carousel" id="home-carousel" tabindex="0" role="region" aria-roledescription="carousel" aria-label="Featured movies"><div class="home-track">'+cards+'</div></div><div class="home-pagination" role="group" aria-label="Choose featured film">'+heroFilms.map((f,i)=>'<button type="button" class="home-dot" data-home-dot="'+i+'" aria-label="Show '+esc(f.title)+'" aria-current="'+(f.id===homeSelectedId)+'"><i></i></button>').join('')+'</div><div id="home-actions" class="home-actions"></div><p id="home-trailer-status" class="home-trailer-status"></p>':'<section class="empty panel"><h3>No films in this category yet.</h3><p class="muted">'+(g.pending?'Looking for films…':'Try another category.')+'</p></section>')+'</section>'+
 '<section class="home-featured"><div class="home-section-line"><div><p class="micro">'+(homeCategory==='New'?'LATEST IN THIS SELECTION':'EXPLORE THE CATALOG')+'</p><h2>'+ (homeCategory==='Popular'?'Featured films':homeCategory==='New'?'Recent releases':esc(homeCategory+' films'))+'</h2></div>'+btn(homeExpanded?'Show less':'See all ›','home-expand','home-more','','aria-expanded="'+homeExpanded+'"')+'</div><div class="home-shelf'+(homeExpanded?' expanded':'')+'">'+featured.slice(0,homeExpanded?36:12).map(f=>'<button class="home-shelf-card" type="button" data-action="details" data-id="'+esc(f.id)+'">'+poster(f)+'<strong>'+esc(f.title)+'</strong><small>'+esc(f.year||'')+(f.genres[0]?' · '+esc(f.genres[0]):'')+'</small></button>').join('')+'</div><p class="footnote home-catalog-status">'+esc(g.error||(!config?'Offline selection':g.pending?'Loading live catalog…':'Movie metadata via TMDB'))+'</p>'+(config&&g.more&&!g.pending?btn(g.error?'Retry catalog':'Load more movies','home-more','secondary full'):'')+'</section>'+
 '<section class="home-genres"><div class="home-section-line"><div><p class="micro">BROWSE</p><h2>Explore by genre</h2></div></div><div class="genre-grid">'+HOME_CATEGORIES.filter(c=>!['Popular','New'].includes(c)).map((c,i)=>btn('<span class="genre-mark">'+icon(['film','star','discover','play'][i%4],22)+'</span><strong>'+esc(c)+'</strong>','home-genre','genre-tile theme-'+(i%4),c)).join('')+'</div></section>';
 if(heroFilms.length){
  const stage=$('#home-carousel');homeCarousel=attachHomeCarousel(stage,{selected:heroFilms.findIndex(f=>f.id===homeSelectedId),onOpen(i){openDetails(heroFilms[i].id);},onSelect(i){homeSelectedId=heroFilms[i].id;homeHeroActions();const art=stage.querySelector('.home-poster[data-current=true] [data-art-id]');if(art){patchArt(art);if(config)requestArt(art);}if(config)void loadProvider(homeSelectedId,{auto:true});}});
  homeHeroActions();if(config&&(!g.pending||g.page))void loadProvider(homeSelectedId,{auto:true});
 }
}
async function verifiedCommunityFilm(id,{blind=false}={}){
 const f=byId(id);if(!f||!config)return null;
 // A starter catalog ID is not a community identity. Only a recent verified
 // Go movie response can supply the canonical numeric TMDB identity/proof.
 let p=providerCache[id];
 if(!providerFresh(p)||!Number.isInteger(p?.tmdbId)||typeof p.communityProof!=='string'){await loadProvider(id);p=providerCache[id];}
 if(!providerFresh(p)||!Number.isInteger(p?.tmdbId)||p.tmdbId<1||typeof p.communityProof!=='string')return null;
 return blind?{id:f.id,title:'Hidden film',tmdbId:p.tmdbId,communityProof:p.communityProof,blind:true}:{...f,tmdbId:p.tmdbId,communityProof:p.communityProof};
}
function showReelLikes(id,info){
 if(page!=='discover'||currentPick?.film.id!==id||!accounts.accountMode||!info?.available)return;
 const button=main.querySelector('[data-action="reel-like"]');if(!button)return;
 reelLikeState={id,owner:accounts.account.id,epoch:accounts.epoch,...info};
 button.setAttribute('aria-pressed',String(info.liked));button.setAttribute('aria-label',(info.liked?'Unlike':'Like')+' this film. '+info.likeCount+' '+(info.likeCount===1?'like':'likes'));
 const label=$('#reel-like-label');if(label)label.textContent=(info.liked?'Liked':'Like')+' '+new Intl.NumberFormat('en',{notation:'compact',maximumFractionDigits:1}).format(info.likeCount);
}
async function patchCommunitySummary(id){
 if(!accounts.accountMode||page!=='discover'||currentPick?.film.id!==id)return;
 socialAbort?.abort();const ctl=new AbortController();socialAbort=ctl;
 const owner=accounts.account.id,epoch=accounts.epoch,eligible=()=>!ctl.signal.aborted&&page==='discover'&&currentPick?.film.id===id&&accounts.accountMode&&accounts.account.id===owner&&accounts.epoch===epoch;
 try{const film=await verifiedCommunityFilm(id,{blind:true});if(!eligible()||!film)return;
 const mod=await import('./social.mjs');if(!eligible())return;
 const [summary,likes]=await Promise.all([mod.getCommunitySummary(film,accounts,{signal:ctl.signal}),mod.getFilmLikes(film,accounts,{signal:ctl.signal})]);if(!eligible())return;
 if(!main.querySelector('[data-action="reel-like"]')?.disabled)showReelLikes(id,likes);
 if(!summary?.available)return;
 const out=$('#reel-community-score');if(out&&Number.isFinite(summary.ratingAverage)&&summary.ratingCount>0)out.textContent=summary.ratingAverage.toFixed(1)+' / 5';
 const c=$('#reel-comment-label');if(c&&Number.isInteger(summary.commentCount)&&summary.commentCount>0)c.textContent=String(summary.commentCount);
 }catch{/* No fake social counts or ratings; interaction remains available. */}
}
async function toggleReelLike(id){
 if(page!=='discover'||currentPick?.film.id!==id)return;
 if(!accounts.accountMode){showToast('Sign in to like films.');goto(accounts.enabled?'auth':'profile');return;}
 const button=main.querySelector('[data-action="reel-like"]');if(!button||button.disabled)return;
 const owner=accounts.account.id,epoch=accounts.epoch,live=()=>button.isConnected&&page==='discover'&&currentPick?.film.id===id&&accounts.accountMode&&accounts.account?.id===owner&&accounts.epoch===epoch;
 button.disabled=true;button.setAttribute('aria-busy','true');
 try{
  const film=await verifiedCommunityFilm(id,{blind:true});if(!live())return;
  if(!film){showToast('This film cannot be verified for likes right now.','error');return;}
  const mod=await import('./social.mjs');if(!live())return;
  const known=reelLikeState?.id===id&&reelLikeState.owner===owner&&reelLikeState.epoch===epoch?reelLikeState:await mod.getFilmLikes(film,accounts);
  if(!live())return;if(!known?.available){showToast('Film likes are unavailable. Try again.','error');return;}
  const result=await mod.setFilmLike(film,accounts,!known.liked);
  if(!live())return;
  if(result?.needsMembership){showToast('Join the community before liking films.');openDiscussion(id,'rating',true);return;}
  if(!result?.available){showToast('Could not update the film like. Try again.','error');return;}
  showReelLikes(id,result);
 }catch{if(live())showToast('Could not update the film like. Try again.','error');}
 finally{if(live()){button.disabled=false;button.removeAttribute('aria-busy');}}
}
async function shareReel(id){
 if(page!=='discover'||currentPick?.film.id!==id)return;
 // Never share a user-supplied private file, profile, raw movie name, or OAuth callback.
 const url=!ownPreview(id)?curatedShareUrl(id,location.href):null;
 if(!url){showToast('Only published spoiler-free clips can be shared.');return;}
 const info={title:'Movio · spoiler-free clip',text:'Guess the movie in this spoiler-free clip.',url};
 try{if(typeof navigator.share==='function'){await navigator.share(info);return;}}
 catch(e){if(e?.name==='AbortError')return;}
 try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);showToast('Spoiler-free link copied.','success');return;}}catch{}
 window.prompt('Copy this spoiler-free clip link:',url);
}
function openDiscussion(id,mode='all',blind=false){
 if(!byId(id))return;
 discussionReturn=page;discussionId=id;discussionMode=mode;discussionBlind=blind;goto('community');
}
function communityPage(){
 if(!discussionId){
 const list=[...new Map([...homePool(),...livePool()].map(f=>[f.id,f])).values()].slice(0,18);
 main.innerHTML='<section class="community-intro"><p class="micro">THE MOVIO CLUB</p><h2>Good films. Better conversations.</h2><p class="muted">Choose a movie to find its discussion and public community ratings. Your private diary stays private.</p>'+btn(icon('search',18)+' Search movies','nav','secondary full','search')+'</section><h3 class="community-heading">Find a film to discuss</h3><div class="community-picker">'+list.map(f=>'<button class="film-row" data-action="discussion" data-id="'+esc(f.id)+'">'+poster(f)+'<span class="row-main"><strong>'+esc(f.title)+'</strong><span>'+esc([f.year,...f.genres.slice(0,1)].filter(Boolean).join(' · '))+'</span></span>'+icon('community',19)+'</button>').join('')+'</div>';return;
 }
 const f=byId(discussionId);if(!f){discussionId=null;communityPage();return;}
 main.innerHTML='<div id="community-host"><div class="section-head community-heading">'+btn(icon('back',20)+' Back','discussion-close','secondary')+'<p class="muted">Loading discussion…</p></div></div>';
 const host=$('#community-host'),scope=accountGeneration,blind=discussionBlind,mode=discussionMode;
 const live=()=>host.isConnected&&scope===accountGeneration&&page==='community'&&discussionId===f.id;
 (async()=>{const mod=await import('./social.mjs');if(!live())return;
  const film=accounts.accountMode?await verifiedCommunityFilm(f.id,{blind}):{id:f.id,title:blind?'Hidden film':f.title,blind};if(!live())return;
  if(!film){host.innerHTML=btn(icon('back',18)+' Back','discussion-close','secondary')+'<p class="notice">This film cannot be verified for community discussion right now. Your private library is unaffected.</p>';return;}
  disposeCommunity=mod.mountCommunity(host,{film,accounts,blind,mode,onClose:()=>act('discussion-close'),onSignIn:()=>accounts.enabled?goto('auth'):goto('profile')});
 })().catch(()=>{if(live())host.innerHTML=btn(icon('back',18)+' Back','discussion-close','secondary')+'<p class="notice">Community is currently unavailable. Your film library is unaffected.</p>';});
}
function chips(){
 let items=[];
 if(intent.max!==null)items.push([intent.inclusive?'At most '+intent.max+'m':'Under '+(intent.max===120?'2h':intent.max+'m'),'clear-max']);
 if(intent.min!==null)items.push([(intent.minInclusive?'At least ':'Over ')+intent.min+'m','clear-min']);
 items.push(...intent.genres.map(x=>[x,'remove-genre',x]),...intent.exclude.map(x=>['No '+x,'remove-exclude',x]),...intent.languages.map(x=>[languages[x]||x,'remove-language',x]),...intent.traits.map(x=>[x,'remove-trait',x]));
 if(intent.rewatch)items.push(['Include watched','clear-rewatch']);
 return (items.length?items.map(([label,a,id])=>btn(esc(label)+' <span aria-hidden="true">×</span>',a,'chip selected',id,'aria-label="Remove '+esc(label)+'"')).join(''):btn('Under 2h','quick-runtime','chip')+btn('Sci-fi','quick-genre','chip','Sci-fi')+btn('Thriller','quick-genre','chip','Thriller'))+btn(icon('plus',16)+' Filter','filters','chip');
}
function selectOptions(options,current){return options.map(([v,l])=>'<option value="'+esc(v)+'" '+(String(v)===String(current)?'selected':'')+'>'+esc(l)+'</option>').join('')}
function pickChecks(arr,values,name){return arr.map(([id,label])=>'<label class="check-chip"><input type="checkbox" name="'+name+'" value="'+esc(id)+'" '+(values.includes(id)?'checked':'')+'><span>'+esc(label)+'</span></label>').join('')}
function filterSheet(){
 return '<section class="panel filter-panel"><div class="section-head"><h2>Fine-tune tonight</h2>'+btn(icon('x',18),'close-filters','icon-btn','','aria-label="Close filters"')+'</div><form id="filter-form"><div class="field-grid"><label>Maximum runtime<input name="max" type="number" min="1" max="1000" placeholder="Any minutes" value="'+esc(intent.max??'')+'"></label><label>Runtime limit<select name="inclusive">'+selectOptions([['no','Under'],['yes','At most']],intent.inclusive?'yes':'no')+'</select></label><label>Minimum runtime<input name="min" type="number" min="1" max="1000" placeholder="Any minutes" value="'+esc(intent.min??'')+'"></label><label>Minimum limit<select name="min-inclusive">'+selectOptions([['no','Over'],['yes','At least']],intent.minInclusive?'yes':'no')+'</select></label></div><fieldset><legend>Genres (any of)</legend><div class="chips">'+pickChecks(genres.map(x=>[x,x]),intent.genres,'genres')+'</div></fieldset><fieldset><legend>Exclude genres</legend><div class="chips">'+pickChecks(genres.map(x=>[x,x]),intent.exclude,'exclude')+'</div></fieldset><fieldset><legend>Original language</legend><div class="chips">'+pickChecks(Object.entries(languages),intent.languages,'languages')+'</div></fieldset><fieldset><legend>Story style</legend><div class="chips">'+pickChecks(traits.map(x=>[x,x]),intent.traits,'traits')+'</div></fieldset><label class="toggle-row"><input type="checkbox" name="rewatch" '+(intent.rewatch?'checked':'')+'> Include films I have watched</label><button class="primary full" type="submit">'+(intent.needsReview?'Apply supported filters only':'Apply filters')+'</button></form></section>';
}
function tunePanel(){
 return '<section class="tune-panel"><p class="micro">CURATE YOUR FEED</p><form id="mood-form" class="mood-box"><label for="mood">What are you in the mood for?</label><div class="mood-input">'+icon('search')+'<input id="mood" name="mood" type="search" maxlength="240" placeholder="Atmospheric sci-fi under two hours" value="'+esc(query)+'"><button type="submit" class="go" aria-label="Find movies">'+icon('check',20)+'</button></div></form><div class="chips session-chips">'+chips()+'</div>'+(intent.warnings.length?'<div class="notice" role="status">'+intent.warnings.map(x=>'<div>'+esc(x)+'</div>').join('')+'</div>':'')+filterSheet()+'</section>';
}
const reelMeta=f=>[f.year,Number.isFinite(f.runtime)?fmtRuntime(f.runtime):'',languages[f.language]||f.language,...f.genres.slice(0,2)].filter(Boolean).join(' · ');
function refreshReelTrailer(id){
 if(page!=='discover'||currentPick?.film.id!==id)return;
 const host=$('#reel-trailer');if(!host)return;
 const key=officialTrailer(providerCache[id]?.trailer);
 const clip=playablePreview(id);const msg=clip?.curated?'Silent excerpt · source in details.':key?'Official trailer available after reveal.':config?(providerInFlight(id)?'Checking official trailer…':'No verified trailer available.'):'Offline · no trailer playback.';
 if(host.textContent!==msg)host.textContent=msg;
}
function blindArt(){
 return '<div class="artwork-stage blind-art" aria-hidden="true"><div class="blind-fallback"><i></i><span></span></div></div>';
}
function discover(){
 if(config)resetBrowseIfNeeded();const pool=livePool();let deck=feedDeck(pool,session);
 if(config&&!browse.page&&!browse.pending&&!browse.error)void loadBrowse();
 const anchor=feedAnchorId&&pool.find(f=>f.id===feedAnchorId);
 if(anchor&&deck[0]?.film.id!==anchor.id){const pick=rankedDeck(intent,state,session,[anchor],1)[0];if(pick)deck=[pick,...deck.filter(x=>x.film.id!==anchor.id)];}
 const spotlight=spotlightId&&byId(spotlightId);if(spotlight)deck=[{film:spotlight,reasons:[ownPreview(spotlight.id)?'You chose this film for a local preview.':'You opened a published spoiler-free clip.']},...deck.filter(p=>p.film.id!==spotlight.id)];
 currentPick=deck[0]||null;
 if(filterOpen){main.innerHTML=tunePanel()+'<p class="footnote" id="catalog-status"></p>';patchCatalogStatus();return;}
 if(!currentPick){
  main.innerHTML='<section class="empty panel"><p class="micro">DISCOVERY</p><h2>No matches right now</h2><p>Try another mood, adjust your filters, or revisit films you passed.</p><div class="stack">'+btn('Review filters','filters','primary full')+btn('Restart this session','restart','secondary full')+btn('Clear tonight’s filters','clear-intent','text-button')+'</div></section><p class="footnote" id="catalog-status"></p>';patchCatalogStatus();return;
 }
 const {film:f,reasons}=currentPick,previous=byId(undoHistory.at(-1)?.id);
 // A pass changes ranking. Preview the actual resulting first pick, not the
 // second item in today's diversity-ranked batch (those need not match).
 const next=feedDeck(pool,{...session,passed:[...session.passed,f.id]},1)[0]?.film;
 nextReelId=next?.id||null;feedAnchorId=f.id;
 const saved=!!state.library[f.id]?.watchlist,clip=playablePreview(f.id),hasClip=!!clip;
 const blindLayer='<div class="blind-layer" aria-hidden="true"><div class="blind-glyph">'+icon('film',52)+'</div><p>NO SPOILERS</p></div>';
 const nextLayer='<aside class="next-preview" inert aria-hidden="true">'+(next?blindLayer:'')+'</aside>'+(previous?'<aside class="previous-preview" inert aria-hidden="true">'+blindLayer+'</aside>':'');
 const rail=btn(icon('heart',24)+'<span id="reel-like-label">Like</span>','reel-like','reel-action reel-like',f.id,'aria-pressed="false" aria-label="Like this film"')+
 btn(icon('community',24)+'<span id="reel-comment-label">Comments</span>','reel-comments','reel-action',f.id,'aria-label="Open film comments"')+
 btn(icon('share',24)+'<span>Share</span>','reel-share','reel-action',f.id,'aria-label="Share spoiler-free clip"'+(!clip?.curated?' aria-disabled="true"':''))+
 btn(icon('bookmark',21)+'<span>'+(saved?'Saved':'Save')+'</span>','reel-save','reel-action reel-secondary-action',f.id,'aria-pressed="'+saved+'" aria-label="'+(saved?'Remove from watchlist':'Save to Watchlist')+'"')+
 btn(icon('star',22)+'<span id="reel-community-score">Rate</span>','reel-rating','reel-action reel-secondary-action',f.id,'aria-label="Open community rating"')+
 btn(icon('right',22)+'<span>Reveal</span>','interested','reel-action reveal-action',f.id,'aria-label="Reveal film details"')+
 btn('<span class="next-chevron" aria-hidden="true">↓</span><span>Next</span>','pass','reel-action reel-next-action',f.id,'aria-label="Pass"');
 const labels='<div class="reel-copy blind-copy '+(hasClip?'playing-copy':'')+'"><div class="reel-kicker"><i></i> SPOILER-FREE DISCOVERY</div><h2>'+ (clip?.curated?'Silent film clip':hasClip?'Your private preview':'What’s the movie?')+'</h2><p class="reel-synopsis">'+(clip?.curated?'Film identity hidden. Right swipe to reveal.':hasClip?'Your authorized local clip.':'No inline clip for this movie. Reveal for trailer availability.')+'</p><div class="reel-links"><span id="reel-trailer" aria-live="polite"></span><button type="button" data-reel-play class="reel-pill" hidden>Play preview</button><button type="button" data-reel-sound class="reel-pill" hidden>Sound off</button></div><small class="player-notice" hidden></small></div>';
 main.innerHTML='<div class="reel-layout blind-layout"><div class="swipe-stack reel-stage">'+nextLayer+'<article id="swipe-card" class="movie-card reel-card blind-card '+(hasClip?'has-clip':'')+'" tabindex="0" aria-label="Hidden movie recommendation. Swipe up for the next film, down for the previous film, or right to reveal."><div class="hero reel-media">'+blindArt(f)+blindLayer+'</div><div class="reel-vignette" aria-hidden="true"></div><span class="swipe-hint" aria-hidden="true"></span>'+labels+'<div class="reel-actions">'+rail+'</div><div class="reel-tail"><span class="tail-line"></span><span>↑ NEXT · → REVEAL</span><span class="tail-line"></span></div>'+(hasClip?'<div class="reel-progress" aria-hidden="true"><i></i></div>':'')+'</article></div><aside class="desktop-context"><p class="micro">MOVIO / DISCOVERY</p><h2>The screening room.</h2><p class="desk-hint">Discover a film without seeing its title first.</p><div class="desk-rule"></div><p class="micro">HOW IT WORKS</p><p class="reason">Swipe up for another film, down to go back, and right to reveal its identity. Published silent, spoiler-free excerpts and authorized private previews play here. Official trailers open from movie details.</p>'+btn('Tune your feed '+icon('filter',16),'filters','secondary desk-tune')+'<p class="footnote" id="catalog-status"></p></aside></div>';patchCatalogStatus();
 const card=$('#swipe-card');
 reel=attachReel(card,{canBack:()=>!!lastSwipe,onStart:stopPlayback,onAdvance:()=>finishChoice('pass',f.id),onBack:undoChoice,onReveal:()=>finishChoice('interested',f.id),onTap:togglePlayback});
 mountPlayback(card,f.id);
 if(config){loadProvider(f.id,{auto:true});scheduleNext(f.id,nextReelId);}refreshReelTrailer(f.id);void patchCommunitySummary(f.id);
}
function rows(fs,{library=false}={}){
 if(!fs.length)return '<div class="empty"><p>No movies here yet.</p>'+btn('Search films','nav','secondary','search')+'</div>';
 return '<div class="list">'+fs.map(f=>{
 const r=state.library[f.id];const date=r?.watchDates?.at(-1);
 return '<button class="film-row" type="button" data-action="details" data-id="'+f.id+'">'+poster(f)+'<div class="row-main"><strong>'+esc(f.title)+'</strong><span>'+esc(f.year+' · '+fmtRuntime(f.runtime)+' · '+(languages[f.language]||f.language||'Language unknown'))+'</span>'+(library&&r?.watched?'<span>'+esc(date?'Watched '+date:'Watched · date not logged')+'</span>':!library?'<span>'+esc(f.director)+'</span>':'')+'</div><span class="row-end">'+(r?.rating?'<span class="rating" aria-label="'+r.rating+' out of 5 stars">★ '+r.rating.toFixed(1)+'</span>':r?.watchlist?icon('bookmark',19):'<span aria-hidden="true">›</span>')+'</span></button>'}).join('')+'</div>';
}
function searchPage(){
 main.innerHTML='<form id="title-search" class="search-box">'+icon('search')+'<input id="film-search" type="search" maxlength="120" placeholder="Search movie titles" aria-label="Search films" aria-describedby="search-help" value="'+esc(searchQuery)+'"><button class="primary" type="submit">Search</button></form><p class="footnote" id="search-help">'+(config?'Search movie titles in the TMDB catalog. The title you enter is sent to TMDB.':'Search titles available offline.')+'</p><p class="search-status muted" id="search-status" role="status"></p><div id="search-results"></div>';
 const input=$('#film-search');
 function change(){
  if(searchQuery===input.value)return;
  const now=performance.now();searchStep=Math.abs(input.value.length-searchQuery.length);searchInterval=searchLastInputAt?now-searchLastInputAt:Infinity;searchLastInputAt=now;
  const oldTerm=searchQuery.trim();searchQuery=input.value;clearTimeout(searchTimer);
  if(searchQuery.trim()!==oldTerm)localSearchLimit=LOCAL_SEARCH_BATCH;
  searchContext(searchQuery.trim());renderSearchResults();queueSearch();
 }
 input.addEventListener('input',e=>{if(!e.isComposing)change();});input.addEventListener('compositionend',change);
 $('#title-search').addEventListener('submit',e=>{e.preventDefault();if(config)void runRemoteSearch();else renderSearchResults();});
 searchContext(searchQuery.trim());renderSearchResults();queueSearch();
}
function searchRowSignature(f){
 const r=state.library[f.id];return JSON.stringify([f.title,f.year,f.runtime,f.language,f.director,r?.rating,!!r?.watchlist]);
}
// Preserve matching row DOM/images while additional results arrive. Loading
// state and pagination never tear down the existing visible result buttons.
function patchSearchList(results,fs,moreRemote,moreLocal,g){
 let list=results.querySelector('.list.search-list'),changed=false;
 if(!list){results.replaceChildren();list=document.createElement('div');list.className='list search-list';results.append(list);changed=true;}
 const old=new Map([...list.children].map(el=>[el.dataset.id,el]));
 for(let i=0;i<fs.length;i++){
  const film=fs[i],signature=searchRowSignature(film);let node=old.get(film.id);
  if(!node||node.dataset.signature!==signature){
   const tpl=document.createElement('template');tpl.innerHTML=rows([film]);node=tpl.content.firstElementChild.firstElementChild;
   node.dataset.signature=signature;changed=true;
  }
  if(list.children[i]!==node){list.insertBefore(node,list.children[i]||null);changed=true;}
 }
 while(list.children.length>fs.length){list.lastElementChild.remove();changed=true;}
 let controls=results.querySelector('.search-controls');
 if(!controls){controls=document.createElement('div');controls.className='stack search-controls';results.append(controls);}
 const html=(moreLocal?btn('Show more local matches','more-local-search','secondary full'):'')+(moreRemote?btn(g.error?'Retry search':'Load more results','more-search','secondary full'):'');
 if(controls.dataset.markup!==html){controls.innerHTML=html;controls.dataset.markup=html;}
 return changed;
}
function renderSearchResults({artChanged=false}={}){
 if(page!=='search'||!$('#search-status'))return;
 const term=normalizeTitle(searchQuery),status=$('#search-status'),results=$('#search-results');
 if(!term){status.textContent='';results.innerHTML='<div class="empty search-empty"><h2>Find your next film</h2><p>Look up a title from any era or genre.</p>'+btn('Explore discovery','nav','secondary','discover')+'</div>';return;}
 const allAvailable=knownTitleMatches(term),available=allAvailable.slice(0,localSearchLimit);
 const g=remoteSearch,loading=config&&!g.error&&(g.pending||!g.page),key=f=>normalizeTitle(f.title)+'|'+f.year+'|'+f.language;
 // Saved IDs beat duplicate provider IDs. Local matches appear immediately;
 // verified live pages refine the same list without hiding usable matches.
 const known=new Map(allAvailable.filter(f=>state.library[f.id]||state.profile.favorites.includes(f.id)).map(f=>[key(f),f]));
 const seen=new Set(),seenIDs=new Set(),fs=[...(remoteSearchSubmitted?g.rows:[]),...available].map(f=>known.get(key(f))||f).filter(f=>{const k=key(f);if(seen.has(k)||seenIDs.has(f.id))return false;seen.add(k);seenIDs.add(f.id);return true;});
 if(!fs.length&&loading&&!g.page){status.textContent='Searching films…';if(!results.querySelector('.search-loading'))results.innerHTML='<div class="search-loading" aria-hidden="true"><i></i><i></i><i></i></div>';return;}
 status.textContent=g.error||(!config?'Showing available offline titles.':loading&&!g.page?'Showing available matches · Searching TMDB…':g.pending?'Loading more films…':'');
 const moreRemote=config&&remoteSearchSubmitted&&g.more&&!g.pending;
 if(!fs.length){results.innerHTML='<div class="empty"><h2>No matching films</h2><p>Try another title or a different spelling.</p></div>'+(moreRemote?btn(g.error?'Retry search':'Load more results','more-search','secondary full'):'');return;}
 const changed=patchSearchList(results,fs,moreRemote,allAvailable.length>localSearchLimit,g);if(changed||artChanged)observeArtwork();
}
function libraryPage(){
 main.innerHTML='<div class="tabs" aria-label="My movie categories">'+['watched','watchlist','ratings'].map((t,i)=>btn(['Watched','Watchlist','Ratings'][i],'library-tab',libraryTab===t?'active':'',t,'aria-pressed="'+(libraryTab===t)+'"')).join('')+'</div><div class="search-box">'+icon('search')+'<input id="library-search" type="search" placeholder="Search '+libraryTab+' movies…" aria-label="Search my movies" value="'+esc(libraryQuery)+'"></div><div id="library-list"></div>';
 renderLibraryResults();$('#library-search').addEventListener('input',e=>{libraryQuery=e.target.value;renderLibraryResults();});
}
function renderLibraryResults(){const fs=searchFilms(libraryQuery,films).filter(f=>libraryTab==='ratings'?state.library[f.id]?.rating:state.library[f.id]?.[libraryTab]).sort((a,b)=>(state.library[b.id]?.updatedAt||'').localeCompare(state.library[a.id]?.updatedAt||''));$('#library-list').innerHTML=rows(fs,{library:true});observeArtwork();}
function providerInFlight(id){return providerPending.has(id+'|'+state.profile.region);}
function providerFresh(p){return p?.region===state.profile.region&&!p.error&&Date.now()-Date.parse(p.checkedAt)<15*60*1000;}
function castSection(f){
 const p=providerCache[f.id],people=Array.isArray(p?.cast)?p.cast.filter(v=>typeof v.name==='string'&&v.name.trim()).slice(0,8):[];
 if(!people.length)return config&&providerInFlight(f.id)?'<p class="muted cast-loading">Checking cast…</p>':'';
 return '<div class="section-head"><h3>Cast</h3><span class="muted cast-credit">TMDB</span></div><div class="cast-strip" tabindex="0" role="list" aria-label="Cast">'+people.map(person=>{
  const photo=imageUrl(person.profile);
  const lookup=typeof person.imdbLookup==='string'&&person.imdbLookup.startsWith('/api/cast-imdb?')?person.imdbLookup:null;
  return '<div class="cast-card" role="listitem">'+(lookup?'<a class="cast-imdb" href="'+esc(lookup)+'" target="_blank" rel="noopener noreferrer" aria-label="Look up '+esc(person.name)+' on IMDb">':'')+'<div class="cast-photo"><span class="cast-initial" aria-hidden="true">'+esc(person.name.trim().split(/\s+/).slice(0,2).map(v=>v[0]).join('').toUpperCase())+'</span>'+(photo?'<img class="cast-image" src="'+esc(photo)+'" alt="" loading="lazy">':'')+'</div><strong>'+esc(person.name)+(lookup?' ↗':'')+'</strong><small>'+esc(person.character||'')+'</small>'+(lookup?'</a>':'')+'</div>';
 }).join('')+'</div>';
}
function watchSection(f){
 const p=providerCache[f.id],fresh=providerFresh(p),offers=fresh&&Array.isArray(p.offers)?p.offers:[],offersLink=fresh?p.link:null,loading=providerInFlight(f.id);
 let status='';
 if(loading)status='<p class="muted">Checking approved metadata provider…</p>';
 else if(p?.region===state.profile.region&&p?.error)status='<p class="muted">'+esc(p.error)+'</p>';
 else if(offers.length)status='<div class="offer-list">'+offers.map(o=>'<div class="offer"><strong>'+esc(o.name)+'</strong><span>'+esc(o.kind)+'</span></div>').join('')+'</div><p class="footnote">Availability by JustWatch via TMDB · Checked '+esc(new Date(p.checkedAt).toLocaleString())+'. Check the provider for final availability.</p>';
 else if(config&&fresh)status='<p class="muted">No verified offers for '+esc(countries[state.profile.region]||state.profile.region)+'.</p>';
 else status='<p class="muted">Live availability unavailable '+(config?'until checked.':'in this offline catalog. No streaming access is implied.')+'</p>';
 return '<h3>Where to watch · '+esc(countries[state.profile.region]||state.profile.region)+'</h3>'+status+(config?btn('Check trailer & availability','provider','secondary full',f.id,loading?'disabled':''):'')+(offers.length&&offersLink?link(icon('play',20)+' Check watching options',offersLink,'primary full'):'')+(p?.trailer?'<p class="footnote">Trailer source: official YouTube listing via TMDB.</p>':'');
}
function patchCastImages(){for(const img of main.querySelectorAll('.cast-image'))if(!img.dataset.bound){img.dataset.bound='1';img.addEventListener('error',()=>img.remove(),{once:true});if(img.complete&&!img.naturalWidth)img.remove();}}
// Movie identity and links come only from the verified Go movie response.
// Do not infer a provider score or slug from a title; the RT entry is explicitly a search.
function verifiedRatingLinks(f){
 const data=providerCache[f.id],raw=data?.externalRatings,tmdb=data?.tmdbId;
 if(!raw||!Number.isInteger(tmdb)||tmdb<1||tmdb>2147483647)return {};
 const parse=(value)=>{
  if(typeof value!=='string'||value.length>1500||!value.startsWith('https://'))return null;
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.hash&&!u.port?u:null;}catch{return null;}
 };
 const imdb=parse(raw.imdbUrl),lb=parse(raw.letterboxdUrl),embed=parse(raw.letterboxdEmbedUrl),rt=parse(raw.rottenTomatoesSearchUrl);
 const exact=(u,host,path)=>u&&u.origin==='https://'+host&&u.pathname===path&&!u.search;
 const out={};
 if(imdb&&imdb.origin==='https://www.imdb.com'&&/^\/title\/tt[0-9]{7,12}\/$/.test(imdb.pathname)&&!imdb.search)out.imdb=imdb.href;
 if(exact(lb,'letterboxd.com','/tmdb/'+tmdb))out.letterboxd=lb.href;
 if(exact(embed,'embed.letterboxd.com','/tmdb/'+tmdb+'/embed-histogram/')&&out.letterboxd)out.embed=embed.href;
 if(rt&&rt.origin==='https://www.rottentomatoes.com'&&rt.pathname==='/search'&&[...rt.searchParams.keys()].length===1&&rt.searchParams.has('search')&&rt.searchParams.get('search').trim()&&rt.searchParams.get('search').length<=400)out.rt=rt.href;
 return out;
}
function ratingSource(name,tag,description,action){
 return '<div class="external-rating-source"><div class="rating-provider '+tag+'" aria-hidden="true">'+(tag==='imdb'?'IMDb':tag==='letterboxd'?'<i></i><i></i><i></i>':'RT')+'</div><div class="rating-provider-copy"><strong>'+name+'</strong><small>'+description+'</small></div>'+action+'</div>';
}
function externalRatingsMarkup(f,urls){
 const absent='<span class="rating-unavailable">Unavailable</span>';
 return '<div class="section-head"><div><p class="micro">MORE PERSPECTIVES</p><h3>Ratings elsewhere</h3></div></div><p class="muted external-rating-note">Ratings are provided by their respective sites.</p><div class="external-rating-list">'+
 ratingSource('IMDb','imdb','Audience ratings',urls.imdb?link('View on IMDb ↗',urls.imdb,'secondary rating-source-link'):absent)+
 ratingSource('Rotten Tomatoes','rt','Search for critic and audience scores',urls.rt?link('Search ↗',urls.rt,'secondary rating-source-link'):absent)+
 ratingSource('Letterboxd','letterboxd','Film community ratings',urls.letterboxd?link('View on Letterboxd ↗',urls.letterboxd,'secondary rating-source-link'):absent)+
 '</div>'+(urls.embed?'<div class="letterboxd-embed-panel" id="letterboxd-embed-panel"><p class="footnote">Load the official ratings widget from Letterboxd. It will connect to their site only when you choose to load it.</p>'+btn('Load Letterboxd rating','letterboxd-rating','secondary full',f.id,'aria-expanded="false" aria-controls="letterboxd-embed-host"')+'<div id="letterboxd-embed-host"></div></div>':'')+
 (!Object.keys(urls).length?'<p class="footnote">'+(providerInFlight(f.id)?'Checking verified rating source links…':'No verified external links available for this film right now.')+'</p>':'');
}
function patchExternalRatings(f){
 if(page!=='details'||detailId!==f.id)return;
 const el=$('#detail-ratings');if(!el)return;
 const urls=verifiedRatingLinks(f),signature=JSON.stringify(urls)+(Object.keys(urls).length?'':String(providerInFlight(f.id)));
 if(el.dataset.ratingLinks===signature)return;
 el.dataset.ratingLinks=signature;el.innerHTML=externalRatingsMarkup(f,urls);
}
function toggleLetterboxd(f){
 if(page!=='details'||detailId!==f.id)return;
 const host=$('#letterboxd-embed-host'),button=main.querySelector('[data-action="letterboxd-rating"]');
 const url=verifiedRatingLinks(f).embed;if(!host||!button||!url)return;
 if(host.querySelector('iframe')){host.replaceChildren();button.textContent='Load Letterboxd rating';button.setAttribute('aria-expanded','false');return;}
 const frame=document.createElement('iframe');frame.title='Letterboxd ratings histogram';frame.className='letterboxd-ratings-frame';
 frame.setAttribute('sandbox','');frame.setAttribute('referrerpolicy','no-referrer');frame.setAttribute('allow',"autoplay 'none'; camera 'none'; microphone 'none'; geolocation 'none'");
 frame.loading='eager';frame.width='100%';frame.height='250';frame.src=url;
 host.replaceChildren(frame);button.textContent='Hide Letterboxd rating';button.setAttribute('aria-expanded','true');
}
function patchDetailsMetadata(id){
 if(page!=='details'||detailId!==id)return;
 const f=byId(id);if(!f)return;
 const heroHost=$('#detail-media'),castHost=$('#detail-cast'),whereHost=$('#detail-where');
 if(heroHost){
  const playable=!!officialTrailer(providerCache[id]?.trailer),control=heroHost.querySelector('.play-trailer,.art-caption');
  if(control&&playable!==control.classList.contains('play-trailer')){
   control.outerHTML=playable?trailerLink(f):'<span class="art-caption">Check trailer below</span>';
  }
 }
 if(f.source==='TMDB'){const metaEl=main.querySelector('.detail-title .meta'),dirEl=main.querySelector('.director-credit');if(metaEl)metaEl.textContent=[f.year,fmtRuntime(f.runtime),languages[f.language]||f.language].filter(Boolean).join(' · ');if(dirEl){dirEl.textContent=f.director?'Directed by '+f.director:'';dirEl.hidden=!f.director;}}
 if(castHost){castHost.innerHTML=castSection(f);castHost.hidden=!castHost.textContent.trim();}
 if(whereHost)whereHost.innerHTML=watchSection(f);
 patchExternalRatings(f);patchScore(id);observeArtwork();patchCastImages();
}
function clipAttribution(f){
 const c=curatedPreview(f.id);if(!c)return '';
 return '<section class="panel clip-attribution"><div class="section-head"><h3>Spoiler-free clip</h3><span class="muted">Silent excerpt</span></div><p>'+esc(c.rights)+'</p><p class="footnote">Verified source: '+link(esc(c.sourceTitle)+' ↗',c.sourceUrl)+'</p>'+btn(icon('play',18)+' View clip in Discover','preview-in-feed','secondary full',f.id)+'</section>';
}
function detailsPage(){
 const f=byId(detailId);if(!f){page=backPage;render();return;}
 const r=state.library[f.id]||{},reasons=detailReason.length?detailReason:rankedDeck({...blankIntent(),rewatch:true},state,{},[f],1)[0]?.reasons||[];
 const cast=castSection(f);
 main.innerHTML='<section class="detail-cover"><div id="detail-media">'+hero(f,true)+'</div><div class="detail-title"><h2>'+esc(f.title)+'</h2><p class="meta">'+esc(f.year+' · '+fmtRuntime(f.runtime)+' · '+(languages[f.language]||f.language||'Language unknown'))+'</p><div class="detail-genres">'+f.genres.map(g=>'<span>'+esc(g)+'</span>').join('')+'</div>'+scoreMarkup(f.id)+'<p class="meta director-credit">Directed by '+esc(f.director)+'</p></div></section><p class="synopsis detail-synopsis">'+esc(f.description)+'</p>'+clipAttribution(f)+'<div class="stack detail-actions">'+btn(icon('bookmark',20)+(r.watchlist?' Saved to watchlist · Remove':' Save to Watchlist'),'watchlist',r.watchlist?'secondary full selected-action':'primary full',f.id,'aria-pressed="'+!!r.watchlist+'"')+btn(icon('check',20)+(r.watched?' Marked watched · Undo':' Mark as watched (unrated)'),'watched',r.watched?'secondary full selected-action':'secondary full',f.id,'aria-pressed="'+!!r.watched+'"')+'<button type="button" class="secondary full" data-action="discussion" data-id="'+esc(f.id)+'">'+icon('community',20)+' Community discussion &amp; ratings</button></div><section id="detail-ratings" class="external-ratings-panel" aria-label="Ratings elsewhere"></section><section id="detail-cast" class="cast-section" '+(!cast?'hidden':'')+'>'+cast+'</section>'+(reasons.length?'<section class="panel reason-box"><h3>Why Movio recommended this</h3><p>'+esc(reasons.join(' '))+'</p></section>':'')+'<section class="where" id="detail-where">'+watchSection(f)+'</section><section class="panel library-edit"><h3>Your diary</h3><form id="movie-form">'+ratingMarkup(r.rating)+'<div class="field-grid date-grid"><label>Log a watch date<input name="date" type="date" max="'+new Date().toISOString().slice(0,10)+'" value=""></label></div>'+(r.watchDates?.length?'<div class="date-list">'+r.watchDates.map(d=>'<span>'+esc(d)+' '+btn('×','delete-date','text-button',d,'aria-label="Remove watch date '+esc(d)+'"')+'</span>').join('')+'</div>':'')+'<label>Private notes<textarea name="review" rows="3" maxlength="10000" placeholder="What stood out to you?">'+esc(r.review||'')+'</textarea></label><button type="submit" class="primary full">Save diary entry</button></form><div class="section-head">'+btn(r.hidden?'Allow recommendations again':'Never recommend this film','hide','text-button',f.id)+btn(icon('heart',18)+(state.profile.favorites.includes(f.id)?' Remove favorite':' Add favorite'),'favorite',state.profile.favorites.includes(f.id)?'secondary selected-action':'secondary',f.id,'aria-pressed="'+state.profile.favorites.includes(f.id)+'"')+'</div></section>';
 const own=document.createElement('details');own.className='local-preview-editor';own.innerHTML='<summary>Your own preview clip</summary><p>Choose a video you have permission to use. It plays on this film’s card in this tab only and never uploads.</p><label>Choose local preview<input id="own-preview" type="file" accept="video/mp4,video/webm,video/quicktime,video/ogg"></label>'+(ownPreview(f.id)?btn('View in feed','preview-in-feed','secondary',f.id)+btn('Remove local preview','remove-preview','text-button',f.id):'');main.append(own);
 disposeRating=connectRating($('#rating-slider'));patchExternalRatings(f);patchCastImages();
}
function profilePrefs(title,field,opts,p){
 const expanded=profileExpanded.has(field);const shown=expanded?opts:opts.filter(([id])=>p[field].includes(id));
 return '<section class="profile-section"><div class="section-head"><h3>'+title+'</h3>'+btn(icon(expanded?'check':'edit',16)+(expanded?' Done':' Edit'),'profile-expand','secondary edit-control',field,'aria-label="'+(expanded?'Done editing ':'Edit ')+esc(title)+'"')+'</div><div class="chips">'+(shown.length?shown.map(([id,label])=>expanded?btn(esc(label),'profile-chip',p[field].includes(id)?'chip selected':'chip',field+'|'+id,'aria-pressed="'+p[field].includes(id)+'"'):'<span class="chip selected static-chip">'+esc(label)+'</span>').join(''):'<span class="muted">None selected yet.</span>')+'</div></section>';
}
function profilePage(){
 const p=state.profile;
 const favoriteFilms=p.favorites.map(byId).filter(Boolean);
 const avatar=profileAvatarId(),name=displayName(p,accounts.account);
 const picker=avatarPickerOpen?'<section class="avatar-picker-panel" id="avatar-picker" aria-label="Choose your avatar"><div class="section-head"><h3>Choose your avatar</h3>'+btn('Done','avatar-picker-close','secondary edit-control')+'</div><div class="avatar-options">'+AVATAR_PRESETS.map(([id,label])=>btn(avatarGraphic(id)+'<span>'+label+'</span>','avatar-select','avatar-option',id,'aria-label="'+label+' avatar" aria-pressed="'+(avatar===id)+'"')).join('')+'</div></section>':'';
 main.innerHTML='<div class="profile-head">'+btn(avatarGraphic(avatar),'avatar-picker','avatar-button profile-avatar','','aria-label="Change avatar" aria-expanded="'+avatarPickerOpen+'"')+'<div class="profile-identity"><strong>'+esc(name)+'</strong><p class="muted">'+esc(countries[p.region]||p.region)+'</p></div>'+btn(icon(profileEditing?'check':'edit',16)+(profileEditing?' Done':' Edit'),'edit-profile','secondary edit-control','','aria-label="'+(profileEditing?'Done editing profile':'Edit Profile')+'"')+'</div>'+picker+'<div id="movio-account"></div>'+
 (profileEditing?'<form id="profile-form" class="panel profile-form"><div class="field-grid"><label>Name<input name="name" maxlength="40" value="'+esc(p.name)+'" placeholder="Your name"></label><label>Watch region<select name="region">'+selectOptions(Object.entries(countries),p.region)+'</select></label></div><button class="primary full" type="submit">Save profile</button></form>':'')+'<h2 class="profile-group-title">Your taste</h2>'+
 [['Favorite Genres','genres',genres.map(x=>[x,x])],['Story Styles','traits',traits.map(x=>[x,x])],['Preferred Languages','languages',Object.entries(languages)],['Avoid / Disliked Genres','avoid',genres.map(x=>[x,x])]].map(([title,field,opts])=>profilePrefs(title,field,opts,p)).join('')+
 '<section class="profile-section"><div class="section-head"><h3>Favorite Films</h3>'+btn(icon('plus',16)+' Add film','nav','secondary edit-control','search','aria-label="Find a film"')+'</div>'+(favoriteFilms.length?'<div class="favorite-strip">'+favoriteFilms.map(f=>'<button type="button" data-action="details" data-id="'+f.id+'" class="favorite-card">'+poster(f)+'<strong>'+esc(f.title)+'</strong><span>'+f.year+'</span></button>').join('')+'</div>':'<p class="muted">Add a favorite from any film’s details to shape your recommendations.</p>')+'</section><h2 class="profile-group-title">Library tools</h2><button class="panel import-link" type="button" data-action="import">'+icon('file',28)+'<span><strong>Letterboxd import</strong><small>Import history from your own ZIP or CSV</small></span><span aria-hidden="true">›</span></button><section class="profile-section"><h3>Import history</h3>'+(state.imports.length?state.imports.slice().reverse().map(b=>'<div class="import-row"><div><strong>'+esc(new Date(b.at).toLocaleDateString())+'</strong><span>'+(b.undone?'Undo completed':'Imported')+'</span></div>'+(b.undone?'':btn('Undo batch','undo-import','secondary edit-control',b.id))+'</div>').join(''):'<p class="muted">No imports yet.</p>')+'</section><section class="panel privacy"><h3>Your data stays yours</h3><p class="muted">'+(accounts.accountMode?'Account mode syncs saved ratings, notes, preferences and import history to your private account. Original import files are not uploaded.':'Guest mode stores your library only in this browser. Clearing browser data removes the guest library.')+'</p><div class="stack">'+btn('Export my data','export','secondary full')+(accounts.accountMode?'':btn('Restore a Movio JSON backup','restore-backup','secondary full')+'<input id="movio-backup-file" type="file" accept="application/json,.json" hidden>'+btn('Delete all local data','delete-data','text-button danger'))+'</div></section><section class="credits"><h3>About Movio</h3><p>The runtime may vary by edition. '+(config?'Online discovery and movie-title search use the TMDB catalog.':'No metadata API connected; artwork, trailers and current offers are unavailable. Your movie library is still available.')+'</p><p>'+(config?'<img class="tmdb-attribution-mark" src="tmdb-attribution.svg" alt="TMDB" width="92"><br>This product uses the TMDB API but is not endorsed or certified by TMDB. ':'TMDB is the optional metadata provider. ')+'Offer data, when checked, is powered by JustWatch. '+link('TMDB','https://www.themoviedb.org')+' · '+link('Letterboxd export','https://letterboxd.com/user/exportdata/')+'</p></section>';
}
function currentPlan(){return importPreview?importPlan(importPreview,state,films):[];}
function importPage(){
 const plan=currentPlan(),counts=Object.fromEntries(['ready','unmatched','duplicate','conflict','skipped'].map(k=>[k,plan.filter(x=>x.status===k).length]));
 const distinct=new Set(plan.filter(x=>x.status==='ready'||x.status==='conflict').map(x=>x.match)).size;
 let content='<h2 class="page-title">Import from Letterboxd</h2><p class="muted">Bring your watched films, ratings and diary into Movio. Files are parsed in this browser and never uploaded.</p><form id="import-form"><label class="upload-box" for="import-file">'+icon('file',32)+'<span><strong>'+esc(importFileName||'Choose your export')+'</strong><small>Letterboxd ZIP or CSV · up to 12 MB</small><small class="choose-file">'+(selectedImportFile?'Choose another file':'Browse files')+'</small></span><input id="import-file" name="file" type="file" accept=".zip,.csv"></label><label class="csv-category">CSV category (if filename is custom)<select id="csv-kind" name="kind">'+selectOptions([['','Detect by filename'],...['watched','ratings','diary','reviews','watchlist'].map(x=>[x,x])],'')+'</select></label><label class="toggle-row"><input type="checkbox" id="notes-opt-in" '+(includeNotes?'checked':'')+'> Include private reviews & diary notes</label><p class="footnote">Off by default. '+(accounts.accountMode?'Imported notes sync to your account.':'Guest notes stay local.')+'</p><button class="secondary full" type="submit" '+(importBusy?'disabled':'')+'>'+ (importBusy?'Reading file…':'Preview import')+'</button></form>';
 if(importError)content+='<div role="alert" class="notice">'+esc(importError)+'</div>';
 if(importSummary)content+='<section class="panel"><h3>Import complete</h3><p>'+importSummary.imported+' records imported · '+importSummary.duplicates+' duplicates skipped · '+importSummary.unmatched+' unmatched · '+importSummary.conflicts+' conflicts kept · '+importSummary.skipped+' skipped</p>'+btn('Open My Movies','nav','primary full','library')+'</section>';
 if(importPreview){
  content+='<section class="panel"><h3>Matched History Preview</h3><p class="muted">'+esc(importPreview.files.join(', '))+'</p><div class="import-count"><strong>'+distinct+'</strong><span> films matched · '+counts.ready+' ready records</span></div><p class="muted">'+counts.unmatched+' unresolved · '+counts.conflict+' conflicts · '+counts.duplicate+' already present · '+importPreview.duplicates+' repeated rows · '+importPreview.invalid+' invalid</p><div class="favorite-strip">'+[...new Set(plan.filter(x=>x.match).map(x=>x.match))].slice(0,8).map(byId).filter(Boolean).map(poster).join('')+'</div><details '+(counts.unmatched||counts.conflict?'open':'')+'><summary>Review matches and conflicts ('+plan.length+')</summary><div class="review-list">'+plan.map((r,n)=>'<div class="review-row"><strong>'+esc(r.title)+(r.year?' ('+r.year+')':'')+'</strong><span class="muted">'+esc(r.kind+' · '+r.status)+'</span>'+(r.status==='conflict'?'<p class="muted">Local value differs. Default: keep the local version.</p>':'')+(!r.match||r.candidates.length>1?'<label>Match title<select data-match="'+n+'"><option value="">Not matched</option>'+selectOptions((r.candidates.length?r.candidates.map(byId):searchFilms(r.title).slice(0,20)).filter(Boolean).map(x=>[x.id,x.title+' ('+x.year+')']),r.match||'')+'</select></label>':'<span class="muted">Matched: '+esc(byId(r.match)?.title)+'</span>')+'<label class="toggle-row"><input data-skip="'+n+'" type="checkbox" '+(r.skip?'checked':'')+'> Skip this record</label></div>').join('')+'</div></details><label class="toggle-row"><input type="checkbox" id="overwrite"> Overwrite conflicting ratings or notes (optional)</label><p class="footnote">Unmatched and invalid records are never added automatically. Changes can be undone in Profile.</p>'+btn('Confirm Import ('+counts.ready+' ready)','confirm-import','primary full','',counts.ready||counts.conflict?'':'disabled')+'</section>';
 }
 content+='<p class="help">'+link('Need help exporting from Letterboxd?','https://letterboxd.com/user/exportdata/')+'</p>';main.innerHTML=content;
}
let selectedImportFile=null;
function authPage(){main.innerHTML='<div id="movio-account"></div>';}
function render({scroll=false,enter=false}={}){
 const retainFeedFocus=page==='discover'&&!!document.activeElement?.closest('.reel-card'),keepHomeHeader=page==='home'&&main.dataset.page==='home'&&header.childElementCount>0;
 refreshFilmIndex();cancelSwipe();main.dataset.page=page;main.parentElement.dataset.page=page;if(!keepHomeHeader)headerRender();({home:homePage,discover,community:communityPage,search:searchPage,library:libraryPage,details:detailsPage,profile:profilePage,import:importPage,auth:authPage})[page]();
 if(page==='profile'||page==='auth')mountAccount($('#movio-account'),accounts,{screen:page==='auth'});
 if(!storageOK){const b=document.createElement('p');b.className='notice';b.textContent='Browser storage unavailable. Your changes may be lost when you close the page.';main.prepend(b);}
 observeArtwork();if(retainFeedFocus)$('#swipe-card')?.focus({preventScroll:true});if(scroll)window.scrollTo({top:0,behavior:'instant'});if(enter&&page!=='discover')enterView(main);
}
function goto(p){if(p!=='profile')avatarPickerOpen=false;if(p!=='search'){clearTimeout(searchTimer);if(remoteSearch.pending){remoteSearch.request?.abort();remoteSearch=freshPages();remoteSearchSubmitted=false;}}page=p;filterOpen=false;render({scroll:true,enter:true});}
function openDetails(id){const f=byId(id);if(!f)return;clearTimeout(searchTimer);if(page==='search'&&remoteSearch.pending){remoteSearch.request?.abort();const g=remoteSearch;remoteSearch={...g,pending:false,request:null};}backPage=page==='details'?backPage:page;detailReason=currentPick?.film.id===id?currentPick.reasons:[];detailId=id;page='details';render({scroll:true,enter:true});if(config)loadProvider(id,{auto:true});}
function resetSession(){session={passed:[],taken:[],interested:[]};lastSwipe=null;undoHistory=[];spotlightId=null;feedAnchorId=null;nextReelId=null;}
function changeIntent(){resetSession();render();}
function updateFilm(id,patch){updateLibrary(state,id,patch);return save();}
async function loadProvider(id,{auto=false}={}){
 if(!config)return;
 const region=state.profile.region,key=id+'|'+region;
 if(providerTasks.has(key))return providerTasks.get(key);
 if(auto&&providerFresh(providerCache[id]))return providerCache[id];
 providerPending.add(key);patchDetailsMetadata(id);
 const task=(async()=>{
  try{const response=await fetch('./api/movie?id='+encodeURIComponent(id)+'&region='+encodeURIComponent(region),{cache:'no-store'});if(!response.ok)throw Error('Provider unavailable. Try again later.');const data=await response.json();if(state.profile.region===region){providerCache[id]=data;if(data.film)refreshFilmIndex();}}
  catch(e){if(state.profile.region===region)providerCache[id]={error:'Could not verify current trailer or availability.',region};}
  finally{providerPending.delete(key);providerTasks.delete(key);}
  if(state.profile.region===region){artNodes(id).forEach(patchArt);patchScore(id);patchDetailsMetadata(id);refreshReelTrailer(id);if(page==='home'&&homeSelectedId===id)homeHeroActions();return providerCache[id];}
 })();
 providerTasks.set(key,task);return task;
}
function act(action,id){
 switch(action){
 case 'home-category':case 'home-genre':if(HOME_CATEGORIES.includes(id)){homeCategory=id;homeSelectedId=null;homeExpanded=false;render({scroll:action==='home-genre',enter:true});}return;
 case 'home-more':void loadHome(true);return;
 case 'home-expand':homeExpanded=!homeExpanded;render();return;
 case 'home-save':if(byId(id)){const ok=updateFilm(id,{watchlist:!state.library[id]?.watchlist});homeHeroActions();if(ok)showToast(state.library[id].watchlist?'Saved to watchlist.':'Removed from watchlist.','success');}return;
 case 'discussion':openDiscussion(id,'all',false);return;
 case 'letterboxd-rating':if(byId(id))toggleLetterboxd(byId(id));return;
 case 'reel-like':void toggleReelLike(id);return;
 case 'reel-share':void shareReel(id);return;
 case 'reel-comments':openDiscussion(id,'comments',true);return;
 case 'reel-rating':openDiscussion(id,'rating',true);return;
 case 'discussion-close':{const p=discussionReturn;discussionId=null;discussionBlind=false;goto(p);return;}
 case 'more-discover':void loadBrowse(true);return;
 case 'more-search':void runRemoteSearch(true);return;
 case 'more-local-search':localSearchLimit+=LOCAL_SEARCH_BATCH;renderSearchResults();return;
 case 'avatar-picker':{const wasProfile=page==='profile';avatarPickerOpen=wasProfile?!avatarPickerOpen:true;if(wasProfile){render();if(avatarPickerOpen)$('#avatar-picker .avatar-option[aria-pressed=true]')?.focus({preventScroll:true});else header.querySelector('.avatar-button')?.focus({preventScroll:true});}else{goto('profile');$('#avatar-picker .avatar-option[aria-pressed=true]')?.focus({preventScroll:true});}return;}
 case 'avatar-picker-close':avatarPickerOpen=false;render();header.querySelector('.avatar-button')?.focus({preventScroll:true});return;
 case 'avatar-select':if(validAvatar(id)){state.profile.avatar=id;const saved=save();render();main.querySelector('[data-action=avatar-select][data-id='+id+']')?.focus({preventScroll:true});if(saved)showToast('Avatar updated.','success');}return;
 case 'nav':if(id!=='discover')clearSharedClip();if(id==='community'){discussionId=null;discussionBlind=false;}goto(id);return;
 case 'auth-screen':if(accounts.enabled&&!accounts.account)goto('auth');return;
 case 'auth-back':goto('profile');return;
 case 'back':goto(page==='import'?'profile':backPage);return;
 case 'filters':filterOpen=!filterOpen;render();return;
 case 'close-filters':filterOpen=false;render();return;
 case 'quick-runtime':intent.max=120;intent.inclusive=false;changeIntent();return;
 case 'quick-genre':intent.genres.push(id);changeIntent();return;
 case 'clear-max':intent.max=null;changeIntent();return;
 case 'clear-min':intent.min=null;changeIntent();return;
 case 'clear-rewatch':intent.rewatch=false;changeIntent();return;
 case 'remove-genre':case 'remove-exclude':case 'remove-language':case 'remove-trait':{let key={'remove-genre':'genres','remove-exclude':'exclude','remove-language':'languages','remove-trait':'traits'}[action];intent[key]=intent[key].filter(x=>x!==id);changeIntent();return;}
 case 'clear-intent':intent=blankIntent();query='';changeIntent();return;
 case 'restart':resetSession();render();return;
 case 'details':openDetails(id);return;
 case 'pass':reel?.next();return;
 case 'interested':if(id===currentPick?.film.id)reel?.reveal();return;
 case 'reel-save':{const saved=!state.library[id]?.watchlist,ok=updateFilm(id,{watchlist:saved});const b=main.querySelector('[data-action="reel-save"]');if(b){b.setAttribute('aria-pressed',String(saved));b.setAttribute('aria-label',saved?'Remove from watchlist':'Save to Watchlist');b.querySelector('span').textContent=saved?'Saved':'Save';}if(ok)showToast(saved?'Saved to watchlist.':'Removed from watchlist.','success');return;}
 case 'preview-in-feed':if(playablePreview(id)){spotlightId=id;goto('discover');}return;
 case 'remove-preview':forgetPreview(id);render();showToast('Local preview removed.');return;
 case 'undo':undoChoice();return;
 case 'library-tab':libraryTab=id;libraryQuery='';render();return;
 case 'watchlist':{const ok=updateFilm(id,{watchlist:!state.library[id]?.watchlist});render();if(ok)showToast(state.library[id].watchlist?'Saved to watchlist.':'Removed from watchlist.','success');return;}
 case 'watched':{let row=state.library[id];if(row?.watched){if(!confirm('Remove watched status, rating and watch dates? Private notes and watchlist will remain.'))return;updateFilm(id,{watched:false,rating:null,watchDates:[]});}else updateFilm(id,{watched:true});render();return;}
 case 'delete-date':updateFilm(detailId,{watchDates:(state.library[detailId]?.watchDates||[]).filter(x=>x!==id)});render();return;
 case 'hide':updateFilm(id,{hidden:!state.library[id]?.hidden});render();showToast(state.library[id].hidden?'Excluded from future recommendations.':'Included in recommendations again.');return;
 case 'favorite':{let f=state.profile.favorites;state.profile.favorites=f.includes(id)?f.filter(x=>x!==id):[...f,id];save();render();return;}
 case 'edit-profile':profileEditing=!profileEditing;render();return;
 case 'profile-expand':if(profileExpanded.has(id))profileExpanded.delete(id);else profileExpanded.add(id);render();return;
 case 'profile-chip':{let [field,value]=id.split('|');let p=state.profile;p[field]=p[field].includes(value)?p[field].filter(x=>x!==value):[...p[field],value];save();render();return;}
 case 'provider':loadProvider(id);return;
 case 'import':importSummary=null;importPreview=null;importEntries=null;importFileName='';importError='';selectedImportFile=null;includeNotes=false;goto('import');return;
 case 'confirm-import':{if(!importPreview)return;const overwrite=!!$('#overwrite')?.checked;if(overwrite&&!confirm('Replace conflicting local ratings or notes?'))return;const next=structuredClone(state);const summary=commitImport(importPreview,next,films,{overwrite});try{persist(next);storageOK=true;state=next;importSummary=summary;}catch{importError='Browser storage is full or unavailable. No imported records were saved; try a smaller export.';render();return;}importPreview=null;importEntries=null;selectedImportFile=null;importFileName='';render();showToast(importSummary.imported+' records imported.');return;}
 case 'undo-import':if(confirm('Undo this import? Any later edits will be kept.')){let out=undoBatch(state,id);save();render();showToast(out.restored+' restored; '+out.preserved+' later edits kept.');}return;
 case 'export':{const json=JSON.stringify(state,null,2);if(!document.dispatchEvent(new CustomEvent('movio:export',{cancelable:true,detail:json})))return;const blob=new Blob([json],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='movio-local-data.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);return;}
 case 'restore-backup':if(!accounts.accountMode)$('#movio-backup-file')?.click();return;
 case 'delete-data':if(accounts.accountMode)return;if(confirm('Delete all Movio ratings, preferences, imports and diary notes on this device? This cannot be undone.')){forgetAllPreviews();resetRemoteContext();state=initialState();resetSession();save();importEntries=null;selectedImportFile=null;importPreview=null;render();showToast('Local data deleted.');}return;
 }
}
document.addEventListener('click',e=>{const accountButton=e.target.closest('[data-movio-account]');if(accountButton&&!accountButton.disabled){if(accountButton.dataset.movioAccount.startsWith('mode-'))accounts.emailInput=String($('#account-email')?.value||'').slice(0,254);accountAction(accounts,accountButton.dataset.movioAccount).catch(()=>showToast('Account action could not finish. Try again.'));return;}const b=e.target.closest('[data-action]');if(b&&!b.disabled)act(b.dataset.action,b.dataset.id);});
document.addEventListener('change',async e=>{
 const el=e.target;
 if(el.id==='own-preview'){
  const file=el.files?.[0];if(!file)return;try{supplyPreview(detailId,file);render();showToast('Local preview attached for this tab.');}catch(err){showToast(err.message);}return;
 }
 if(el.id==='movio-backup-file'){
  const file=el.files[0],operation=accountGeneration;el.value='';if(!file||accounts.accountMode)return;
  try{
   if(file.size>4*1024*1024)throw Error('Use a Movio JSON export smaller than 4 MB.');
   const restored=parseBackup(await file.text());if(accountGeneration!==operation||accounts.accountMode)return;
   const count=Object.keys(restored.library).length;
   if(!confirm('Replace this browser’s guest library with this backup ('+count+' movie records)? Export your current guest data first if you want to keep both. Nothing is uploaded.'))return;
   persist(restored);forgetAllPreviews();resetRemoteContext();state=restored;resetSession();importPreview=null;importEntries=null;selectedImportFile=null;render();showToast('Restored to this browser. No cloud data changed.');
  }catch(err){showToast(err.message||'Could not restore backup. Current data was kept.');}return;
 }
 if(el.id==='import-file'){selectedImportFile=el.files[0]||null;if(selectedImportFile)importFileName=selectedImportFile.name;importEntries=null;importPreview=null;importSummary=null;importError='';const strong=el.parentElement.querySelector('strong');strong.textContent=importFileName||'Choose your export';el.parentElement.querySelector('.choose-file').textContent=selectedImportFile?'Choose another file':'Browse files';}
 else if(el.id==='notes-opt-in'){includeNotes=el.checked;if(importEntries){try{importPreview=previewImport(importEntries,films,{includeNotes});}catch(err){importError=err.message;}render();}}
 else if(el.hasAttribute('data-match')){importPreview.rows[Number(el.dataset.match)].match=el.value||null;render();}
 else if(el.hasAttribute('data-skip')){importPreview.rows[Number(el.dataset.skip)].skip=el.checked;render();}
});
document.addEventListener('submit',async e=>{
 e.preventDefault();const form=e.target;
 if(form.id==='movio-auth-form'){await accountSubmit(accounts,form,e.submitter?.value||(accounts.authMode==='confirm'?'resend':accounts.authMode)).catch(()=>showToast('Account action could not finish. Try again.'));return;}
 const fd=new FormData(form);
 if(form.id==='mood-form'){query=String(fd.get('mood')).trim();intent=parseIntent(query);filterOpen=false;changeIntent();}
 else if(form.id==='filter-form'){if(intent.needsReview&&!confirm('Continue using only the supported filters shown? Unverified criteria will not be applied.'))return;if(intent.needsReview)query='';const max=fd.get('max'),min=fd.get('min');intent={max:max?Number(max):null,min:min?Number(min):null,inclusive:fd.get('inclusive')==='yes',minInclusive:fd.get('min-inclusive')==='yes',genres:fd.getAll('genres'),exclude:fd.getAll('exclude'),languages:fd.getAll('languages'),traits:fd.getAll('traits'),rewatch:fd.has('rewatch'),warnings:[]};if(intent.max!==null&&intent.min!==null&&intent.min>intent.max)intent.warnings.push("Minimum exceeds maximum; no film can satisfy both.");filterOpen=false;changeIntent();}
 else if(form.id==='movie-form'){const prev=state.library[detailId],rating=Number(fd.get('rating'))||null,date=String(fd.get('date')||'');const watchDates=[...new Set([...(prev?.watchDates||[]),...(date?[date]:[])])].sort();const ok=updateFilm(detailId,{rating,watchDates,review:String(fd.get('review')||'')});render();if(ok)showToast('Diary saved.','success');}
 else if(form.id==='profile-form'){const region=String(fd.get('region'));if(!countries[region])return;state.profile.name=cleanName(fd.get('name'));state.profile.region=region;save();profileEditing=false;render();}
 else if(form.id==='import-form'){
  if(!selectedImportFile){importError='Choose a file first.';render();return;}
  const operation=accountGeneration;importBusy=true;importError='';importPreview=null;importSummary=null;const category=String(fd.get('kind')||'');render();
  try{const entries=await readExport(selectedImportFile,category||undefined);if(operation!==accountGeneration)return;importEntries=entries;importPreview=previewImport(importEntries,films,{includeNotes});}catch(err){if(operation!==accountGeneration)return;importEntries=null;importError=err.message;}importBusy=false;render();
 }
});
let lastCloudCheck=0;
function refreshCloudIfSafe(){if(document.visibilityState!=='visible'||!accounts.accountMode||accounts.dirty||accounts.busy||!['profile','library'].includes(page)||profileEditing||avatarPickerOpen||document.activeElement?.matches('input,select,textarea')||Date.now()-lastCloudCheck<30000)return;lastCloudCheck=Date.now();accounts.refresh().catch(()=>{});}
window.addEventListener('focus',refreshCloudIfSafe);document.addEventListener('visibilitychange',refreshCloudIfSafe);setInterval(refreshCloudIfSafe,60000);
window.addEventListener('beforeunload',e=>{if(accounts.dirty){e.preventDefault();e.returnValue='';}});
// A shared clip can be opened in a fresh document or pasted into an existing
// Movio tab. Only an allowlisted opaque clip key is recognized.
window.addEventListener('hashchange',()=>{const clip=curatedClipFromHash(location.hash);if(!clip)return;sharedClip=clip;resetSession();spotlightId=clip.id;goto('discover');});
installPressFeedback();render();
fetch('./api/config',{cache:'default'}).then(r=>r.ok?r.json():{}).then(d=>{accounts.setup(d.account).then(()=>{if(accounts.didReceiveCallback&&!accounts.accountMode&&page!=='auth')goto('auth');}).catch(()=>showToast('Sign-in is unavailable. Guest mode still works.'));config=d.tmdb===true;if(config&&page==='discover')void loadBrowse();if(page==='details'){patchDetailsMetadata(detailId);loadProvider(detailId,{auto:true});}else if(page==='home')render();else if(page==='profile')render();else if(page==='search'){const help=$('#search-help');if(help&&config)help.textContent='Search movie titles in the TMDB catalog. The title you enter is sent to TMDB.';searchContext(searchQuery.trim());renderSearchResults();queueSearch();}else {observeArtwork();if(page==='discover'&&currentPick&&!filterOpen&&config){loadProvider(currentPick.film.id,{auto:true});scheduleNext(currentPick.film.id,nextReelId);}}}).catch(()=>{});
if(!document.documentElement.hasAttribute('data-apk')&&'serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
