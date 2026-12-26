import {films,genres,traits,languages,countries,fmtRuntime} from './catalog.mjs';
import {blankIntent,parseIntent,initialState,emptyProfile,rankedDeck,searchFilms,updateLibrary} from './engine.mjs';
import {readExport,previewImport,importPlan,commitImport,undoBatch} from './importer.mjs';
import {spring,CARD,reducedMotion,installPressFeedback,enterView} from './motion.mjs';
const KEY='movio.local.v1';
const $=s=>document.querySelector(s);
const main=$('#main'), header=$('#header'), nav=$('#nav');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=(name,size=22)=>'<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+({discover:'<circle cx="12" cy="12" r="9"/><path d="m15.5 8.5-2 5-5 2 2-5 5-2Z"/>',search:'<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>',library:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18M17 3v18M3 8h4m-4 8h4M17 8h4m-4 8h4"/>',profile:'<circle cx="12" cy="7.5" r="3.5"/><path d="M4 21v-2a8 8 0 0 1 16 0v2H4Z"/>',filter:'<path d="M3 6h18M3 12h18M3 18h18"/><circle cx="8" cy="6" r="2" fill="#000000"/><circle cx="15" cy="12" r="2" fill="#000000"/><circle cx="10" cy="18" r="2" fill="#000000"/>',back:'<path d="m15 5-7 7 7 7M8 12h13"/>',check:'<path d="m5 12 4 4L19 6"/>',x:'<path d="m6 6 12 12M18 6 6 18"/>',bookmark:'<path d="M6 4h12v17l-6-4-6 4V4Z"/>',play:'<path d="m9 5 11 7-11 7V5Z" fill="currentColor" stroke="none"/>',file:'<path d="M6 3h7l5 5v13H6zM13 3v6h5M9 13h6M9 17h6"/>',plus:'<path d="M12 5v14M5 12h14"/>'}[name]||'')+'</svg>';
let state=initialState(),storageOK=true;
try{const saved=JSON.parse(localStorage.getItem(KEY)||'null');if(saved?.version===1&&saved.profile&&saved.library&&Array.isArray(saved.imports)){state={...saved,profile:{...emptyProfile(),...saved.profile}};}}catch{storageOK=false;}
let page='discover',detailId=null,backPage='discover',detailReason=[],query='',intent=blankIntent(),session={passed:[],taken:[],interested:[]},lastSwipe=null,libraryTab='watched',libraryQuery='',searchQuery='',filterOpen=false,profileEditing=false,importEntries=null,importPreview=null,importFileName='',includeNotes=false,importError='',importSummary=null,importBusy=false,config=false,providerCache={},activeTrailer=false;
const providerPending=new Set();
let currentPick=null,toastTimer;const profileExpanded=new Set();
const showToast=s=>{const t=$('#toast');t.textContent=s;t.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.hidden=true},3500);};
function save(){try{localStorage.setItem(KEY,JSON.stringify(state));storageOK=true;return true;}catch{storageOK=false;showToast('Could not save to this browser. Export before closing.');return false;}}
const byId=id=>films.find(f=>f.id===id);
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
function hero(f,details=false,deck=false){
 const p=providerCache[f.id],trail=p?.trailer;
 return '<div class="hero'+(deck?' ticket-media':'')+'">'+artwork(f,deck?'deck-poster':'backdrop')+(details&&activeTrailer&&trail?'<iframe title="Official trailer of '+esc(f.title)+'" src="https://www.youtube-nocookie.com/embed/'+esc(trail)+'" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>':trail?btn(icon('play',25)+'<span>Play official trailer</span>',details?'play':'details-play','play-trailer',f.id):'<span class="art-caption">'+(config?(details?'Check trailer below':'Trailer availability · view details'):'Trailer unavailable offline')+'</span>')+'</div>';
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
 if(old)old.remove();const img=document.createElement('img');img.alt='';img.decoding='async';img.draggable=false;img.className='film-artwork'+(!isDeck&&!isPoster&&!backdrop?' poster-as-backdrop':isDeck&&!poster?' backdrop-as-poster':'');
 el.dataset.artState='loading';
 img.addEventListener('load',()=>{if(!el.contains(img))return;el.dataset.artState='loaded';setArtCaption(el,true);if(!reducedMotion())spring(0,1,{precision:.015,update:v=>{img.style.opacity=String(Math.max(0,Math.min(1,v)));},done:()=>{img.style.opacity='';}});},{once:true});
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
let swipeCancel=null,swipeLocked=false,swipeDrag=null;
function cancelSwipe(){swipeCancel?.();swipeCancel=null;swipeLocked=false;swipeDrag=null;}
function drawSwipe(card,x,alpha=1){
 if(!card.isConnected)return;card.style.transform='translateX('+x+'px) rotate('+Math.max(-7,Math.min(7,x*.024))+'deg)';card.style.opacity=String(Math.max(0,Math.min(1,alpha)));
 const peek=card.previousElementSibling;if(peek){const t=Math.min(1,Math.abs(x)/(card.clientWidth*.36||100));peek.style.opacity=String(t);peek.style.transform='translateY('+10*(1-t)+'px) scale('+(.96+.04*t)+')';}
 const hint=card.querySelector('.swipe-hint');if(hint){hint.textContent=x>0?'Interested':'Pass';hint.style.opacity=String(Math.min(1,Math.max(0,(Math.abs(x)-20)/60)));}
}
function animateChoice(action,id,from=0,velocity=0){
 const card=$('#swipe-card');
 if(swipeLocked||!currentPick||currentPick.film.id!==id)return;
 if(!card||reducedMotion()){finishChoice(action,id);return;}
 swipeCancel?.();swipeLocked=true;
 const target=(action==='interested'?1:-1)*(card.clientWidth+70);
 swipeCancel=spring(from,target,{preset:CARD,velocity,precision:1.4,update:x=>drawSwipe(card,x,1-.72*Math.min(1,Math.abs(x)/Math.abs(target))),done:()=>{
  swipeLocked=false;swipeCancel=null;if(card.isConnected&&page==='discover')finishChoice(action,id);
 }});
}
function attachSwipe(card,id){
 card.addEventListener('pointerdown',e=>{
  if(swipeLocked||!e.isPrimary||e.button!==0||e.target.closest('button,a,input,iframe'))return;
  swipeCancel?.();drawSwipe(card,0);swipeDrag={id:e.pointerId,x:e.clientX,y:e.clientY,samples:[[performance.now(),e.clientX]],horizontal:false,dx:0};
 });
 card.addEventListener('pointermove',e=>{
  const d=swipeDrag;if(!d||e.pointerId!==d.id)return;
  const dx=e.clientX-d.x,dy=e.clientY-d.y;
  if(!d.horizontal&&Math.max(Math.abs(dx),Math.abs(dy))>9){
   if(Math.abs(dy)>Math.abs(dx)*1.2){swipeDrag=null;return;}
   if(Math.abs(dx)>Math.abs(dy)*1.2){d.horizontal=true;try{card.setPointerCapture(e.pointerId);}catch{}}
  }
  if(d.horizontal){e.preventDefault();d.dx=dx;const now=performance.now();d.samples.push([now,e.clientX]);d.samples=d.samples.filter(([t])=>now-t<110).slice(-8);drawSwipe(card,dx);}
 });
 function settle(e,cancelled){
  const d=swipeDrag;if(!d||e.pointerId!==d.id)return;swipeDrag=null;if(!d.horizontal)return;
  const now=performance.now(),old=d.samples.find(([t])=>now-t>8&&now-t<=135),dx=d.dx;
  const v=old?(e.clientX-old[1])/Math.max(1,now-old[0]):0;
  const accepted=!cancelled&&(Math.abs(dx)>Math.max(40,card.clientWidth*.25)||Math.abs(dx)>32&&Math.abs(v)>.55&&Math.sign(v)===Math.sign(dx));
  if(accepted){animateChoice(dx>0?'interested':'pass',id,dx,Math.max(-1600,Math.min(1600,v*1000)));return;}
  swipeCancel=spring(dx,0,{preset:CARD,velocity:cancelled?0:Math.max(-500,Math.min(500,v*1000)),precision:.6,update:x=>drawSwipe(card,x),done:()=>{drawSwipe(card,0);swipeCancel=null;}});
 }
 card.addEventListener('pointerup',e=>settle(e,false));card.addEventListener('pointercancel',e=>settle(e,true));card.addEventListener('lostpointercapture',e=>{if(e.target===card)settle(e,true);});
 card.addEventListener('dragstart',e=>e.preventDefault());
}
function finishChoice(action,id){
 if(!currentPick||currentPick.film.id!==id)return;
 lastSwipe=structuredClone(session);
 if(action==='pass'){session.passed.push(id);render({enter:true});showToast('Passed for tonight.');}
 else{session.taken.push(id);session.interested.push(id);openDetails(id);}
}
function headerRender(){
 if(page==='details'||page==='import'){
 const label=page==='import'?'Import History':'Movie Details';
 header.innerHTML=btn(icon('back')+'<span>'+esc(page==='import'?'Profile':backPage==='library'?'My Movies':backPage==='search'?'Search':backPage==='profile'?'Profile':'Discover')+'</span>','back','back-link')+'<h1>'+label+'</h1><span></span>';
 }else{
 const label={discover:'Movio',search:'Search',library:'My Movies',profile:'Taste Profile'}[page];
 header.innerHTML=(page==='discover'&&lastSwipe?btn('Undo','undo','text-button deck-undo','','aria-label="Undo last choice"'):'')+'<h1 class="'+(page==='discover'?'wordmark':'')+'">'+label+(page==='discover'?'<span>.</span>':'')+'</h1>'+(page==='discover'?btn(icon('filter'),'filters','icon-btn','','aria-label="Edit filters"'):'<span class="local-badge"><i></i> Local</span>');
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
function discover(){
 const deck=rankedDeck(intent,state,session);currentPick=deck[0]||null;
 let body='<form id="mood-form" class="mood-box"><label for="mood">What are you in the mood for?</label><div class="mood-input">'+icon('search')+'<input id="mood" name="mood" type="search" maxlength="240" placeholder="Atmospheric, slow-burn mystery" value="'+esc(query)+'"><button type="submit" class="go" aria-label="Find movies">'+icon('check',20)+'</button></div></form><div class="chips session-chips">'+chips()+'</div>';
 if(filterOpen)body+=filterSheet();
 if(intent.warnings.length)body+='<div class="notice" role="status">'+intent.warnings.map(x=>'<div>'+esc(x)+'</div>').join('')+'</div>';
 body+='<div class="section-head eyebrow"><span>Tonight’s picks</span><span>'+deck.length+' in this batch</span></div>';
 if(!currentPick){body+='<section class="empty panel"><h2>No matches right now</h2><p>All selected restrictions are still active. Try a different mood, review your filters, or restart the passed films.</p><div class="stack">'+btn('Review filters','filters','primary full')+btn('Restart this session','restart','secondary full')+btn('Clear tonight’s filters','clear-intent','text-button')+'</div></section>'}
 else{
 const {film:f,reasons}=currentPick,next=deck[1]?.film,third=deck[2]?.film;
 const genresLine=film=>'<div class="ticket-genres">'+film.genres.slice(0,3).map(g=>'<span>'+esc(g)+'</span>').join('')+'</div>';
 const side=(film,direction)=>film?'<div class="deck-peek '+direction+'" inert aria-hidden="true">'+artwork(film,'deck-poster')+'</div>':'';
 const behind='<div class="next-preview ticket-card" inert aria-hidden="true">'+(next?hero(next,false,true)+'<div class="movie-info"><h2>'+esc(next.title)+'</h2>'+genresLine(next)+'<p class="ticket-meta">'+next.year+' · '+fmtRuntime(next.runtime)+'</p></div>':'<div class="preview-end">End of this batch</div>')+'</div>';
 body+='<div class="swipe-stack">'+side(third,'peek-left')+side(next,'peek-right')+behind+'<article class="movie-card ticket-card" id="swipe-card" aria-label="Recommendation: '+esc(f.title)+'">'+hero(f,false,true)+'<span class="swipe-hint" aria-hidden="true"></span><div class="movie-info"><button type="button" data-action="details" data-id="'+f.id+'" class="title-button"><h2>'+esc(f.title)+'</h2><span aria-hidden="true">↗</span></button>'+genresLine(f)+'<p class="ticket-meta">'+esc(f.year+' · '+fmtRuntime(f.runtime)+' · '+languages[f.language])+'</p>'+scoreMarkup(f.id)+'<div class="actions two">'+btn(icon('x',18)+' Pass','pass','secondary ticket-pass',f.id)+btn(icon('check',18)+' Interested','interested','primary ticket-yes',f.id)+'</div></div></article></div><div class="under-actions"><span>Swipe or use the buttons</span></div><section class="pick-context"><div class="reason"><strong>Why this:</strong> '+esc(reasons.join(' '))+'</div><p class="synopsis">'+esc(f.description)+'</p></section>';
 }

 body+='<p class="footnote">Curated starter catalog · '+films.length+' films · Ratings and notes stay on this device.' + (config?' Artwork lookups use movie IDs only.':'') + '</p>';main.innerHTML=body;
 const card=$('#swipe-card');if(card)attachSwipe(card,currentPick.film.id);
}
function rows(fs,{library=false}={}){
 if(!fs.length)return '<div class="empty"><p>No movies here yet.</p>'+btn('Search films','nav','text-button','search')+'</div>';
 return '<div class="list">'+fs.map(f=>{
 const r=state.library[f.id];const date=r?.watchDates?.at(-1);
 return '<button class="film-row" type="button" data-action="details" data-id="'+f.id+'">'+poster(f)+'<div class="row-main"><strong>'+esc(f.title)+'</strong><span>'+esc(f.year+' · '+fmtRuntime(f.runtime)+' · '+languages[f.language])+'</span>'+(library&&r?.watched?'<span>'+esc(date?'Watched '+date:'Watched · date not logged')+'</span>':!library?'<span>'+esc(f.director)+'</span>':'')+'</div><span class="row-end">'+(r?.rating?'<span class="rating" aria-label="'+r.rating+' out of 5 stars">★ '+r.rating.toFixed(1)+'</span>':r?.watchlist?icon('bookmark',19):'<span aria-hidden="true">›</span>')+'</span></button>'}).join('')+'</div>';
}
function searchPage(){
 main.innerHTML='<div class="search-box">'+icon('search')+'<input id="film-search" type="search" placeholder="Search title, year or director" aria-label="Search films" value="'+esc(searchQuery)+'"></div><p class="muted" id="search-count"></p><div id="search-results"></div>';
 renderSearchResults();
 $('#film-search').addEventListener('input',e=>{searchQuery=e.target.value;renderSearchResults();});
}
function renderSearchResults(){const fs=searchFilms(searchQuery);$('#search-count').textContent=fs.length+' films in the starter catalog';$('#search-results').innerHTML=rows(fs);observeArtwork();}
function libraryPage(){
 const counts=['watched','watchlist','ratings'].map(t=>films.filter(f=>t==='ratings'?state.library[f.id]?.rating:state.library[f.id]?.[t]).length);
 main.innerHTML='<div class="tabs" aria-label="My movie categories">'+['watched','watchlist','ratings'].map((t,i)=>btn(['Watched','Watchlist','Ratings'][i]+' ('+counts[i]+')','library-tab',libraryTab===t?'active':'',t,'aria-pressed="'+(libraryTab===t)+'"')).join('')+'</div><div class="search-box">'+icon('search')+'<input id="library-search" type="search" placeholder="Search '+libraryTab+' movies…" aria-label="Search my movies" value="'+esc(libraryQuery)+'"></div><div id="library-list"></div>';
 renderLibraryResults();$('#library-search').addEventListener('input',e=>{libraryQuery=e.target.value;renderLibraryResults();});
}
function renderLibraryResults(){const fs=searchFilms(libraryQuery).filter(f=>libraryTab==='ratings'?state.library[f.id]?.rating:state.library[f.id]?.[libraryTab]).sort((a,b)=>(state.library[b.id]?.updatedAt||'').localeCompare(state.library[a.id]?.updatedAt||''));$('#library-list').innerHTML=rows(fs,{library:true});observeArtwork();}
function providerInFlight(id){return providerPending.has(id+'|'+state.profile.region);}
function providerFresh(p){return p?.region===state.profile.region&&!p.error&&Date.now()-Date.parse(p.checkedAt)<15*60*1000;}
function castSection(f){
 const p=providerCache[f.id],people=Array.isArray(p?.cast)?p.cast.filter(v=>typeof v.name==='string'&&v.name.trim()).slice(0,8):[];
 if(!people.length)return config&&providerInFlight(f.id)?'<p class="muted cast-loading">Checking cast…</p>':'';
 return '<div class="section-head"><h3>Cast</h3><span class="muted cast-credit">TMDB</span></div><div class="cast-strip" tabindex="0" role="list" aria-label="Cast">'+people.map(person=>{
  const photo=imageUrl(person.profile);
  return '<div class="cast-card" role="listitem"><div class="cast-photo"><span class="cast-initial" aria-hidden="true">'+esc(person.name.trim().split(/\s+/).slice(0,2).map(v=>v[0]).join('').toUpperCase())+'</span>'+(photo?'<img class="cast-image" src="'+esc(photo)+'" alt="" loading="lazy">':'')+'</div><strong>'+esc(person.name)+'</strong><small>'+esc(person.character||'')+'</small></div>';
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
 if(heroHost&&!activeTrailer){
  const playable=!!providerCache[id]?.trailer,control=heroHost.querySelector('.play-trailer,.art-caption');
  if(control&&playable!==control.classList.contains('play-trailer')){
   control.outerHTML=playable?btn(icon('play',25)+'<span>Play official trailer</span>','play','play-trailer',id):'<span class="art-caption">Check trailer below</span>';
  }
 }
 if(castHost){castHost.innerHTML=castSection(f);castHost.hidden=!castHost.textContent.trim();}
 if(whereHost)whereHost.innerHTML=watchSection(f);
 patchScore(id);observeArtwork();patchCastImages();
}
function detailsPage(){
 const f=byId(detailId);if(!f){page=backPage;render();return;}
 const r=state.library[f.id]||{},reasons=detailReason.length?detailReason:rankedDeck({...blankIntent(),rewatch:true},state,{},[f],1)[0]?.reasons||[];
 const cast=castSection(f);
 main.innerHTML='<section class="detail-cover"><div id="detail-media">'+hero(f,true)+'</div><div class="detail-title"><h2>'+esc(f.title)+'</h2><p class="meta">'+esc(f.year+' · '+fmtRuntime(f.runtime)+' · '+languages[f.language])+'</p><div class="detail-genres">'+f.genres.map(g=>'<span>'+esc(g)+'</span>').join('')+'</div>'+scoreMarkup(f.id)+'<p class="meta director-credit">Directed by '+esc(f.director)+'</p></div></section><p class="synopsis detail-synopsis">'+esc(f.description)+'</p><div class="stack detail-actions">'+btn(icon('bookmark',20)+(r.watchlist?' Saved to watchlist · Remove':' Save to Watchlist'),'watchlist',r.watchlist?'secondary full':'primary full',f.id)+btn(icon('check',20)+(r.watched?' Marked watched · Undo':' Mark as watched (unrated)'),'watched','secondary full',f.id)+'</div><section id="detail-cast" class="cast-section" '+(!cast?'hidden':'')+'>'+cast+'</section>'+(reasons.length?'<section class="panel reason-box"><h3>Why Movio recommended this</h3><p>'+esc(reasons.join(' '))+'</p></section>':'')+'<section class="where" id="detail-where">'+watchSection(f)+'</section><section class="panel library-edit"><h3>Your diary</h3><form id="movie-form"><div class="field-grid"><label>Your rating<select name="rating">'+selectOptions([['','Unrated'],...Array.from({length:10},(_,i)=>[(i+1)/2,(i+1)/2+' / 5'])],r.rating??'')+'</select></label><label>Log a watch date<input name="date" type="date" max="'+new Date().toISOString().slice(0,10)+'" value=""></label></div>'+(r.watchDates?.length?'<div class="date-list">'+r.watchDates.map(d=>'<span>'+esc(d)+' '+btn('×','delete-date','text-button',d,'aria-label="Remove watch date '+esc(d)+'"')+'</span>').join('')+'</div>':'')+'<label>Private notes<textarea name="review" rows="3" maxlength="10000" placeholder="What stood out to you?">'+esc(r.review||'')+'</textarea></label><button type="submit" class="secondary full">Save diary entry</button></form><div class="section-head">'+btn(r.hidden?'Allow recommendations again':'Never recommend this film','hide','text-button',f.id)+btn(state.profile.favorites.includes(f.id)?'Remove favorite':'Add favorite','favorite','text-button',f.id)+'</div></section>';
 patchCastImages();
}
function profilePrefs(title,field,opts,p){
 const expanded=profileExpanded.has(field);const shown=expanded?opts:opts.filter(([id])=>p[field].includes(id));
 return '<section class="profile-section"><div class="section-head"><h3>'+title+'</h3>'+btn(expanded?'Done':'Edit','profile-expand','text-button',field,'aria-label="'+(expanded?'Done editing ':'Edit ')+esc(title)+'"')+'</div><div class="chips">'+(shown.length?shown.map(([id,label])=>expanded?btn(esc(label),'profile-chip',p[field].includes(id)?'chip selected':'chip',field+'|'+id,'aria-pressed="'+p[field].includes(id)+'"'):'<span class="chip selected static-chip">'+esc(label)+'</span>').join(''):'<span class="muted">None selected yet.</span>')+'</div></section>';
}
function profilePage(){
 const p=state.profile, rowsCount=Object.values(state.library).filter(x=>x.watched).length,ratings=Object.values(state.library).filter(x=>x.rating).length;
 const favoriteFilms=p.favorites.map(byId).filter(Boolean);
 main.innerHTML='<div class="profile-head"><div class="avatar">'+esc((p.name||'G').slice(0,1).toUpperCase())+'</div><div><strong>'+esc(p.name||'Guest viewer')+'</strong><p class="muted">'+rowsCount+' watched · '+ratings+' rated · Stored on this device</p></div>'+btn(profileEditing?'Done':'Edit Profile','edit-profile','secondary small')+'</div>'+
 (profileEditing?'<form id="profile-form" class="panel"><div class="field-grid"><label>Name<input name="name" maxlength="40" value="'+esc(p.name)+'" placeholder="Guest viewer"></label><label>Watch region<select name="region">'+selectOptions(Object.entries(countries),p.region)+'</select></label></div><button class="primary full" type="submit">Save profile</button></form>':'<p class="footnote">Watching region: '+esc(countries[p.region]||p.region)+'</p>')+
 [['Favorite Genres','genres',genres.map(x=>[x,x])],['Story Styles','traits',traits.map(x=>[x,x])],['Preferred Languages','languages',Object.entries(languages)],['Avoid / Disliked Genres','avoid',genres.map(x=>[x,x])]].map(([title,field,opts])=>profilePrefs(title,field,opts,p)).join('')+
 '<section class="profile-section"><div class="section-head"><h3>Favorite Films</h3>'+btn('Find a film','nav','text-button','search')+'</div>'+(favoriteFilms.length?'<div class="favorite-strip">'+favoriteFilms.map(f=>'<button type="button" data-action="details" data-id="'+f.id+'" class="favorite-card">'+poster(f)+'<strong>'+esc(f.title)+'</strong><span>'+f.year+'</span></button>').join('')+'</div>':'<p class="muted">Add a favorite from any film’s details to shape your recommendations.</p>')+'</section><button class="panel import-link" type="button" data-action="import">'+icon('file',28)+'<span><strong>Letterboxd import</strong><small>Import history from your own ZIP or CSV</small></span><span aria-hidden="true">›</span></button><section class="profile-section"><h3>Import history</h3>'+(state.imports.length?state.imports.slice().reverse().map(b=>'<div class="import-row"><div><strong>'+esc(new Date(b.at).toLocaleDateString())+'</strong><span>'+b.imported+' records '+(b.undone?'· Undo completed':'imported')+'</span></div>'+(b.undone?'':btn('Undo batch','undo-import','text-button',b.id))+'</div>').join(''):'<p class="muted">No imports yet.</p>')+'</section><section class="panel privacy"><h3>Your data stays yours</h3><p class="muted">Guest mode uses browser storage, not an account or cloud sync. Ratings, notes and imported files are never sent to a server. Clearing browser data removes them.</p><div class="stack">'+btn('Export my data','export','secondary full')+btn('Delete all local data','delete-data','text-button danger')+'</div></section><section class="credits"><h3>About this pilot</h3><p>Movio uses a small hand-curated catalog. The runtime may vary by edition. '+(config?'TMDB provider access is configured.':'No metadata API connected; artwork, trailers and current offers are unavailable. You can still use every local feature.')+'</p><p>'+(config?'<img class="tmdb-attribution-mark" src="tmdb-attribution.svg" alt="TMDB" width="92"><br>This product uses the TMDB API but is not endorsed or certified by TMDB. ':'TMDB is the optional metadata provider. ')+'Offer data, when checked, is powered by JustWatch. '+link('TMDB','https://www.themoviedb.org')+' · '+link('Letterboxd export','https://letterboxd.com/user/exportdata/')+'</p></section>';
}
function currentPlan(){return importPreview?importPlan(importPreview,state,films):[];}
function importPage(){
 const plan=currentPlan(),counts=Object.fromEntries(['ready','unmatched','duplicate','conflict','skipped'].map(k=>[k,plan.filter(x=>x.status===k).length]));
 const distinct=new Set(plan.filter(x=>x.status==='ready'||x.status==='conflict').map(x=>x.match)).size;
 let content='<h2 class="page-title">Import from Letterboxd</h2><p class="muted">Bring your watched films, ratings and diary into Movio. Files are parsed in this browser and never uploaded.</p><form id="import-form"><label class="upload-box" for="import-file">'+icon('file',32)+'<span><strong>'+esc(importFileName||'Choose your export')+'</strong><small>Letterboxd ZIP or CSV · up to 12 MB</small><small class="choose-file">'+(selectedImportFile?'Choose another file':'Browse files')+'</small></span><input id="import-file" name="file" type="file" accept=".zip,.csv"></label><label class="csv-category">CSV category (if filename is custom)<select id="csv-kind" name="kind">'+selectOptions([['','Detect by filename'],...['watched','ratings','diary','reviews','watchlist'].map(x=>[x,x])],'')+'</select></label><label class="toggle-row"><input type="checkbox" id="notes-opt-in" '+(includeNotes?'checked':'')+'> Include private reviews & diary notes</label><p class="footnote">Off by default. Notes stay local; review analysis is not included in this pilot.</p><button class="secondary full" type="submit" '+(importBusy?'disabled':'')+'>'+ (importBusy?'Reading file…':'Preview import')+'</button></form>';
 if(importError)content+='<div role="alert" class="notice">'+esc(importError)+'</div>';
 if(importSummary)content+='<section class="panel"><h3>Import complete</h3><p>'+importSummary.imported+' records imported · '+importSummary.duplicates+' duplicates skipped · '+importSummary.unmatched+' unmatched · '+importSummary.conflicts+' conflicts kept · '+importSummary.skipped+' skipped</p>'+btn('Open My Movies','nav','primary full','library')+'</section>';
 if(importPreview){
  content+='<section class="panel"><h3>Matched History Preview</h3><p class="muted">'+esc(importPreview.files.join(', '))+'</p><div class="import-count"><strong>'+distinct+'</strong><span> films matched · '+counts.ready+' ready records</span></div><p class="muted">'+counts.unmatched+' unresolved · '+counts.conflict+' conflicts · '+counts.duplicate+' already present · '+importPreview.duplicates+' repeated rows · '+importPreview.invalid+' invalid</p><div class="favorite-strip">'+[...new Set(plan.filter(x=>x.match).map(x=>x.match))].slice(0,8).map(byId).filter(Boolean).map(poster).join('')+'</div><details '+(counts.unmatched||counts.conflict?'open':'')+'><summary>Review matches and conflicts ('+plan.length+')</summary><div class="review-list">'+plan.map((r,n)=>'<div class="review-row"><strong>'+esc(r.title)+(r.year?' ('+r.year+')':'')+'</strong><span class="muted">'+esc(r.kind+' · '+r.status)+'</span>'+(r.status==='conflict'?'<p class="muted">Local value differs. Default: keep the local version.</p>':'')+(!r.match||r.candidates.length>1?'<label>Match title<select data-match="'+n+'"><option value="">Not matched</option>'+selectOptions((r.candidates.length?r.candidates.map(byId):searchFilms(r.title).slice(0,20)).filter(Boolean).map(x=>[x.id,x.title+' ('+x.year+')']),r.match||'')+'</select></label>':'<span class="muted">Matched: '+esc(byId(r.match)?.title)+'</span>')+'<label class="toggle-row"><input data-skip="'+n+'" type="checkbox" '+(r.skip?'checked':'')+'> Skip this record</label></div>').join('')+'</div></details><label class="toggle-row"><input type="checkbox" id="overwrite"> Overwrite conflicting ratings or notes (optional)</label><p class="footnote">Unmatched and invalid records are never added automatically. Changes can be undone in Profile.</p>'+btn('Confirm Import ('+counts.ready+' ready)','confirm-import','primary full','',counts.ready||counts.conflict?'':'disabled')+'</section>';
 }
 content+='<p class="help">'+link('Need help exporting from Letterboxd?','https://letterboxd.com/user/exportdata/')+'</p>';main.innerHTML=content;
}
let selectedImportFile=null;
function render({scroll=false,enter=false}={}){
 cancelSwipe();main.dataset.page=page;main.parentElement.dataset.page=page;headerRender();({discover,search:searchPage,library:libraryPage,details:detailsPage,profile:profilePage,import:importPage})[page]();
 if(!storageOK){const b=document.createElement('p');b.className='notice';b.textContent='Browser storage unavailable. Your changes may be lost when you close the page.';main.prepend(b);}
 observeArtwork();if(scroll)window.scrollTo({top:0,behavior:'instant'});if(enter)enterView(main);
}
function goto(p){page=p;filterOpen=false;activeTrailer=false;render({scroll:true,enter:true});}
function openDetails(id,play=false){const f=byId(id);if(!f)return;backPage=page==='details'?backPage:page;detailReason=currentPick?.film.id===id?currentPick.reasons:[];detailId=id;activeTrailer=play;page='details';render({scroll:true,enter:true});if(config)loadProvider(id,{auto:true});}
function resetSession(){session={passed:[],taken:[],interested:[]};lastSwipe=null;}
function changeIntent(){resetSession();render();}
function updateFilm(id,patch){updateLibrary(state,id,patch);save();}
async function loadProvider(id,{auto=false}={}){
 if(!config)return;
 const region=state.profile.region,key=id+'|'+region;
 if(providerPending.has(key)||auto&&providerFresh(providerCache[id]))return;
 providerPending.add(key);patchDetailsMetadata(id);
 try{const response=await fetch('./api/movie?id='+encodeURIComponent(id)+'&region='+encodeURIComponent(region),{cache:'no-store'});if(!response.ok)throw Error('Provider unavailable. Try again later.');const data=await response.json();if(state.profile.region===region)providerCache[id]=data;}
 catch(e){if(state.profile.region===region)providerCache[id]={error:'Could not verify current trailer or availability.',region};}
 finally{providerPending.delete(key);}
 if(state.profile.region===region){artNodes(id).forEach(patchArt);patchScore(id);patchDetailsMetadata(id);}
}
function act(action,id){
 switch(action){
 case 'nav':goto(id);return;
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
 case 'details-play':openDetails(id,true);return;
 case 'play':activeTrailer=!activeTrailer;render();return;
 case 'pass':case 'interested':animateChoice(action,id);return;
 case 'undo':if(lastSwipe){session=lastSwipe;lastSwipe=null;render();showToast('Last choice undone.');}return;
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
 case 'confirm-import':{if(!importPreview)return;const overwrite=!!$('#overwrite')?.checked;if(overwrite&&!confirm('Replace conflicting local ratings or notes?'))return;const next=structuredClone(state);const summary=commitImport(importPreview,next,films,{overwrite});try{localStorage.setItem(KEY,JSON.stringify(next));storageOK=true;state=next;importSummary=summary;}catch{importError='Browser storage is full or unavailable. No imported records were saved; try a smaller export.';render();return;}importPreview=null;importEntries=null;selectedImportFile=null;importFileName='';render();showToast(importSummary.imported+' records imported.');return;}
 case 'undo-import':if(confirm('Undo this import? Any later edits will be kept.')){let out=undoBatch(state,id);save();render();showToast(out.restored+' restored; '+out.preserved+' later edits kept.');}return;
 case 'export':{const json=JSON.stringify(state,null,2);if(!document.dispatchEvent(new CustomEvent('movio:export',{cancelable:true,detail:json})))return;const blob=new Blob([json],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='movio-local-data.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);return;}
 case 'delete-data':if(confirm('Delete all Movio ratings, preferences, imports and diary notes on this device? This cannot be undone.')){state=initialState();resetSession();save();importEntries=null;selectedImportFile=null;importPreview=null;render();showToast('Local data deleted.');}return;
 }
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-action]');if(b&&!b.disabled)act(b.dataset.action,b.dataset.id);});
document.addEventListener('change',e=>{
 const el=e.target;
 if(el.id==='import-file'){selectedImportFile=el.files[0]||null;if(selectedImportFile)importFileName=selectedImportFile.name;importEntries=null;importPreview=null;importSummary=null;importError='';const strong=el.parentElement.querySelector('strong');strong.textContent=importFileName||'Choose your export';el.parentElement.querySelector('.choose-file').textContent=selectedImportFile?'Choose another file':'Browse files';}
 else if(el.id==='notes-opt-in'){includeNotes=el.checked;if(importEntries){try{importPreview=previewImport(importEntries,films,{includeNotes});}catch(err){importError=err.message;}render();}}
 else if(el.hasAttribute('data-match')){importPreview.rows[Number(el.dataset.match)].match=el.value||null;render();}
 else if(el.hasAttribute('data-skip')){importPreview.rows[Number(el.dataset.skip)].skip=el.checked;render();}
});
document.addEventListener('submit',async e=>{
 e.preventDefault();const form=e.target,fd=new FormData(form);
 if(form.id==='mood-form'){query=String(fd.get('mood')).trim();intent=parseIntent(query);filterOpen=false;changeIntent();}
 else if(form.id==='filter-form'){if(intent.needsReview&&!confirm('Continue using only the supported filters shown? Unverified criteria will not be applied.'))return;if(intent.needsReview)query='';const max=fd.get('max'),min=fd.get('min');intent={max:max?Number(max):null,min:min?Number(min):null,inclusive:fd.get('inclusive')==='yes',minInclusive:fd.get('min-inclusive')==='yes',genres:fd.getAll('genres'),exclude:fd.getAll('exclude'),languages:fd.getAll('languages'),traits:fd.getAll('traits'),rewatch:fd.has('rewatch'),warnings:[]};if(intent.max!==null&&intent.min!==null&&intent.min>intent.max)intent.warnings.push("Minimum exceeds maximum; no film can satisfy both.");filterOpen=false;changeIntent();}
 else if(form.id==='movie-form'){const prev=state.library[detailId],rating=fd.get('rating')?Number(fd.get('rating')):null,date=String(fd.get('date')||'');const watchDates=[...new Set([...(prev?.watchDates||[]),...(date?[date]:[])])].sort();updateFilm(detailId,{rating,watchDates,review:String(fd.get('review')||'')});render();showToast('Diary saved.');}
 else if(form.id==='profile-form'){const region=String(fd.get('region'));if(!countries[region])return;state.profile.name=String(fd.get('name')).trim().slice(0,40);state.profile.region=region;save();profileEditing=false;render();}
 else if(form.id==='import-form'){
  if(!selectedImportFile){importError='Choose a file first.';render();return;}
  importBusy=true;importError='';importPreview=null;importSummary=null;const category=String(fd.get('kind')||'');render();
  try{importEntries=await readExport(selectedImportFile,category||undefined);importPreview=previewImport(importEntries,films,{includeNotes});}catch(err){importEntries=null;importError=err.message;}importBusy=false;render();
 }
});
installPressFeedback();render();
fetch('./api/config',{cache:'no-store'}).then(r=>r.ok?r.json():{}).then(d=>{config=d.tmdb===true;if(page==='details'){patchDetailsMetadata(detailId);loadProvider(detailId,{auto:true});}else if(page==='profile')render();else observeArtwork();}).catch(()=>{});
if(!document.documentElement.hasAttribute('data-apk')&&'serviceWorker'in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
