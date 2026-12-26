import {films,genres,traits,languages} from './catalog.mjs';
export const blankIntent = ()=>({max:null, inclusive:false, min:null, minInclusive:false, genres:[],exclude:[],languages:[],traits:[],rewatch:false, needsReview:false, warnings:[]});
const canon = v=>String(v??'').normalize('NFKC').toLowerCase().trim().replace(/[\u2010-\u2015]/g,'-').replace(/\s+/g,' ');
export const normalizeTitle=v=>canon(v).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const escapeReg=s=>s.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');
const matches=(text,word)=>new RegExp('(?:^|[^\\p{L}\\p{N}])'+escapeReg(word)+'(?:$|[^\\p{L}\\p{N}])','iu').test(text);
const wordAlternatives={"sci-fi":["sci-fi","sci fi","science fiction"],"romance":["romance","romantic"],"mystery":["mystery","mysteries"],"comedy":["comedy","funny"],"slow-burn":["slow-burn","slow burn","slow"],"clever":["clever","mind-bending","puzzle","twisty","smart"],"light":["light","feel-good","feel good","easy"],"warm":["warm","heartwarming"],"comforting":["comforting","cozy","cosy"],"tense":["tense","suspenseful","suspense"],"fast-paced":["fast-paced","fast paced","action-packed"],"atmospheric":["atmospheric","moody"],"dialogue-led":["dialogue-led","dialogue driven"],"philosophical":["philosophical","thought-provoking","thought provoking"],"emotional":["emotional","moving"],"dark":["dark","bleak"]};
function alternatives(label){return wordAlternatives[label.toLowerCase()]||[label.toLowerCase()]}
function mentions(s,label){return alternatives(label).some(word=>matches(s,word))}
function negated(s,label){return alternatives(label).some(word=>new RegExp('(?:^|[^\\p{L}])(?:no|not|without|avoid|except|bina)\\s+(?:any\\s+)?'+escapeReg(word)+'(?:$|[^\\p{L}])','iu').test(s))}
const timeWords={one:1,two:2,three:3,four:4,ek:1,do:2,teen:3};
function minutes(num,unit){const v=timeWords[num]??Number(num);return /^(?:h|hour)/.test(unit)?Math.round(v*60):Math.round(v);}
export function parseIntent(text){
 const s=canon(text);const i=blankIntent();
 const expressions=[...s.matchAll(/\b(under|less than|below|shorter than|at most|up to|within|at least|over|more than|longer than)\s+(\d+(?:\.\d+)?|one|two|three|four|ek|do|teen)\s*(hours?|hrs?|h\b|minutes?|mins?|m\b)/g)];
 for(const [,op,num,unit] of expressions){let n=minutes(num,unit);if(!Number.isFinite(n)||n<1||n>1000){i.warnings.push("Check the runtime limit.");continue;}
 if(['at least','over','more than','longer than'].includes(op)){if(i.min===null||n>=i.min){i.min=n;i.minInclusive=op==='at least';}}
 else {const inclusive=['at most','up to','within'].includes(op);if(i.max===null||n<i.max||(n===i.max&&!inclusive)){i.max=n;i.inclusive=inclusive;}} }
 // Recognize shorthand without requiring a language model.
 if(!expressions.length){const sh=s.match(/\b(?:<)\s*(\d+)\s*(h|m)\b/);if(sh)i.max=minutes(sh[1],sh[2]);}
 for(const g of genres){if(negated(s,g))i.exclude.push(g);else if(mentions(s,g))i.genres.push(g)}
 for(const [code,label] of Object.entries(languages))if(matches(s,label.toLowerCase())|| (code==='hi'&&matches(s,'hindi'))) {
 if(negated(s,label)){i.needsReview=true;i.warnings.push("Language exclusions are not supported yet. Review supported filters to proceed.");}else i.languages.push(code);}
 for(const t of traits)if(mentions(s,t)&&!negated(s,t))i.traits.push(t);
 if(/\b(?:rewatch|include watched)\b/.test(s)&&!/\b(?:no|not)\s+rewatch\b/.test(s))i.rewatch=true;
 if(/\b(?:netflix|prime video|disney\+?|hotstar|hulu|dubbed|dubbing|jump scares?|subtitles?|gore|nudity|violence|family.safe|kid.safe)\b/.test(s)){i.needsReview=true;i.warnings.push("Provider, audio or safety requests cannot be verified by the starter catalog. Review supported filters to proceed.");}
 if(/\b(?:around|about|roughly)\s+\w+\s*(?:hours?|h\b|minutes?|m\b)/.test(s))i.warnings.push("Approximate runtime is not a strict filter. Use the runtime picker to narrow results.");
 if(i.genres.length>1&&!/\bor\b/.test(s))i.warnings.push("Multiple genres are treated as any-of. Review the genre chips.");
 if(s&&i.max===null&&i.min===null&&!i.genres.length&&!i.exclude.length&&!i.languages.length&&!i.traits.length&&!i.rewatch&&!i.warnings.length)i.warnings.push("No supported criteria recognized. Try a mood such as atmospheric, comedy or under 2h.");
 return i;
}
export const emptyProfile=()=>({name:'',region:'IN',genres:[],traits:[],languages:[],avoid:[],favorites:[]});
export const initialState=()=>({version:1,profile:emptyProfile(),library:{},imports:[]});
function setOverlap(a,b){return a.reduce((n,x)=>n+(b.includes(x)?1:0),0)}
function similarity(a,b){const aa=[...a.genres,...a.traits,a.language],bb=[...b.genres,...b.traits,b.language];return setOverlap(aa,bb)/(new Set([...aa,...bb]).size||1)}
export function isEligible(f,intent,state,session={}){
 if(intent.needsReview)return false;
 let row=state.library[f.id];
 if(row?.hidden||session.passed?.includes(f.id)||session.taken?.includes(f.id))return false;
 if(row?.watched&&!intent.rewatch)return false;
 if(intent.max!==null&&(Number.isFinite(f.runtime)?(intent.inclusive?f.runtime>intent.max:f.runtime>=intent.max):!(Number.isFinite(f.runtimeMax)&&(intent.inclusive?f.runtimeMax<=intent.max:f.runtimeMax<intent.max))))return false;
 if(intent.min!==null&&(Number.isFinite(f.runtime)?(intent.minInclusive?f.runtime<intent.min:f.runtime<=intent.min):!(Number.isFinite(f.runtimeMin)&&(intent.minInclusive?f.runtimeMin>=intent.min:f.runtimeMin>intent.min))))return false;
 if(intent.languages.length&&!intent.languages.includes(f.language))return false;
 if(intent.genres.length&&!setOverlap(f.genres,intent.genres))return false;
 if(setOverlap(f.genres,[...intent.exclude,...(state.profile.avoid||[])]))return false;
 return true;
}
export function rankedDeck(intent,state,session={},catalog=films,limit=3){
 const profile=state.profile;
 const positives=catalog.filter(f=>(state.library[f.id]?.rating>=4||profile.favorites.includes(f.id)));
 const negatives=catalog.filter(f=>state.library[f.id]?.rating>0&&state.library[f.id].rating<=2);
 const interest=catalog.filter(f=>session.interested?.includes(f.id));
 const passed=catalog.filter(f=>session.passed?.includes(f.id));
 const candidates=catalog.filter(f=>isEligible(f,intent,state,session)).map(f=>{
   const soft=intent.traits.filter(t=>f.traits.includes(t));
   const prefs=[...(profile.genres||[]).filter(x=>f.genres.includes(x)),...(profile.traits||[]).filter(x=>f.traits.includes(x)),...(profile.languages||[]).filter(x=>x===f.language).map(x=>languages[x]||x)];
   const nearest=positives.map(x=>({film:x,score:similarity(x,f)})).sort((a,b)=>b.score-a.score)[0];
   const maxNeg=Math.max(0,...negatives.map(x=>similarity(x,f)));
   const interestScore=Math.max(0,...interest.map(x=>similarity(x,f)));
   const passScore=Math.max(0,...passed.map(x=>similarity(x,f)));
   const score=5*(soft.length/Math.max(1,intent.traits.length))+1.3*prefs.length+(nearest?.score||0)*3-maxNeg*1.8+interestScore-passScore*.7;
   const reasons=[];
   if(soft.length)reasons.push("Matches your "+soft.join(" and ").toLowerCase()+" mood.");
   if(nearest?.score>=.25)reasons.push(profile.favorites.includes(nearest.film.id)?"Shares traits with your favorite "+nearest.film.title+".":"Shares traits with "+nearest.film.title+", which you rated "+state.library[nearest.film.id].rating+"★.");
   if(prefs.length)reasons.push("Fits your preference for "+prefs.slice(0,3).join(", ")+".");
   const hard=[...(intent.max!==null||intent.min!==null?[Number.isFinite(f.runtime)?f.runtime+" minutes":"the requested runtime range"]:[]),...(intent.languages.length?[languages[f.language]||f.language]:[]),...f.genres.filter(g=>intent.genres.includes(g))];
   if(hard.length)reasons.push("Fits your filters: "+hard.join(" · ")+".");
   if(!reasons.length)reasons.push("An unseen "+(f.genres[0]?.toLowerCase()||"film")+" from "+(f.source==="TMDB"?"TMDB":"the starter catalog")+". Rate a favorite to personalize this.");
   return {film:f,score,reasons:reasons.slice(0,2)}
 }).sort((a,b)=>b.score-a.score||Number(b.film.source==="TMDB")-Number(a.film.source==="TMDB")||(a.film.source==="TMDB"&&b.film.source==="TMDB"?0:a.film.id.localeCompare(b.film.id)));
 const picks=[];
 while(candidates.length&&picks.length<limit){
   let bestIndex=0,best=-Infinity;
   for(let n=0;n<candidates.length;n++){let c=candidates[n],adjusted=c.score-(picks.length?Math.max(...picks.map(x=>similarity(x.film,c.film)))*.8:0);if(adjusted>best){best=adjusted;bestIndex=n;}}
   picks.push(candidates.splice(bestIndex,1)[0]);
 }
 return picks.filter(x=>isEligible(x.film,intent,state,session));
}
export function searchFilms(q,catalog=films){
 const s=normalizeTitle(q);if(!s)return catalog;
 return catalog.filter(f=>[f.title,...f.aliases,f.director,String(f.year),...f.genres,languages[f.language]].some(x=>normalizeTitle(x).includes(s))||normalizeTitle(f.title+' '+f.year).includes(s));
}
export function updateLibrary(state,id,patch,stamp=new Date().toISOString()){
 const before=state.library[id]||{watched:false,watchlist:false,hidden:false,rating:null,watchDates:[],review:""};
 const next={...before,...patch,updatedAt:stamp,revision:(before.revision||0)+1};
 if(next.rating!==null&&(!Number.isFinite(next.rating)||next.rating<.5||next.rating>5||next.rating*2%1))throw Error('Rating must be between 0.5 and 5.');
 if(next.rating!==null)next.watched=true;
 if(next.watchDates.length)next.watched=true;
 state.library[id]=next;return next;
}
