// Movio community: separate authenticated, normalized RPCs; never reads private diary state.
// A film must carry a verified numeric TMDB identity from Go's /api/movie response.
import {AVATAR_PRESETS,avatarGraphic,validAvatar} from './avatars.mjs';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const PAGE=20, MAX_BODY=1000, TTL=15000;
const integer=(v,min=0)=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min;
const movieId=film=>integer(film?.tmdbId,1)&&film.tmdbId<=2147483647?film.tmdbId:null;
const proof=film=>typeof film?.communityProof==='string'&&film.communityProof.length<=512?film.communityProof:null;
const half=v=>typeof v==='number'&&Number.isFinite(v)&&v>=.5&&v<=5&&Number.isInteger(v*2);
const count=v=>integer(v)?v:null;
const aliasClean=v=>typeof v==='string'?Array.from(v.trim().replace(/\s+/g,' ')).slice(0,40).join(''):'';
export function validateAlias(alias){
 if(typeof alias!=='string'||Array.from(alias.trim()).length>40||new TextEncoder().encode(alias.trim()).length>160)return false;
 if(!alias.trim())return true;
 // Avoid accidentally sharing an email, link, or arbitrary markup as a public display alias.
 return /^[\p{L}\p{N} _.-]+$/u.test(alias)&&alias.trim().toLowerCase()!=='anonymous viewer'&&!/www\./i.test(alias);
}
function validBody(body){return typeof body==='string'&&body.trim().length>0&&Array.from(body.trim()).length<=MAX_BODY&&new TextEncoder().encode(body.trim()).length<=4000;}
function scope(accounts){
 if(!accounts?.accountMode||!accounts.account?.id||typeof accounts.api!=='function')return null;
 return {uid:accounts.account.id,epoch:accounts.epoch};
}
function live(accounts,s){return !!s&&accounts.accountMode&&accounts.account?.id===s.uid&&accounts.epoch===s.epoch;}
function abortSignal(signal){if(signal?.aborted)throw new DOMException('Aborted','AbortError');}
const fail=()=>new Error('Community response unavailable');
async function rpc(accounts,s,name,args,signal){
 abortSignal(signal);if(!live(accounts,s))throw fail();
 const result=await accounts.api('rpc/'+name,{method:'POST',body:JSON.stringify(args),...(signal?{signal}:{})});
 abortSignal(signal);if(!live(accounts,s))throw fail();return result;
}
function one(rows){if(!Array.isArray(rows)||rows.length!==1||!rows[0]||typeof rows[0]!=='object')throw fail();return rows[0];}
function summaryOf(rows){
 const v=one(rows),commentCount=count(v.comment_count),ratingCount=count(v.rating_count);
 if(commentCount===null||ratingCount===null)throw fail();
 const ratingAverage=v.average_rating===null?null:(typeof v.average_rating==='number'&&Number.isFinite(v.average_rating)&&v.average_rating>=.5&&v.average_rating<=5?v.average_rating:null);
 if(ratingCount>0&&ratingAverage===null)throw fail();
 if(v.own_rating!==null&&!half(v.own_rating))throw fail();
 return {available:true,ratingAverage:ratingCount?ratingAverage:null,ratingCount,commentCount,ownRating:v.own_rating};
}
function profileOf(rows){
 if(!Array.isArray(rows)||rows.length>1)throw fail();
 if(!rows.length)return {alias:'',avatar:'',optedIn:false};
 const v=one(rows);
 return {alias:typeof v.alias==='string'?aliasClean(v.alias):'',avatar:validAvatar(v.avatar)?v.avatar:'',optedIn:v.opted_in===true};
}
function rowsOf(rows,parent){
 if(!Array.isArray(rows)||rows.length>PAGE)throw fail();
 return rows.map(v=>{
  if(!v||!integer(v.id,1)||v.parent_id!==parent||!integer(v.like_count)||!integer(v.reply_count))throw fail();
  if(v.deleted===true)return {id:v.id,parent_id:parent,deleted:true,reply_count:v.reply_count};
  if(typeof v.body!=='string'||Array.from(v.body).length>MAX_BODY||typeof v.alias!=='string')throw fail();
  return {id:v.id,parent_id:parent,deleted:false,body:v.body,spoiler:v.spoiler===true,alias:aliasClean(v.alias)||'Anonymous viewer',avatar:validAvatar(v.avatar)?v.avatar:null,
   created_at:typeof v.created_at==='string'?v.created_at:'',updated_at:typeof v.updated_at==='string'?v.updated_at:'',mine:v.mine===true,
   like_count:v.like_count,liked:v.liked===true,reply_count:v.reply_count,reported:v.reported===true};
 });
}
const summaryCache=new WeakMap();
function bucket(accounts,s){
 let v=summaryCache.get(accounts);
 if(!v||v.uid!==s.uid||v.epoch!==s.epoch){v={...s,items:new Map()};summaryCache.set(accounts,v);}return v.items;
}
function invalidate(accounts,s,id){if(live(accounts,s)){const b=bucket(accounts,s);b.set(id,{at:0,value:null,version:(b.get(id)?.version||0)+1});}}
async function readSummary(film,accounts,s,signal){
 const id=movieId(film);if(!id||!live(accounts,s))throw fail();
 const cache=bucket(accounts,s),version=cache.get(id)?.version||0;
 const value=summaryOf(await rpc(accounts,s,'movio_community_summary',{movie_id:id},signal));
 if((cache.get(id)?.version||0)===version){cache.set(id,{at:Date.now(),value,version});if(cache.size>30)cache.delete(cache.keys().next().value);}
 return value;
}
export async function getCommunitySummary(film,accounts,{signal}={}){
 const s=scope(accounts),id=movieId(film);
 if(!s||!id)return {available:false,ratingAverage:null,ratingCount:null,commentCount:null,ownRating:null};
 try{
  abortSignal(signal);
  const cached=bucket(accounts,s).get(id);
  if(cached?.value&&Date.now()-cached.at<TTL&&live(accounts,s))return {...cached.value};
  return {...await readSummary(film,accounts,s,signal)};
 }catch{return {available:false,ratingAverage:null,ratingCount:null,commentCount:null,ownRating:null};}
}
function filmLikeOf(rows){
 const v=one(rows),likeCount=count(v.like_count);
 if(likeCount===null||typeof v.liked!=='boolean')throw fail();
 return {available:true,likeCount,liked:v.liked};
}
export async function getFilmLikes(film,accounts,{signal}={}){
 const s=scope(accounts),id=movieId(film);
 if(!s||!id)return {available:false};
 try{return filmLikeOf(await rpc(accounts,s,'movio_community_film_likes',{movie_id:id},signal));}catch{return {available:false};}
}
export async function setFilmLike(film,accounts,wanted,{signal}={}){
 const s=scope(accounts),id=movieId(film);
 if(!s||!id||typeof wanted!=='boolean')return {available:false};
 try{
  // Explicit opt-in is never implied by pressing Like; opted-out viewers may undo an old like.
  if(wanted){const profile=profileOf(await rpc(accounts,s,'movio_community_me',{},signal));if(!profile.optedIn)return {available:false,needsMembership:true};if(!proof(film))return {available:false};}
  return filmLikeOf(await rpc(accounts,s,'movio_community_film_like',{movie_id:id,film_proof:proof(film),wanted},signal));
 }catch{return {available:false};}
}
const mounts=new WeakMap();
const action=(label,name,id='',disable=false,cls='secondary',pressed)=>'<button type="button" class="'+cls+'" data-community-action="'+name+'"'+(id!==''?' data-comment-id="'+id+'"':'')+(disable?' disabled':'')+(typeof pressed==='boolean'?' aria-pressed="'+pressed+'"':'')+'>'+label+'</button>';
const heart='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 4.9a5.4 5.4 0 0 0-7.6 0L12 6.1l-1.2-1.2a5.4 5.4 0 0 0-7.6 7.6l1.2 1.2L12 21l7.6-7.3 1.2-1.2a5.4 5.4 0 0 0 0-7.6Z"/></svg>';
const nowDate=raw=>{const d=new Date(raw);return Number.isFinite(d.getTime())?d.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):'';};
const blankPage=()=>({rows:[],loaded:false,loading:false,error:false,more:false});
const atMost=arr=>Array.from(new Map(arr.map(r=>[r.id,r])).values()).slice(0,200);
function avatarStrip(value,disabled){
 return '<fieldset class="community-av-select"'+disabled+'><legend>Public avatar <span>(optional)</span></legend><div class="community-av-grid">'+
 [['','No avatar'],...AVATAR_PRESETS.map(([id,label])=>[id,label])].map(([id,label])=>'<label class="community-av"><input name="avatar" type="radio" value="'+esc(id)+'" aria-label="'+esc(label)+'"'+(id===value?' checked':'')+'><span>'+(id?avatarGraphic(id):'<span class="community-anon">–</span>')+'</span><small>'+esc(label)+'</small></label>').join('')+'</div></fieldset>';
}
const reportReasons=[['spam','Spam or scam'],['harassment','Harassment or abuse'],['spoiler','Unmarked spoiler'],['other','Other concern']];
const reportSelect=()=>reportReasons.map(([v,l])=>'<option value="'+v+'">'+l+'</option>').join('');
function ratingSelect(v){return '<option value="">Choose a rating</option>'+Array.from({length:10},(_,i)=>(i+1)*.5).map(n=>'<option value="'+n+'"'+(String(v)===String(n)?' selected':'')+'>'+n.toFixed(1)+' / 5</option>').join('');}
export function unmountCommunity(host){mounts.get(host)?.();}

// Returns an idempotent cleanup function. No read/writes are done for a guest or
// for an unverified film. All text rows are scoped to this signed-in account + mount.
export function mountCommunity(host,{film,accounts,onClose,onSignIn,mode='all',blind=false,onSummary}={}){
 if(!host)return ()=>{};
 unmountCommunity(host);
 const s=scope(accounts),id=movieId(film),ctl=new AbortController();
 const hidden=blind||film?.blind===true;
 const state={disposed:false,tab:mode==='rating'?'rating':'comments',revealed:!hidden,showSpoilers:new Set(),profile:null,profileLoading:false,profileError:false,editAlias:false,
  aliasDraft:'',avatarDraft:'',consent:false,summary:null,summaryLoading:false,summaryError:false,summarySeq:0,root:blankPage(),replies:new Map(),
  draft:{body:'',spoiler:false},reply:null,editing:null,reporting:null,reportReason:'spoiler',ratingDraft:'',ratingTouched:false,busy:false,message:'',error:false};
 const active=()=>!state.disposed&&host.isConnected&&live(accounts,s);
 const current=()=>!state.disposed&&host.isConnected;
 const call=(name,args,signal)=>rpc(accounts,s,name,args,signal);
 const pageFor=parent=>parent===null?state.root:state.replies.get(parent);
 function render(){
  if(!current())return;
  const close=typeof onClose==='function'?action('Back','close','','', 'text-button'):'';
  const title=hidden?'Hidden film':String(film?.title||'Movie').slice(0,250);
  const head='<div class="community-header"><div><p class="community-kicker">MOVIO COMMUNITY</p><h2>'+esc(title)+'</h2></div>'+close+'</div>';
  if(!s){host.innerHTML='<section class="community-panel">'+head+'<div class="community-state"><h3>Sign in to join the community</h3><p>Comments and community ratings are available only to signed-in Movio members. Your guest library remains private.</p>'+(typeof onSignIn==='function'?action('Sign in','signin','','','primary'): '<p>Open Profile to sign in.</p>')+'</div></section>';return;}
  if(!id){host.innerHTML='<section class="community-panel">'+head+'<div class="community-state"><h3>Community unavailable</h3><p>This film’s identity has not been verified. Open its verified movie details and try again.</p></div></section>';return;}
  if(!live(accounts,s)){host.innerHTML='<section class="community-panel">'+head+'<div class="community-state">Your session changed. Reopen the community to continue.</div></section>';return;}
  const profile=state.profile,member=profile?.optedIn===true,disabled=state.busy?' disabled':'';
  const summary=state.summary?'<div class="community-summary"><span class="community-stat"><strong>'+(state.summary.ratingCount?state.summary.ratingAverage.toFixed(1)+' / 5':'Not rated')+'</strong><small>'+state.summary.ratingCount+' community rating'+(state.summary.ratingCount!==1?'s':'')+'</small></span><span class="community-stat"><strong>'+state.summary.commentCount+'</strong><small>Comment'+(state.summary.commentCount!==1?'s':'')+'</small></span></div>':
   state.summaryLoading?'<p class="community-muted" role="status">Loading community totals…</p>':state.summaryError?'<p class="community-muted">Community totals are unavailable. '+action('Retry','retry-summary')+'</p>':'';
  let identity='';
  if(state.profileLoading)identity='<p class="community-muted" role="status">Loading community access…</p>';
  else if(state.profileError)identity='<p class="community-muted">Could not check your community profile. '+action('Retry','retry-profile')+'</p>';
  else if(profile&&!member||state.editAlias){
   identity='<form class="community-identity community-form" data-community-form="alias"><h3>'+(member?'Edit your community identity':'Join the community')+'</h3><p class="community-muted">Choose a public alias separately from your private Movio profile. Leave blank to appear as Anonymous viewer. Never include your email or contact details.</p><label>Public alias<input name="alias" maxlength="80" value="'+esc(state.aliasDraft)+'" placeholder="Anonymous viewer" autocomplete="off"'+disabled+'></label>'+avatarStrip(state.avatarDraft,disabled)+
    '<label class="community-check"><input type="checkbox" name="consent"'+(state.consent?' checked':'')+disabled+' required><span>I understand that my community posts, alias and activity are visible to signed-in Movio members. If I previously left the community, rejoining restores my remaining community contributions.</span></label><div class="community-actions"><button type="submit" class="primary"'+disabled+'>'+(member?'Save public identity':'Join community')+'</button>'+(member?action('Cancel','cancel-alias','','','text-button'):'')+'</div></form>';
  }else if(member){
   identity='<div class="community-member">'+(profile.avatar?avatarGraphic(profile.avatar):'<span class="community-anon" aria-hidden="true">–</span>')+'<div><strong>'+esc(profile.alias||'Anonymous viewer')+'</strong><small>Your public alias</small></div><div class="community-member-actions">'+action('Edit alias','edit-alias','',state.busy,'text-button')+action('Leave community','opt-out','',state.busy,'text-button')+'</div></div>';
  }
  const tabs='<div class="community-tabs" aria-label="Community view">'+action('Comments','tab-comments','',false,state.tab==='comments'?'community-tab selected':'community-tab')+action('Community rating','tab-rating','',false,state.tab==='rating'?'community-tab selected':'community-tab')+'</div>';
  const note='<p class="community-audience">Community activity is visible to signed-in Movio members. Nothing from your private diary or personal profile is published automatically.</p>';
  const status=state.message?'<div class="community-notice'+(state.error?' error':'')+'" role="'+(state.error?'alert':'status')+'">'+esc(state.message)+'</div>':'';
  host.innerHTML='<section class="community-panel">'+head+note+summary+tabs+status+identity+(state.tab==='rating'?renderRating(member,disabled):renderComments(member,disabled))+'</section>';
  for(const t of host.querySelectorAll('[data-community-action="tab-comments"],[data-community-action="tab-rating"]'))t.setAttribute('aria-pressed',String(t.dataset.communityAction==='tab-'+state.tab));
 }
 function renderRating(member,disabled){
  const own=state.summary?.ownRating;
  return '<section class="community-subsection"><h3>Your community rating</h3><p class="community-muted">This is not your private diary rating. It contributes to the movie’s shared score for signed-in members. '+(half(own)?'You published '+own.toFixed(1)+' / 5.':'No community rating published.')+'</p>'+
   (member&&state.summary?'<form data-community-form="rating" class="community-form"><label>Choose community rating<select name="rating" required'+disabled+'>'+ratingSelect(state.ratingTouched?state.ratingDraft:(own??''))+'</select></label><label class="community-check"><input type="checkbox" name="ratingConsent" required'+disabled+'><span>Publish this separate rating to the community.</span></label><div class="community-actions"><button class="primary" type="submit"'+disabled+'>Publish community rating</button>'+(half(own)?action('Remove community rating','remove-rating','',state.busy,'text-button'):'')+'</div></form>':member?'<p class="community-muted">Wait for the current rating to load before publishing.</p>':'<p class="community-muted">Join the community above to publish a rating.</p>')+'</section>';
 }
 function compose(kind,draft,disabled,label,commentId=''){
  return '<form class="community-compose community-form" data-community-form="'+kind+'"'+(commentId!==''?' data-comment-id="'+commentId+'"':'')+'><label>'+label+'<textarea name="body" maxlength="'+(MAX_BODY*2)+'" rows="3" required placeholder="Write respectfully…"'+disabled+'>'+esc(draft.body)+'</textarea></label><div class="community-actions"><label class="community-check"><input type="checkbox" name="spoiler"'+(draft.spoiler?' checked':'')+disabled+'> Contains spoilers</label><button class="primary" type="submit"'+disabled+'>'+(kind==='edit'?'Save edit':kind==='reply'?'Post reply':'Post comment')+'</button>'+(kind==='edit'?action('Cancel','cancel-edit','','','text-button'):kind==='reply'?action('Cancel','cancel-reply','','','text-button'):'')+'</div></form>';
 }
 function rowHtml(row,member,disabled,isReply=false){
  const timestamp=nowDate(row.created_at),author=row.avatar?avatarGraphic(row.avatar):'<span class="community-anon" aria-hidden="true">–</span>';
  if(row.deleted){return '<article class="community-comment tombstone"><p class="community-muted">Comment removed.</p>'+(row.reply_count&&!isReply?renderThread(row,member,disabled):'')+'</article>';}
  const concealed=row.spoiler&&!state.showSpoilers.has(row.id);
  const editing=state.editing?.id===row.id,replying=state.reply?.parent===row.id,reporting=state.reporting===row.id;
  const body=concealed?'<div class="community-spoiler"><strong>Spoiler hidden</strong>'+action('Reveal spoiler','reveal',row.id)+'</div>':'<p class="community-body">'+esc(row.body)+'</p>'+(row.spoiler?action('Hide spoiler','hide-spoiler',row.id,false,'text-button'):'');
  const controls='<div class="community-row-actions">'+(member?action(heart+'<span>'+(row.liked?'Liked':'Like')+' · '+row.like_count+'</span>','like',row.id,state.busy,'community-like'+(row.liked?' selected':''),row.liked):'<span class="community-muted">'+row.like_count+' like'+(row.like_count!==1?'s':'')+'</span>')+
   (!isReply&&member?action('Reply','reply',row.id,state.busy,'text-button'):'')+
   (row.mine?action('Edit','edit',row.id,state.busy,'text-button')+action('Delete','delete',row.id,state.busy,'text-button'):row.reported?'<span class="community-muted">Reported</span>':member?action('Report','report',row.id,state.busy,'text-button'):'')+'</div>';
  const editForm=editing?compose('edit',state.editing,disabled,'Edit comment',row.id):'';
  const replyForm=replying?compose('reply',state.reply,disabled,'Write a reply',row.id):'';
  const reportForm=reporting?'<form data-community-form="report" class="community-form community-report" data-comment-id="'+row.id+'"><label>Reason<select name="reason"'+disabled+'>'+reportSelect().replace('value="'+state.reportReason+'"','value="'+state.reportReason+'" selected')+'</select></label><div class="community-actions"><button type="submit" class="secondary"'+disabled+'>Submit report</button>'+action('Cancel','cancel-report','','','text-button')+'</div></form>':'';
  return '<article class="community-comment" data-comment="'+row.id+'"><div class="community-author">'+author+'<div><strong>'+esc(row.alias)+(row.mine?' <small>· You</small>':'')+'</strong><small>'+esc(timestamp)+(row.updated_at&&row.updated_at!==row.created_at?' · Edited':'')+'</small></div></div>'+(editing?editForm:body)+controls+reportForm+replyForm+(!isReply?renderThread(row,member,disabled):'')+'</article>';
 }
 function renderThread(row,member,disabled){
  const p=state.replies.get(row.id);
  if(!p)return row.reply_count?action('View '+row.reply_count+' repl'+(row.reply_count===1?'y':'ies'),'thread',row.id,state.busy,'text-button'):'';
  return '<div class="community-thread">'+action('Hide replies','hide-thread',row.id,false,'text-button')+
   (p.loading?'<p role="status" class="community-muted">Loading replies…</p>':'')+
   (p.error?'<p class="community-muted">Could not load replies. '+action('Retry','more-replies',row.id,false,'text-button')+'</p>':'')+
   (p.loaded&&!p.rows.length&&!p.error?'<p class="community-muted">No replies yet.</p>':'')+
   p.rows.map(v=>rowHtml(v,member,disabled,true)).join('')+(p.rows.length>=200?'<p class="community-muted">Showing the latest 200 replies.</p>':'')+(p.more&&!p.loading?action('More replies','more-replies',row.id,false,'text-button'):'')+'</div>';
 }
 function renderComments(member,disabled){
  if(!state.revealed)return '<section class="community-subsection community-blind-warning"><h3>Comments may spoil the surprise</h3><p>Members may mention the film’s title, cast or story. Revealing comments does not reveal the title in your discovery feed.</p>'+action('Read comments anyway','reveal-thread','','','primary')+'</section>';
  const p=state.root;
  return '<section class="community-subsection"><h3>Discussion</h3><p class="community-muted">Keep discussion civil. Mark spoilers before posting. Comments and replies are visible to signed-in members.</p>'+
   (member?compose('post',state.draft,disabled,'Write a comment'):'<p class="community-muted">Join the community above to post or react.</p>')+
   (p.loading?'<p role="status" class="community-muted">Loading comments…</p>':'')+
   (p.error?'<div class="community-state">Comments could not be loaded. '+action('Retry','more-comments','','','secondary')+'</div>':'')+
   (p.loaded&&!p.rows.length&&!p.error?'<div class="community-state"><h4>No comments yet</h4><p>Start a thoughtful discussion when you’re ready.</p></div>':'')+
   p.rows.map(v=>rowHtml(v,member,disabled)).join('')+(p.rows.length>=200?'<p class="community-muted">Showing the latest 200 comments.</p>':'')+(p.more&&!p.loading?action('Load more comments','more-comments','','','secondary full'):'')+'</section>';
 }
 async function loadProfile(){
  if(!active()||state.profileLoading)return;state.profileLoading=true;state.profileError=false;render();
  try{
   const profile=profileOf(await call('movio_community_me',{},ctl.signal));if(!active())return;
   state.profile=profile;state.aliasDraft=profile.alias==='Anonymous viewer'?'':profile.alias;state.avatarDraft=profile.avatar;state.consent=false;
  }catch{if(active())state.profileError=true;}
  finally{if(active()){state.profileLoading=false;render();}}
 }
 async function loadSummary(force=false){
  if(!active()||state.summaryLoading&&!force)return;const seq=++state.summarySeq;state.summaryLoading=true;state.summaryError=false;render();
  try{const value=await readSummary(film,accounts,s,ctl.signal);if(!active()||seq!==state.summarySeq)return;state.summary=value;onSummary?.({...state.summary});}
  catch{if(active()&&seq===state.summarySeq)state.summaryError=true;}
  finally{if(active()&&seq===state.summarySeq){state.summaryLoading=false;render();}}
 }
 async function pageLoad(parent=null,{reset=false}={}){
  if(!active()||!state.revealed)return;
  let p=pageFor(parent);if(!p){p=blankPage();state.replies.set(parent,p);}
  if(p.loading||(!reset&&p.loaded&&!p.more&&!p.error))return;
  if(reset){p.rows=[];p.loaded=false;p.more=false;}
  p.loading=true;p.error=false;render();
  try{
   const before=p.rows.at(-1)?.id??null;
   const rows=rowsOf(await call('movio_community_comments',{movie_id:id,parent_id:parent,before_id:before,limit_count:PAGE},ctl.signal),parent);
   if(!active()||pageFor(parent)!==p)return;
   p.rows=atMost([...p.rows,...rows]);p.loaded=true;p.more=rows.length===PAGE&&p.rows.length<200;
  }catch{if(active()&&pageFor(parent)===p)p.error=true;}
  finally{if(active()&&pageFor(parent)===p){p.loading=false;render();}}
 }
 const lookup=commentId=>[...state.root.rows,...[...state.replies.values()].flatMap(p=>p.rows)].find(r=>r.id===commentId&&!r.deleted);
 function refreshPage(parent=null){
  if(parent===null)state.root=blankPage();else state.replies.set(parent,blankPage());
  return pageLoad(parent);
 }
 function changedSummary(){invalidate(accounts,s,id);state.ratingTouched=false;return loadSummary(true);}
 async function write(operation,success,after){
  if(!active()||state.busy)return;
  state.busy=true;state.message='';state.error=false;render();
  try{
   const result=await operation();
   if(!active())return;
   if(!(result===true||integer(result,1)))throw fail();
   state.message=success;state.error=false;await after?.(result);
  }catch{if(active()){state.message='Community request could not be confirmed. Refresh to check whether it saved; if needed, reopen verified movie details and try again.';state.error=true;}}
  finally{if(active()){state.busy=false;render();}}
 }
 function canWrite(){return active()&&state.profile?.optedIn===true&&!state.busy;}
 function setError(text){state.message=text;state.error=true;render();}
 function capture(form){
  const fd=new FormData(form),kind=form.dataset.communityForm;
  if(kind==='alias'){state.aliasDraft=String(fd.get('alias')||'');state.avatarDraft=String(fd.get('avatar')||'');state.consent=fd.has('consent');}
  else if(kind==='rating'){state.ratingDraft=String(fd.get('rating')||'');state.ratingTouched=true;}
  else if(kind==='post'||kind==='reply'||kind==='edit'){
   const target=kind==='post'?state.draft:kind==='reply'?state.reply:state.editing;
   if(target){target.body=String(fd.get('body')||'');target.spoiler=fd.has('spoiler');}
  }else if(kind==='report')state.reportReason=String(fd.get('reason')||'spoiler');
 }
 const formHandler=e=>{
  const form=e.target.closest?.('[data-community-form]');if(!form||!host.contains(form))return;
  e.preventDefault();e.stopPropagation();if(!active()||state.busy)return;
  capture(form);const kind=form.dataset.communityForm;
  if(kind==='alias'){
   if(!state.profile||!state.consent||!validateAlias(state.aliasDraft))return setError('Choose a public alias of 1–40 characters (or leave blank for Anonymous viewer), without an email or link, and confirm visibility.');
   const public_alias=aliasClean(state.aliasDraft),avatar_id=validAvatar(state.avatarDraft)?state.avatarDraft:null;
   return void write(()=>call('movio_community_profile',{public_alias,avatar_id}),'Community identity saved.',async()=>{state.editAlias=false;await Promise.all([loadProfile(),changedSummary(),...(state.revealed&&state.tab==='comments'?[refreshPage()]:[])]);});
  }
  if(!canWrite())return;
  if(kind==='rating'){
   const rating=Number(state.ratingDraft);
   if(!half(rating)||!form.elements.namedItem('ratingConsent')?.checked)return setError('Choose a rating and confirm you want to publish it.');
   return void write(()=>call('movio_community_rate',{movie_id:id,film_proof:proof(film),rating}),'Community rating published.',changedSummary);
  }
  if(kind==='report'){
   const comment_id=Number(form.dataset.commentId),row=lookup(comment_id),reason=reportReasons.find(x=>x[0]===state.reportReason)?.[1];
   if(!row||row.mine||row.reported||!reason)return;
   return void write(()=>call('movio_community_report',{comment_id,reason}),'Report recorded for manual moderation.',()=>{row.reported=true;state.reporting=null;});
  }
  if(['post','reply','edit'].includes(kind)){
   const target=kind==='post'?state.draft:kind==='reply'?state.reply:state.editing;
   if(!target||!validBody(target.body))return setError('Write a nonempty comment of up to '+MAX_BODY+' characters.');
   const body=target.body.trim(),spoiler=target.spoiler===true;
   if(kind==='edit'){
    const row=lookup(target.id);if(!row?.mine)return;
    return void write(()=>call('movio_community_comment_edit',{comment_id:row.id,body,spoiler}),'Comment updated.',()=>{row.body=body;row.spoiler=spoiler;state.showSpoilers.delete(row.id);state.editing=null;return refreshPage(row.parent_id);});
   }
   const parent_id=kind==='reply'?target.parent:null;
   if(parent_id!==null){const row=lookup(parent_id);if(!row||row.parent_id!==null)return;}
   return void write(()=>call('movio_community_comment_add',{movie_id:id,film_proof:proof(film),body,spoiler,parent_id}),kind==='reply'?'Reply posted.':'Comment posted.',async()=>{
    if(parent_id===null)state.draft={body:'',spoiler:false};else{state.reply=null;if(!state.replies.has(parent_id))state.replies.set(parent_id,blankPage());}
    await Promise.all([refreshPage(parent_id),...(parent_id!==null?[refreshPage(null)]:[]),changedSummary()]);
   });
  }
 };
 const updateForm=e=>{const form=e.target.closest?.('[data-community-form]');if(form&&host.contains(form))capture(form);};
 const clickHandler=e=>{
  const b=e.target.closest?.('[data-community-action]');if(!b||!host.contains(b)||b.disabled)return;
  e.preventDefault();e.stopPropagation();const a=b.dataset.communityAction,cid=Number(b.dataset.commentId);
  if(a==='close'){onClose?.();return;}if(a==='signin'){onSignIn?.();return;}
  if(!active()){if(current())render();return;}
  if(a==='tab-comments'||a==='tab-rating'){state.tab=a.slice(4);render();if(state.tab==='comments'&&state.revealed&&!state.root.loaded)void pageLoad();return;}
  if(a==='reveal-thread'){state.revealed=true;render();void pageLoad();return;}
  if(a==='retry-summary'){void loadSummary();return;}if(a==='retry-profile'){void loadProfile();return;}
  if(a==='more-comments'){void pageLoad();return;}if(a==='thread'||a==='more-replies'){if(integer(cid,1))void pageLoad(cid);return;}
  if(a==='hide-thread'){state.replies.delete(cid);render();return;}
  if(a==='reveal'||a==='hide-spoiler'){if(lookup(cid)){if(a==='reveal')state.showSpoilers.add(cid);else state.showSpoilers.delete(cid);render();}return;}
  if(a==='cancel-alias'){state.editAlias=false;state.consent=false;render();return;}
  if(!canWrite())return;
  if(a==='edit-alias'){state.editAlias=true;state.aliasDraft=state.profile.alias==='Anonymous viewer'?'':state.profile.alias;state.avatarDraft=state.profile.avatar;state.consent=false;render();return;}
  if(a==='opt-out'){
   if(!globalThis.confirm('Leave the community? Your existing comments, ratings, likes and alias will be hidden from other members. Rejoining restores non-deleted contributions. Your private film diary is unaffected.'))return;
   return void write(()=>call('movio_community_opt_out',{}),'You left the community.',async()=>{state.editAlias=false;state.root=blankPage();state.replies.clear();state.showSpoilers.clear();state.draft={body:'',spoiler:false};state.reply=null;state.editing=null;state.reporting=null;await Promise.all([loadProfile(),changedSummary(),...(state.revealed&&state.tab==='comments'?[pageLoad()]:[])]);});
  }
  if(a==='remove-rating'){
   if(!globalThis.confirm('Remove your separate community rating? Your private diary rating stays unchanged.'))return;
   return void write(()=>call('movio_community_rate',{movie_id:id,film_proof:proof(film),rating:null}),'Community rating removed.',changedSummary);
  }
  if(a==='cancel-edit'){state.editing=null;render();return;}if(a==='cancel-reply'){state.reply=null;render();return;}if(a==='cancel-report'){state.reporting=null;render();return;}
  const row=lookup(cid);if(!row)return;
  if(a==='reply'&&row.parent_id===null){state.reply={parent:cid,body:'',spoiler:row.spoiler};render();return;}
  if(a==='edit'&&row.mine){state.editing={id:cid,body:row.body,spoiler:row.spoiler};render();return;}
  if(a==='report'&&!row.mine&&!row.reported){state.reportReason='spoiler';state.reporting=cid;render();return;}
  if(a==='like'){
   const desired=!row.liked;
   return void write(()=>call('movio_community_like',{comment_id:cid,liked:desired}),desired?'Like added.':'Like removed.',()=>refreshPage(row.parent_id));
  }
  if(a==='delete'&&row.mine){
   if(!globalThis.confirm('Delete this community comment? This does not affect your private diary.'))return;
   return void write(()=>call('movio_community_comment_delete',{comment_id:cid}),'Comment deleted.',async()=>{state.editing=null;state.reply=null;state.replies.delete(cid);state.showSpoilers.delete(cid);await Promise.all([refreshPage(row.parent_id),changedSummary(),...(row.parent_id!==null?[refreshPage(null)]:[])]);});
  }
 };
 host.addEventListener('submit',formHandler);host.addEventListener('input',updateForm);host.addEventListener('change',updateForm);host.addEventListener('click',clickHandler);
 const dispose=()=>{
  if(state.disposed)return;state.disposed=true;ctl.abort();
  host.removeEventListener('submit',formHandler);host.removeEventListener('input',updateForm);host.removeEventListener('change',updateForm);host.removeEventListener('click',clickHandler);
  if(mounts.get(host)===dispose){mounts.delete(host);host.replaceChildren();}
 };
 mounts.set(host,dispose);render();
 if(active()&&id){void loadProfile();void loadSummary();if(state.tab==='comments'&&state.revealed)void pageLoad();}
 return dispose;
}
