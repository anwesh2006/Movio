import {AVATAR_PRESETS, avatarGraphic, validAvatar} from "./avatars.mjs";
import {AccountSync,mountAccount,accountAction,accountSubmit,parseBackup,displayName,profileAvatar,cleanName} from './account.mjs';
import {films as seedFilms,genres,traits,languages,countries,fmtRuntime} from './catalog.mjs';
import {blankIntent,normalizeTitle,parseIntent,initialState,emptyProfile,rankedDeck,searchFilms,updateLibrary} from './engine.mjs';
import {readExport,previewImport,importPlan,commitImport,undoBatch} from './importer.mjs';
import {installPressFeedback,enterView} from './motion.mjs';
import {officialTrailer,attachReel,ratingMarkup,connectRating,ownPreview,supplyPreview,forgetPreview,forgetAllPreviews,mountPlayback,stopPlayback} from './reel.mjs';
import {safeRemoteFilm,discoverParams,fetchCatalogPage,persistedRemoteFilms,restoreRemoteFilms,boundedPageFilms} from './remote-catalog.mjs';
const films=seedFilms.slice();
const KEY='movio.local.v1';
const $=s=>document.querySelector(s);
const main=$('#main'), header=$('#header'), nav=$('#nav');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(name,size=22)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+({discover:'<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',library:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4m-4 8h4M17 8h4m-4 8h4"/>',profile:'<circle cx="12" cy="7.5" r="3.5"/><path d="M4 21v-2a8 8 0 0 1 16 0v2H4Z"/>',filter:'<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2" fill="#000000"/><circle cx="15" cy="12" r="2" fill="#000000"/><circle cx="10" cy="18" r="2" fill="#000000"/>',back:'<path d="m15 5-7 7 7 7M8 12h13"/>',check:'<path d="m5 12 4 4L19 6"/>',x:'<path d="m6 6 12 12M18 6 6 18"/>',bookmark:'<path d="M6 4h12v17l-6-4-6 4V4Z"/>',play:'<path d="m9 5 11 7-11 7V5Z" fill="currentColor" stroke="none"/>',file:'<path d="M6 3h7l5 5v13H6zM13 3v6h5M9 13h6M9 17h6"/>',plus:'<path d="M12 5v14M5 12h14"/>',edit:'<path d="m16 4 4 4M4 20l4-.8L21 6l-4-4L4 15.2 4 20ZM14 5l4 4"/>'}[name]||'')+'</svg>';
let storageOK=true;
function loadGuest(){try{const saved=JSON.parse(localStorage.getItem(KEY)||'null');if(saved?.version===1&&saved.profile&&saved.library&&Array.isArray(saved.imports))return {...saved,profile:{...emptyProfile(),...saved.profile}};}catch{storageOK=false;}return initialState();}
let state=loadGuest(),accountGeneration=0,libraryScope='guest';
const accounts=new AccountSync({loadGuest,applyState(next,mode){
 const scope=mode==='account'?accounts.account.id:'guest';if(scope===libraryScope){state=next;render();return;}
 libraryScope=scope;accountGeneration++;state=next;resetSession();query='';intent=blankIntent();filterOpen=false;profileEditing=false;avatarPickerOpen=false;profileExpanded.clear();detailId=null;detailReason=[];searchQuery='';libraryQuery='';
 selectedImportFile=null;includeNotes=false;importEntries=null;importPreview=null;importSummary=null;importFileName='';importError='';importBusy=false;providerCache={};resetRemoteContext();forgetAllPreviews();
 page='profile';render({scroll:true});
},onStatus(){mountAccount(document.querySelector('#movio-account'),accounts,{screen:page==='auth'});}});
function persist(next){next.remoteFilms=persistedRemoteFilms(next,byId);if(accounts.accountMode){if(!accounts.record(next))throw Error('Unable to store pending edits in this tab.');}else localStorage.setItem(KEY,JSON.stringify(next));}
let page='discover',detailId=null,backPage='discover',detailReason=[],query='',intent=blankIntent(),session={passed:[],taken:[],interested:[]},lastSwipe=null,libraryTab='watched',libraryQuery='',searchQuery='',filterOpen=false,profileEditing=false,importEntries=null,importPreview=null,importFileName='',includeNotes=false,importError='',importSummary=null,importBusy=false,config=false,providerCache={};
const providerPending=new Set();
let currentPick=null,toastTimer;const profileExpanded=new Set();let avatarPickerOpen=false;
const showToast=s=>{const t=$('#toast');t.textContent=s;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true},3500);};
function save(){try{persist(state);storageOK=true;return true;}catch{storageOK=false;showToast('Could not save to this browser. Export before closing.');return false;}}
const byId=id=>films.find(f=>f.id===id);
// Current search/discovery views are ephemeral. Only saved/favorite film descriptors
// travel with the user's own state; no free-form mood, preferences or diary text is
// transmitted in a metadata request. Never convert an actor/title guess into an ID.
function freshPages(key=''){return {key,rows:[],page:0,more:true,pending:false,error:'',request:null};}
let browse=freshPages(),remoteSearch=freshPages(),remoteSearchSubmitted=false,searchTimer=null;
function resetRemoteContext(){clearTimeout(searchTimer);clearTimeout(nextPrefetchTimer);feedAnchorId=null;nextReelId=null;browse.request?.abort();remoteSearch.request?.abort();browse=freshPages();remoteSearch=freshPages();remoteSearchSubmitted=false;searchQuery='';}
function refreshFilmIndex(){
 const all=new Map(seedFilms.map(f=>[f.id,f]));for(const f of [...restoreRemoteFilms(state),...browse.rows,...remoteSearch.rows]){
  const detail=safeRemoteFilm(providerCache[f.id]?.film);all.set(f.id,detail?{...f,...detail}:f);
 }
 films.splice(0,films.length,...all.values());
}
function primeCatalogArt(rows){for(const f of rows)if(imageUrl(f.poster)||imageUrl(f.backdrop))artState.set(f.id,{status:'ready',poster:imageUrl(f.poster),backdrop:imageUrl(f.backdrop),score:f.score});}
function livePool(){
 if(!config)return seedFilms;
 const dynamic=browse.rows.map(f=>({...f,...(safeRemoteFilm(providerCache[f.id]?.film)||{})}));
 // A catalog list carries no exact runtimes; trusted bounds apply only to THIS
 // provider query, never to search results or locally persisted descriptors.
 const pool=[...dynamic,...seedFilms,...restoreRemoteFilms(state)];
 // Prefer a prior interaction's own ID for otherwise indistinguishable rows;
 // keep the liked/disliked films in the ranker's comparison set even when the
 // eligibility filter correctly excludes them as recommendations.
 const key=f=>f.title.toLowerCase()+'|'+(f.year||'')+'|'+f.language,result=new Map();
 const interacted=f=>!!(state.library[f.id]||state.profile.favorites.includes(f.id)||session.passed.includes(f.id)||session.taken.includes(f.id)||session.interested.includes(f.id));
 for(const f of pool){const k=key(f),prev=result.get(k);if(!prev||(!interacted(prev)&&interacted(f)))result.set(k,f);}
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
function queueSearch(){
 clearTimeout(searchTimer);
 const term=searchQuery.trim();
 if(!config||!normalizeTitle(term)||page!=='search')return;
 if(remoteSearch.key===term&&(remoteSearch.pending||remoteSearch.page||remoteSearch.error))return;
 searchTimer=setTimeout(()=>{if(page==='search'&&searchQuery.trim()===term)void runRemoteSearch();},320);
}
async function runRemoteSearch(more=false){
 clearTimeout(searchTimer);
 const term=searchQuery.trim();if(!config||!normalizeTitle(term)||term.length>120||page!=='search')return;
 if(remoteSearch.key!==term){remoteSearch.request?.abort();remoteSearch=freshPages(term);}
 let g=remoteSearch;if(g.pending)return;
 if(!more&&g.page&&!g.error)return;
 if(!more&&g.error){g=freshPages(term);remoteSearch=g;}
 if(!g.more)return;
 remoteSearchSubmitted=true;g.pending=true;g.error='';const ctl=new AbortController();g.request=ctl;renderSearchResults();
 try{const d=await fetchCatalogPage(new URLSearchParams({mode:'search',q:term}),g.page+1,{signal:ctl.signal});if(remoteSearch!==g)return;
 g.rows=boundedPageFilms([...g.rows,...d.films]);g.page=d.page;g.more=d.hasMore;primeCatalogArt(d.films);refreshFilmIndex();}
 catch(e){if(!ctl.signal.aborted)g.error='Online search is unavailable. Showing available titles.';}
 finally{if(remoteSearch===g){g.pending=false;g.request=null;if(page==='search')renderSearchResults();}}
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
 const isDeck=el.dataset.artKind==='deck-poster',isPoster=el.dataset.artKind==='poster';
 const url=isPoster?poster:isDeck?(poster||backdrop):(backdrop||poster),old=el.querySelector('img');
 if(!url){
  if(old)old.remove();el.dataset.artState=entry?.status==='loading'||entry?.status==='queued'?'loading':'unavailable';if(el.dataset.artState==='loading'){const cap=el.parentElement?.querySelector('.art-caption');if(cap)cap.textContent='Loading artwork…';}else setArtCaption(el,false);return;
 }
 if(old?.getAttribute('src')===url)return;
 if(old)old.remove();const img=document.createElement('img');img.alt='';img.decoding='async';img.draggable=false;if('fetchPriority' in img)img.fetchPriority=el.closest('#swipe-card,#detail-media')?'high':'low';img.className='film-artwork'+(!isDeck&&!isPoster&&!backdrop?' poster-as-backdrop':isDeck&&!poster?' backdrop-as-poster':'');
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
 if(config&&'IntersectionObserver'in window)artObserver=new IntersectionObserver(entries=>{for(const e of entries)if(e.isIntersecting){artObserver.unobserve(e.target);requestArt(e.target);}}, {rootMargin:'100px'});
 for(const el of main.querySelectorAll('[data-art-id]')){
  patchArt(el);patchScore(el.dataset.artId);
  if(config){if(artObserver)artObserver.observe(el);else if(el.getBoundingClientRect().top<innerHeight+100)requestArt(el);}
 }
}
let reel=null,disposeRating=null,undoHistory=[],spotlightId=null,feedAnchorId=null,nextReelId=null,nextPrefetchTimer=null;
function scheduleNext(active,id){clearTimeout(nextPrefetchTimer);if(!id||id===active||navigator.connection?.saveData||document.hidden)return;
 nextPrefetchTimer=setTimeout(()=>{if(page==='discover'&&!filterOpen&&currentPick?.film.id===active&&nextReelId===id&&!document.hidden&&!providerInFlight(id)&&!providerFresh(providerCache[id]))void loadProvider(id,{auto:true});},650);
}
function cancelSwipe(){clearTimeout(nextPrefetchTimer);reel?.dispose();reel=null;disposeRating?.();disposeRating=null;stopPlayback();}
function finishChoice(action,id){
 if(!currentPick||currentPick.film.id!==id)return;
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
 if(page==='details'||page==='import'){
 const label=page==='import'?'Import History':'Movie Details';
 header.innerHTML=btn(icon('back')+'<span>'+esc(page==='import'?'Profile':backPage==='library'?'My Movies':backPage==='search'?'Search':backPage==='profile'?'Profile':'Discover')+'</span>','back','back-link','','aria-label="Back"')+'<h1>'+label+'</h1>'+avatar;
 }else{
 const label={discover:'Movio',search:'Search',library:'My Movies',profile:'Profile'}[page];
 header.innerHTML='<div class="header-leading"><h1 class="'+(page==='discover'?'wordmark':'')+'">'+label+(page==='discover'?'<span>.</span>':'')+'</h1>'+(page==='discover'?btn(icon('filter',20),'filters','icon-btn','','aria-label="Edit filters"')+(lastSwipe?btn('Undo','undo','text-button deck-undo','','aria-label="Undo last choice"'):''):'')+'</div>'+avatar;
 }
 const current=page==='details'?backPage:page==='import'?'profile':page;
 nav.innerHTML=[['discover','Discover'],['search','Search'],['library','My Movies'],['profile','Profile']].map(([p,label])=>btn(icon(p)+'<span>'+label+'</span>','nav',current===p?'nav-item active':'nav-item',p,current===p?'aria-current="page"':'')).join('');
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
 const host=$('#reel-trailer');if(!host)return;const f=currentPick.film;
 const html=trailerLink(f,'reel-trailer');if(html){if(host.firstElementChild?.href!==officialTrailer(providerCache[id]?.trailer))host.innerHTML=html;}
 else {const msg=config?(providerInFlight(id)?'Checking trailer…':providerCache[id]?'No verified trailer available':''):'Poster only · offline';if(host.textContent!==msg)host.textContent=msg;}
}
function discover(){
 if(config)resetBrowseIfNeeded();const pool=livePool();let deck=rankedDeck(intent,state,session,pool);
 if(config&&!browse.page&&!browse.pending&&!browse.error)void loadBrowse();
 const anchor=feedAnchorId&&pool.find(f=>f.id===feedAnchorId);
 if(anchor&&deck[0]?.film.id!==anchor.id){const pick=rankedDeck(intent,state,session,[anchor],1)[0];if(pick)deck=[pick,...deck.filter(x=>x.film.id!==anchor.id)];}
 const spotlight=spotlightId&&byId(spotlightId);if(spotlight)deck=[{film:spotlight,reasons:['You chose this film for a local preview.']},...deck.filter(p=>p.film.id!==spotlight.id)];
 currentPick=deck[0]||null;
 if(filterOpen){main.innerHTML=tunePanel()+'<p class="footnote" id="catalog-status"></p>';patchCatalogStatus();return;}
 if(!currentPick){
  main.innerHTML='<section class="empty panel"><p class="micro">DISCOVERY</p><h2>No matches right now</h2><p>Try another mood, adjust your filters, or revisit films you passed.</p><div class="stack">'+btn('Review filters','filters','primary full')+btn('Restart this session','restart','secondary full')+btn('Clear tonight’s filters','clear-intent','text-button')+'</div></section><p class="footnote" id="catalog-status"></p>';patchCatalogStatus();return;
 }
 const {film:f,reasons}=currentPick,previous=byId(undoHistory.at(-1)?.id);
 // A pass changes ranking. Preview the actual resulting first pick, not the
 // second item in today's diversity-ranked batch (those need not match).
 const next=rankedDeck(intent,state,{...session,passed:[...session.passed,f.id]},pool,1)[0]?.film;
 nextReelId=next?.id||null;feedAnchorId=f.id;
 const index=String((session.passed||[]).length+(session.taken||[]).length+1).padStart(2,'0');
 const saved=!!state.library[f.id]?.watchlist;
 const nextLayer='<aside class="next-preview" inert aria-hidden="true" data-preview-id="'+esc(next?.id||'')+'">'+(next?artwork(next,'deck-poster'):'')+'</aside>'+(previous?'<aside class="previous-preview" inert aria-hidden="true">'+artwork(previous,'deck-poster')+'</aside>':'');
 const rail=btn(icon('bookmark',21)+'<span>'+(saved?'Saved':'Save')+'</span>','reel-save','reel-action',f.id,'aria-pressed="'+saved+'" aria-label="'+(saved?'Remove from watchlist':'Save to Watchlist')+'"')+btn(icon('plus',21)+'<span>Details</span>','interested','reel-action',f.id,'aria-label="Interested: open movie details"')+btn('<span class="next-chevron" aria-hidden="true">↓</span><span>Next</span>','pass','reel-action',f.id,'aria-label="Pass"');
 const labels='<div class="reel-copy"><div class="reel-kicker"><i></i> TONIGHT’S PICK <b>/</b> '+esc(index)+'</div><button type="button" class="title-button" data-action="details" data-id="'+esc(f.id)+'"><h2>'+esc(f.title)+'</h2></button><p class="reel-meta">'+esc(reelMeta(f))+'</p>'+scoreMarkup(f.id)+'<p class="reel-synopsis">'+esc(f.description)+'</p><div class="reel-links"><span id="reel-trailer" aria-live="polite">'+trailerLink(f,'reel-trailer')+'</span><button type="button" data-reel-play class="reel-pill" hidden>Play preview</button><button type="button" data-reel-sound class="reel-pill" hidden>Sound off</button></div><small class="player-notice" hidden></small></div>';
 main.innerHTML='<div class="reel-layout"><div class="swipe-stack reel-stage">'+nextLayer+'<article id="swipe-card" class="movie-card reel-card" tabindex="0" aria-label="Recommendation: '+esc(f.title)+'. Swipe up for the next film or use the Next button."><div class="hero reel-media">'+artwork(f,'deck-poster')+'</div><div class="reel-vignette" aria-hidden="true"></div><div class="reel-stamp" aria-hidden="true">M <i></i> DISCOVERY</div><span class="swipe-hint" aria-hidden="true"></span>'+labels+'<div class="reel-actions">'+rail+'</div><div class="reel-tail"><span class="tail-line"></span><span>SWIPE UP FOR NEXT</span><span class="tail-line"></span></div></article></div><aside class="desktop-context"><p class="micro">MOVIO / DISCOVERY</p><h2>The screening room.</h2><p class="desk-hint">One film at a time.</p><div class="desk-rule"></div><p class="micro">WHY THIS PICK</p><p class="reason">'+esc(reasons.join(' '))+'</p>'+(next?'<div class="desk-rule"></div><p class="micro">ON DECK</p><div class="desk-next">'+poster(next)+'<div><strong>'+esc(next.title)+'</strong><p>'+esc(reelMeta(next))+'</p></div></div>':'')+btn('Tune your feed '+icon('filter',16),'filters','secondary desk-tune')+'<p class="footnote" id="catalog-status"></p></aside></div>';patchCatalogStatus();
 const card=$('#swipe-card');
 reel=attachReel(card,{canBack:()=>!!lastSwipe,onStart:stopPlayback,onAdvance:()=>finishChoice('pass',f.id),onBack:undoChoice});
 mountPlayback(card,f.id);
 if(config){loadProvider(f.id,{auto:true});scheduleNext(f.id,nextReelId);}refreshReelTrailer(f.id);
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
 function change(){if(searchQuery===input.value)return;searchQuery=input.value;clearTimeout(searchTimer);remoteSearch.request?.abort();remoteSearch=freshPages();remoteSearchSubmitted=false;refreshFilmIndex();renderSearchResults();queueSearch();}
 input.addEventListener('input',e=>{if(!e.isComposing)change();});input.addEventListener('compositionend',change);
 $('#title-search').addEventListener('submit',e=>{e.preventDefault();if(config)void runRemoteSearch();else renderSearchResults();});
 renderSearchResults();queueSearch();
}
function renderSearchResults(){if(page!=='search'||!$('#search-status'))return;
 const term=normalizeTitle(searchQuery);const status=$('#search-status'),results=$('#search-results');
 if(!term){status.textContent='';results.innerHTML='<div class="empty search-empty"><h2>Find your next film</h2><p>Look up a title from any era or genre.</p>'+btn('Explore discovery','nav','secondary','discover')+'</div>';return;}
 const available=[...seedFilms,...restoreRemoteFilms(state),...browse.rows].filter(f=>[f.title,...f.aliases,f.title+' '+f.year].some(x=>normalizeTitle(x).includes(term)));
 const g=remoteSearch,loading=config&&!g.error&&(g.pending||!g.page),key=f=>normalizeTitle(f.title)+'|'+f.year+'|'+f.language;
 if(loading&&!g.page){status.textContent='Searching films…';results.innerHTML='<div class="search-loading" aria-hidden="true"><i></i><i></i><i></i></div>';return;}
 // One result list. Keep existing saved IDs when a provider row is the same film;
 // otherwise use the live result before any matching cached/offline descriptors.
 const known=new Map(available.filter(f=>state.library[f.id]||state.profile.favorites.includes(f.id)).map(f=>[key(f),f]));
 const seen=new Set(),fs=[...(remoteSearchSubmitted?g.rows:[]),...available].map(f=>known.get(key(f))||f).filter(f=>{const k=key(f);if(seen.has(k))return false;seen.add(k);return true;});
 status.textContent=g.error||(!config?'Showing available offline titles.':g.pending?'Loading more films…':'');
 results.innerHTML=(fs.length?rows(fs):'<div class="empty"><h2>No matching films</h2><p>Try another title or a different spelling.</p></div>')+(config&&remoteSearchSubmitted&&g.more&&!g.pending?btn(g.error?'Retry search':'Load more results','more-search','secondary full'):'');observeArtwork();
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
 patchScore(id);observeArtwork();patchCastImages();
}
function detailsPage(){
 const f=byId(detailId);if(!f){page=backPage;render();return;}
 const r=state.library[f.id]||{},reasons=detailReason.length?detailReason:rankedDeck({...blankIntent(),rewatch:true},state,{},[f],1)[0]?.reasons||[];
 const cast=castSection(f);
 main.innerHTML='<section class="detail-cover"><div id="detail-media">'+hero(f,true)+'</div><div class="detail-title"><h2>'+esc(f.title)+'</h2><p class="meta">'+esc(f.year+' · '+fmtRuntime(f.runtime)+' · '+(languages[f.language]||f.language||'Language unknown'))+'</p><div class="detail-genres">'+f.genres.map(g=>'<span>'+esc(g)+'</span>').join('')+'</div>'+scoreMarkup(f.id)+'<p class="meta director-credit">Directed by '+esc(f.director)+'</p></div></section><p class="synopsis detail-synopsis">'+esc(f.description)+'</p><div class="stack detail-actions">'+btn(icon('bookmark',20)+(r.watchlist?' Saved to watchlist · Remove':' Save to Watchlist'),'watchlist',r.watchlist?'secondary full selected-action':'primary full',f.id)+btn(icon('check',20)+(r.watched?' Marked watched · Undo':' Mark as watched (unrated)'),'watched',r.watched?'secondary full selected-action':'secondary full',f.id)+'</div><section id="detail-cast" class="cast-section" '+(!cast?'hidden':'')+'>'+cast+'</section>'+(reasons.length?'<section class="panel reason-box"><h3>Why Movio recommended this</h3><p>'+esc(reasons.join(' '))+'</p></section>':'')+'<section class="where" id="detail-where">'+watchSection(f)+'</section><section class="panel library-edit"><h3>Your diary</h3><form id="movie-form">'+ratingMarkup(r.rating)+'<div class="field-grid date-grid"><label>Log a watch date<input name="date" type="date" max="'+new Date().toISOString().slice(0,10)+'" value=""></label></div>'+(r.watchDates?.length?'<div class="date-list">'+r.watchDates.map(d=>'<span>'+esc(d)+' '+btn('×','delete-date','text-button',d,'aria-label="Remove watch date '+esc(d)+'"')+'</span>').join('')+'</div>':'')+'<label>Private notes<textarea name="review" rows="3" maxlength="10000" placeholder="What stood out to you?">'+esc(r.review||'')+'</textarea></label><button type="submit" class="primary full">Save diary entry</button></form><div class="section-head">'+btn(r.hidden?'Allow recommendations again':'Never recommend this film','hide','text-button',f.id)+btn(state.profile.favorites.includes(f.id)?'Remove favorite':'Add favorite','favorite',state.profile.favorites.includes(f.id)?'secondary selected-action':'secondary',f.id)+'</div></section>';
 const own=document.createElement('details');own.className='local-preview-editor';own.innerHTML='<summary>Your own preview clip</summary><p>Choose a video you have permission to use. It plays on this film’s card in this tab only and never uploads.</p><label>Choose local preview<input id="own-preview" type="file" accept="video/mp4,video/webm,video/quicktime,video/ogg"></label>'+(ownPreview(f.id)?btn('View in feed','preview-in-feed','secondary',f.id)+btn('Remove local preview','remove-preview','text-button',f.id):'');main.append(own);
 disposeRating=connectRating($('#rating-slider'));patchCastImages();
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
 const retainFeedFocus=page==='discover'&&!!document.activeElement?.closest('.reel-card');
 refreshFilmIndex();cancelSwipe();main.dataset.page=page;main.parentElement.dataset.page=page;headerRender();({discover,search:searchPage,library:libraryPage,details:detailsPage,profile:profilePage,import:importPage,auth:authPage})[page]();
 if(page==='profile'||page==='auth')mountAccount($('#movio-account'),accounts,{screen:page==='auth'});
 if(!storageOK){const b=document.createElement('p');b.className='notice';b.textContent='Browser storage unavailable. Your changes may be lost when you close the page.';main.prepend(b);}
 observeArtwork();if(retainFeedFocus)$('#swipe-card')?.focus({preventScroll:true});if(scroll)window.scrollTo({top:0,behavior:'instant'});if(enter&&page!=='discover')enterView(main);
}
function goto(p){if(p!=='profile')avatarPickerOpen=false;if(p!=='search'){clearTimeout(searchTimer);if(remoteSearch.pending){remoteSearch.request?.abort();remoteSearch=freshPages();remoteSearchSubmitted=false;}}page=p;filterOpen=false;render({scroll:true,enter:true});}
function openDetails(id){const f=byId(id);if(!f)return;clearTimeout(searchTimer);backPage=page==='details'?backPage:page;detailReason=currentPick?.film.id===id?currentPick.reasons:[];detailId=id;page='details';render({scroll:true,enter:true});if(config)loadProvider(id,{auto:true});}
function resetSession(){session={passed:[],taken:[],interested:[]};lastSwipe=null;undoHistory=[];spotlightId=null;feedAnchorId=null;nextReelId=null;}
function changeIntent(){resetSession();render();}
function updateFilm(id,patch){updateLibrary(state,id,patch);save();}
async function loadProvider(id,{auto=false}={}){
 if(!config)return;
 const region=state.profile.region,key=id+'|'+region;
 if(providerPending.has(key)||auto&&providerFresh(providerCache[id]))return;
 providerPending.add(key);patchDetailsMetadata(id);
 try{const response=await fetch('./api/movie?id='+encodeURIComponent(id)+'&region='+encodeURIComponent(region),{cache:'no-store'});if(!response.ok)throw Error('Provider unavailable. Try again later.');const data=await response.json();if(state.profile.region===region){providerCache[id]=data;if(data.film)refreshFilmIndex();}}
 catch(e){if(state.profile.region===region)providerCache[id]={error:'Could not verify current trailer or availability.',region};}
 finally{providerPending.delete(key);}
 if(state.profile.region===region){artNodes(id).forEach(patchArt);patchScore(id);patchDetailsMetadata(id);refreshReelTrailer(id);}
}
function act(action,id){
 switch(action){
 case 'more-discover':void loadBrowse(true);return;
 case 'more-search':void runRemoteSearch(true);return;
 case 'avatar-picker':{const wasProfile=page==='profile';avatarPickerOpen=wasProfile?!avatarPickerOpen:true;if(wasProfile){render();if(avatarPickerOpen)$('#avatar-picker .avatar-option[aria-pressed=true]')?.focus({preventScroll:true});else header.querySelector('.avatar-button')?.focus({preventScroll:true});}else{goto('profile');$('#avatar-picker .avatar-option[aria-pressed=true]')?.focus({preventScroll:true});}return;}
 case 'avatar-picker-close':avatarPickerOpen=false;render();header.querySelector('.avatar-button')?.focus({preventScroll:true});return;
 case 'avatar-select':if(validAvatar(id)){state.profile.avatar=id;const saved=save();render();main.querySelector('[data-action=avatar-select][data-id='+id+']')?.focus({preventScroll:true});if(saved)showToast('Avatar updated.');}return;
 case 'nav':goto(id);return;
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
 case 'interested':finishChoice('interested',id);return;
 case 'reel-save':{const saved=!state.library[id]?.watchlist;updateFilm(id,{watchlist:saved});const b=main.querySelector('[data-action="reel-save"]');if(b){b.setAttribute('aria-pressed',String(saved));b.setAttribute('aria-label',saved?'Remove from watchlist':'Save to Watchlist');b.querySelector('span').textContent=saved?'Saved':'Save';}showToast(saved?'Saved to watchlist.':'Removed from watchlist.');return;}
 case 'preview-in-feed':if(ownPreview(id)){spotlightId=id;goto('discover');}return;
 case 'remove-preview':forgetPreview(id);render();showToast('Local preview removed.');return;
 case 'undo':undoChoice();return;
 case 'library-tab':libraryTab=id;libraryQuery='';render();return;
 case 'watchlist':updateFilm(id,{watchlist:!state.library[id]?.watchlist});render();showToast(state.library[id].watchlist?'Saved to watchlist.':'Removed from watchlist.');return;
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
 else if(form.id==='movie-form'){const prev=state.library[detailId],rating=Number(fd.get('rating'))||null,date=String(fd.get('date')||'');const watchDates=[...new Set([...(prev?.watchDates||[]),...(date?[date]:[])])].sort();updateFilm(detailId,{rating,watchDates,review:String(fd.get('review')||'')});render();showToast('Diary saved.');}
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
installPressFeedback();render();
fetch('./api/config',{cache:'no-store'}).then(r=>r.ok?r.json():{}).then(d=>{accounts.setup(d.account).then(()=>{if(accounts.didReceiveCallback&&!accounts.accountMode&&page!=='auth')goto('auth');}).catch(()=>showToast('Sign-in is unavailable. Guest mode still works.'));config=d.tmdb===true;if(config)void loadBrowse();if(page==='details'){patchDetailsMetadata(detailId);loadProvider(detailId,{auto:true});}else if(page==='profile')render();else if(page==='search'){const help=$('#search-help');if(help&&config)help.textContent='Search movie titles in the TMDB catalog. The title you enter is sent to TMDB.';renderSearchResults();queueSearch();}else {observeArtwork();if(page==='discover'&&currentPick&&!filterOpen&&config){loadProvider(currentPick.film.id,{auto:true});scheduleNext(currentPick.film.id,nextReelId);}}}).catch(()=>{});
if(!document.documentElement.hasAttribute('data-apk')&&'serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
