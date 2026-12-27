"""Community browser fixture. Uses real AccountSync.api session plumbing with a
simulated PostgREST backend and no live credentials, email, or writes."""
import functools,http.server,pathlib,shutil,tempfile,threading
from playwright.sync_api import sync_playwright,expect
import os
ROOT=pathlib.Path(__file__).resolve().parents[1]
HTML='''<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/social.css"></head><body><main id="host"></main><script type="module" src="/fixture.mjs"></script></body></html>'''
JS=r"""
import {mountCommunity,getCommunitySummary} from './social.mjs';
import {AccountSync} from './account.mjs';
import {initialState} from './engine.mjs';
const A='10000000-0000-4000-8000-000000000001',B='20000000-0000-4000-8000-000000000002';
const film={id:'arrival-2016',tmdbId:329865,communityProof:'fixture-only-proof',title:'Arrival'};
const members=new Map([[B,{alias:'Second Viewer',avatar:'cat',opted_in:true}]]),ratings=new Map([[B,3.5]]);
const comments=[{id:1,author:B,parent_id:null,body:'SPOILER: the hidden title is Arrival <script>never execute</script>',spoiler:true,deleted:false,created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-01T00:00:00Z'}];
const likes=new Map(),reports=new Map(),calls=[];let serial=1,dispose=null,account=null,fail=false,delay=false;
const member=id=>members.get(id)?.opted_in===true;
const allVisible=()=>comments.filter(x=>!x.deleted&&member(x.author));
const replyCount=id=>allVisible().filter(x=>x.parent_id===id).length;
const visible=(actor,c)=>!c.deleted&&member(c.author);
function actor(id,opts){
 const access=opts.headers.Authorization; if(access!=='Bearer '+id)throw Error('Wrong bearer token');
}
function answer(v){return {ok:true,json:async()=>structuredClone(v)};}
function reject(){return {ok:false,status:403,json:async()=>({code:'fixture'})};}
function wrap(id){
 const m=new AccountSync({loadGuest:initialState,applyState(){},fetcher:async (url,opts)=>{
  actor(id,opts);if(opts.method!=='POST')throw Error('Unexpected method');
  const fn=new URL(url).pathname.split('/').at(-1),args=JSON.parse(opts.body||'{}');
  if('user_id'in args||'owner_id'in args||'document'in args||'email'in args||'review'in args)throw Error('Private payload');
  calls.push({actor:id,fn,args});if(fail)return reject();
  if(delay&&id===A&&fn==='movio_community_comments')await new Promise(r=>setTimeout(r,1000));
  switch(fn){
  case 'movio_community_me':return answer(members.has(id)?[members.get(id)]:[]);
  case 'movio_community_profile':members.set(id,{alias:args.public_alias,avatar:args.avatar_id,opted_in:true});return answer(true);
  case 'movio_community_opt_out':members.get(id).opted_in=false;return answer(true);
  case 'movio_community_summary':{
   if(args.movie_id!==film.tmdbId)throw Error('Noncanonical movie');
   const rs=[...ratings].filter(([uid])=>member(uid)).map(([,v])=>v);
   return answer([{comment_count:allVisible().length,rating_count:rs.length,average_rating:rs.length?rs.reduce((a,b)=>a+b,0)/rs.length:null,own_rating:member(id)?ratings.get(id)??null:null}]);}
  case 'movio_community_comments':{
   if(args.movie_id!==film.tmdbId)throw Error('Noncanonical movie');
   return answer(comments.filter(c=>c.parent_id===args.parent_id&&(visible(id,c)||!c.parent_id&&replyCount(c.id))&&(!args.before_id||c.id<args.before_id)).sort((a,b)=>b.id-a.id).slice(0,args.limit_count).map(c=>{
    const tomb=!visible(id,c),l=likes.get(c.id)||new Set(),r=reports.get(c.id)||new Set(),p=members.get(c.author)||{};
    return {id:c.id,parent_id:c.parent_id,body:tomb?null:c.body,spoiler:tomb?false:c.spoiler,alias:tomb?null:p.alias||'Anonymous viewer',avatar:tomb?null:p.avatar,
      created_at:c.created_at,updated_at:c.updated_at,mine:!tomb&&c.author===id,like_count:tomb?0:[...l].filter(member).length,liked:!tomb&&l.has(id),reply_count:replyCount(c.id),reported:!tomb&&r.has(id),deleted:tomb};
   }));}
  default:break;
  }
  if(!member(id))return reject();
  if(fn==='movio_community_comment_add'){
   if(args.movie_id!==film.tmdbId||args.film_proof!==film.communityProof)return reject();
   comments.push({id:++serial,author:id,parent_id:args.parent_id,body:args.body,spoiler:args.spoiler,deleted:false,created_at:'2026-12-01T00:00:00Z',updated_at:'2026-12-01T00:00:00Z'});
   return answer(serial);
  }
  if(fn==='movio_community_rate'){
   if(args.movie_id!==film.tmdbId||args.film_proof!==film.communityProof)return reject();
   if(args.rating===null)ratings.delete(id);else ratings.set(id,args.rating);return answer(true);
  }
  const row=comments.find(c=>c.id===args.comment_id);if(!row||row.deleted||!member(row.author))return reject();
  if(fn==='movio_community_comment_edit'||fn==='movio_community_comment_delete'){
   if(row.author!==id)return reject();
   if(fn.endsWith('edit')){row.body=args.body;row.spoiler=args.spoiler;row.updated_at='2026-12-02T00:00:00Z';}
   else{row.deleted=true;row.body=null;}return answer(true);
  }
  if(fn==='movio_community_like'){const ls=likes.get(row.id)||new Set();if(args.liked)ls.add(id);else ls.delete(id);likes.set(row.id,ls);return answer(true);}
  if(fn==='movio_community_report'){if(row.author===id)return reject();const rs=reports.get(row.id)||new Set();rs.add(id);reports.set(row.id,rs);return answer(true);}
  return reject();
 }});
 m.account={id,email:'private-address@example.invalid'};m.doc=initialState();m.doc.profile.name='PRIVATE DISPLAY NAME';m.doc.library[film.id]={rating:2,review:'PRIVATE DIARY NOTES'};
 m.epoch=1;m.c={url:'https://abcdefghijklmnopqrst.supabase.co',key:'sb_publishable_fixture-only'};m.auth={getSession:async()=>({data:{session:{user:{id},access_token:id}}})};
 return m;
}
const host=document.querySelector('#host');
window.fx={
 mount(owner,mode='all',blind=false,verified=true){
  dispose?.();account=owner==='A'?wrap(A):owner==='B'?wrap(B):{accountMode:false};
  dispose=mountCommunity(host,{film:verified?film:{id:film.id,title:film.title},accounts:account,mode,blind,onClose:()=>dispose?.()});
 },
 summary:()=>getCommunitySummary(film,account),
 calls:()=>structuredClone(calls),privateRating:()=>account.doc?.library[film.id]?.rating,
 fail:v=>fail=v,delay:v=>delay=v,
 addMany:()=>{for(let i=0;i<21;i++)comments.push({id:++serial,author:B,parent_id:null,body:'Fixture page '+i,spoiler:false,deleted:false,created_at:'2026-12-01T00:00:00Z'});}
};
"""
class Quiet(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*_):pass
with tempfile.TemporaryDirectory() as temp:
 d=pathlib.Path(temp)
 for source in (ROOT/'public').iterdir():
  if source.is_file():shutil.copy2(source,d/source.name)
 (d/'fixture.html').write_text(HTML)
 (d/'fixture.mjs').write_text(JS)
 server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Quiet,directory=temp))
 thread=threading.Thread(target=server.serve_forever,daemon=True);thread.start()
 try:
  with sync_playwright() as p:
   br=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_EXECUTABLE','/tmp/chromium'),args=['--no-sandbox'])
   pg=br.new_page(viewport={'width':390,'height':844});errors=[]
   pg.on('pageerror',lambda exc:errors.append(str(exc)));pg.on('dialog',lambda dlg:dlg.accept())
   pg.goto(f'http://127.0.0.1:{server.server_address[1]}/fixture.html')
   pg.wait_for_function('!!window.fx')
   pg.evaluate("fx.mount('guest')");expect(pg.get_by_text('Sign in to join the community')).to_be_visible()
   assert pg.evaluate('fx.calls().length')==0 and not pg.evaluate('fx.summary()')['available']
   pg.evaluate("fx.mount('A','comments',true,false)")
   expect(pg.get_by_text('Community unavailable')).to_be_visible()
   assert pg.evaluate('fx.calls().length')==0
   pg.evaluate("fx.mount('A','comments',true)")
   expect(pg.get_by_text('Comments may spoil the surprise')).to_be_visible()
   expect(pg.get_by_text('Join the community',exact=True)).to_be_visible()
   expect(pg.get_by_text('3.5 / 5',exact=True)).to_be_visible()
   assert 'Arrival' not in pg.locator('#host').inner_text()
   assert not any(c['fn']=='movio_community_comments' for c in pg.evaluate('fx.calls()'))
   pg.get_by_role('button',name='Read comments anyway').click()
   expect(pg.get_by_text('Spoiler hidden')).to_be_visible()
   assert 'SPOILER: the hidden title' not in pg.locator('#host').inner_html()
   pg.get_by_role('button',name='Reveal spoiler').click()
   expect(pg.get_by_text('SPOILER: the hidden title',exact=False)).to_be_visible()
   assert pg.locator('#host script').count()==0
   pg.get_by_role('button',name='Hide spoiler').click()
   assert 'SPOILER: the hidden title' not in pg.locator('#host').inner_html()
   pg.locator('[data-community-form=alias] [name=alias]').fill('First Alias')
   pg.get_by_role('radio',name='Moon',exact=True).check()
   pg.locator('[data-community-form=alias] [name=consent]').check()
   pg.locator('[data-community-form=alias] button[type=submit]').click()
   expect(pg.get_by_text('First Alias',exact=True)).to_be_visible()
   assert not any('PRIVATE' in str(c['args']) for c in pg.evaluate('fx.calls()'))
   post=pg.locator('[data-community-form=post]')
   post.locator('[name=body]').fill('My comment <script>literal text</script>')
   post.locator('[name=spoiler]').check();post.locator('button[type=submit]').click()
   own=pg.locator('[data-comment="2"]');expect(own).to_be_visible()
   assert 'My comment' not in own.inner_html()
   own.get_by_role('button',name='Reveal spoiler').click()
   expect(own.get_by_text('My comment <script>literal text</script>',exact=True)).to_be_visible()
   assert own.locator('script').count()==0
   own.get_by_role('button',name='Edit',exact=True).click()
   edit=own.locator('[data-community-form=edit]');edit.locator('[name=body]').fill('Edited comment');edit.locator('[name=spoiler]').uncheck();edit.locator('button[type=submit]').click()
   expect(own.get_by_text('Edited comment',exact=True)).to_be_visible()
   other=pg.locator('[data-comment="1"]')
   unliked=other.get_by_role('button',name='Like · 0',exact=True);expect(unliked).to_have_attribute('aria-pressed','false')
   assert unliked.locator('svg').count()==1
   unliked_bg=unliked.evaluate('e=>getComputedStyle(e).backgroundColor');assert unliked.locator('svg').evaluate('e=>getComputedStyle(e).fill')=='none'
   unliked.click()
   liked=other.get_by_role('button',name='Liked · 1',exact=True);expect(liked).to_be_visible();expect(liked).to_have_attribute('aria-pressed','true')
   assert liked.evaluate('e=>getComputedStyle(e).backgroundColor')!=unliked_bg
   assert liked.locator('svg').evaluate('e=>getComputedStyle(e).fill')!='none'
   if os.environ.get('MOVIO_COLOR_SCREENSHOTS'):
    liked.scroll_into_view_if_needed();other.screenshot(path=os.path.join(os.environ['MOVIO_COLOR_SCREENSHOTS'],'community-liked.png'))
   other.get_by_role('button',name='Report',exact=True).click()
   other.locator('[data-community-form=report] [name=reason]').select_option('spoiler');other.get_by_role('button',name='Submit report').click()
   expect(other.get_by_text('Reported',exact=True)).to_be_visible()
   other.get_by_role('button',name='Reply',exact=True).click();reply=other.locator('[data-community-form=reply]')
   assert reply.locator('[name=spoiler]').is_checked()
   reply.locator('[name=body]').fill('Thread reply');reply.locator('[name=spoiler]').uncheck();reply.locator('button[type=submit]').click()
   expect(pg.locator('[data-comment="3"]')).to_contain_text('Thread reply')
   own.get_by_role('button',name='Delete',exact=True).click();expect(own).to_have_count(0)
   pg.get_by_role('button',name='Community rating',exact=True).click()
   rating=pg.locator('[data-community-form=rating]');rating.locator('[name=rating]').select_option('4.5')
   rating.locator('[name=ratingConsent]').check();rating.locator('button[type=submit]').click()
   expect(pg.get_by_text('You published 4.5 / 5.',exact=False)).to_be_visible()
   assert pg.evaluate('fx.privateRating()')==2
   assert pg.evaluate('fx.summary()')['ratingAverage']==4
   pg.evaluate("fx.mount('B','rating')")
   expect(pg.get_by_text('You published 3.5 / 5.',exact=False)).to_be_visible()
   assert 'First Alias' not in pg.locator('.community-member').inner_text()
   pg.get_by_role('button',name='Comments',exact=True).click();expect(pg.locator('[data-comment="1"]')).to_be_visible()
   expect(pg.locator('[data-comment="1"]').get_by_role('button',name='Edit',exact=True)).to_be_visible()
   assert pg.locator('[data-comment="1"]').get_by_text('Reported',exact=True).count()==0
   pg.evaluate("fx.mount('A','rating')")
   expect(pg.get_by_text('You published 4.5 / 5.',exact=False)).to_be_visible()
   pg.get_by_role('button',name='Leave community').click()
   expect(pg.get_by_text('Join the community',exact=True)).to_be_visible()
   pg.evaluate("fx.mount('B','rating')")
   expect(pg.get_by_text('1 community rating',exact=True)).to_be_visible()
   pg.evaluate("fx.mount('A','rating')")
   expect(pg.get_by_text('Join the community',exact=True)).to_be_visible()
   pg.locator('[data-community-form=alias] [name=consent]').check();pg.locator('[data-community-form=alias] button[type=submit]').click()
   expect(pg.get_by_text('You published 4.5 / 5.',exact=False)).to_be_visible()
   pg.get_by_role('button',name='Remove community rating').click()
   expect(pg.get_by_text('No community rating published.',exact=False)).to_be_visible()
   pg.evaluate("fx.addMany();fx.mount('B','comments')")
   expect(pg.get_by_role('button',name='Load more comments')).to_be_visible()
   pg.get_by_role('button',name='Load more comments').click()
   expect(pg.get_by_text('Fixture page 0',exact=True)).to_be_visible()
   assert any(c['fn']=='movio_community_comments' and c['args']['before_id'] for c in pg.evaluate('fx.calls()'))
   pg.evaluate("fx.delay(true);fx.mount('A','comments')")
   pg.evaluate("fx.mount('B','rating')")
   expect(pg.get_by_text('Second Viewer',exact=True)).to_be_visible()
   pg.wait_for_timeout(1200);assert 'First Alias' not in pg.locator('.community-member').inner_text()
   pg.evaluate("fx.fail(true);fx.mount('B','comments')")
   expect(pg.get_by_text('Community totals are unavailable.',exact=False)).to_be_visible()
   expect(pg.get_by_text('Comments could not be loaded.',exact=False)).to_be_visible()
   assert 'PRIVATE DISPLAY NAME' not in pg.locator('#host').inner_html() and 'PRIVATE DIARY NOTES' not in pg.locator('#host').inner_html()
   assert pg.evaluate('document.documentElement.scrollWidth <= innerWidth + 1') and not errors,errors
   br.close()
  print('PASS community UI: guest/unverified denial, blind gate and spoiler DOM protection, opt-in alias, comments/replies/edit/delete/like/report, separate community rating, pagination, opt-out/rejoin, two-account isolation, stale and failed responses. Only mock services used.')
 finally:server.shutdown();server.server_close();thread.join()
