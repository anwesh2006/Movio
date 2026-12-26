// Home carousel: no new dependencies, weighted drag and reduced-motion behavior.
import {follower,reducedMotion} from './motion.mjs';
export const HOME_CATEGORIES=['Popular','New','Sci-fi','Drama','Thriller','Action','Comedy','Romance','Mystery','Adventure','Animation','Family','Fantasy','Crime','Documentary','History','Horror','War','Western'];
const wrap=(n,m)=>((n%m)+m)%m;
const near=(i,p,n)=>n>2?wrap(i-p+n/2,n)-n/2:i-p;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function attachHomeCarousel(stage,{selected=0,onSelect=()=>{},onOpen=()=>{}}={}){
 const track=stage.querySelector('.home-track'),dots=stage.parentElement.querySelector('.home-pagination');
 if(!track?.children.length)return {dispose(){},select(){}};
 const cards=[...track.children],n=cards.length,abort=new AbortController(),opts={signal:abort.signal};
 let index=clamp(selected,0,n-1),position=index,drag=null,locked=false,suppress=0;
 const width=()=>cards[0].offsetWidth*.79+11;
 const paint=p=>{
  position=p;const step=width();
  cards.forEach((card,i)=>{
   const d=near(i,p,n),a=Math.abs(d);
   card.style.setProperty('--home-x',(d*step).toFixed(2)+'px');
   card.style.setProperty('--home-scale',(1-Math.min(a,1.7)*.12).toFixed(3));
   card.style.setProperty('--home-tilt',clamp(d*3.2,-5.5,5.5).toFixed(2)+'deg');
   card.style.setProperty('--home-opacity',a>1.65?'0':(1-Math.min(a,2)*.28).toFixed(3));
   card.style.zIndex=String(10-Math.round(a*4));
   card.style.pointerEvents=a>1.6?'none':'auto';
   card.style.visibility=a>1.65?'hidden':'visible';
  });
 };
 const spring=follower(index,paint,{stiffness:230,damping:25,mass:1.25},.0015);
 function setSelected(i,dispatch=true,v=0){
  if(n<=2)i=clamp(i,0,n-1);
  index=Math.round(i);
  cards.forEach((c,j)=>{const yes=j===wrap(index,n);c.dataset.current=String(yes);c.tabIndex=yes?0:-1;c.setAttribute('aria-current',String(yes));});
  dots?.querySelectorAll('[data-home-dot]').forEach((d,j)=>d.setAttribute('aria-current',String(j===wrap(index,n))));
  spring.to(index,{preset:{stiffness:230,damping:25,mass:1.25},velocity:clamp(v,-5,5),snap:reducedMotion()});
  if(dispatch)onSelect(wrap(index,n));
 }
 function select(i){setSelected(index+Math.round(near(i,index,n)));}
 stage.addEventListener('click',e=>{const card=e.target.closest('[data-home-card]');if(!card||performance.now()<suppress)return;const i=+card.dataset.homeCard;if(i===wrap(index,n)){onOpen(i);return;}select(i);},opts);
 dots?.addEventListener('click',e=>{const dot=e.target.closest('[data-home-dot]');if(dot)select(+dot.dataset.homeDot);},opts);
 stage.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();setSelected(index+(e.key==='ArrowRight'?1:-1));}},opts);
 stage.addEventListener('pointerdown',e=>{if(!e.isPrimary||e.button!==0||n<2||!e.target.closest('[data-home-card]'))return;spring.stop();drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:position,lastX:e.clientX,lastT:performance.now(),v:0,locked:false};},opts);
 stage.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!drag.locked){if(Math.abs(dy)>Math.abs(dx)*1.15&&Math.abs(dy)>9){drag=null;setSelected(index,false);return;}if(Math.abs(dx)<8)return;drag.locked=true;stage.setPointerCapture(e.pointerId);}
  const t=performance.now(),v=(e.clientX-drag.lastX)/Math.max(1,t-drag.lastT)*1000/width();
  drag.v=.65*drag.v+.35*v;drag.lastX=e.clientX;drag.lastT=t;
  let p=drag.start-dx/width()*.88;if(n<=2){if(p<0)p*=.24;if(p>n-1)p=n-1+(p-n+1)*.24;}
  spring.to(clamp(p,drag.start-1.2,drag.start+1.2),{preset:{stiffness:1270,damping:79,mass:1.55},snap:reducedMotion()});
 },opts);
 function release(e,cancel=false){
  if(!drag||e.pointerId!==drag.id)return;const d=drag;drag=null;if(!d.locked){setSelected(index,false);return;}
  suppress=performance.now()+400;if(stage.hasPointerCapture(e.pointerId))stage.releasePointerCapture(e.pointerId);
  const dx=e.clientX-d.x,v=performance.now()-d.lastT>120?0:d.v;
  const delta=!cancel&&(Math.abs(dx)>width()*.23||Math.abs(v)>1.3&&Math.abs(dx)>18)?(dx<0?1:-1):0;
  setSelected(index+delta,!!delta,cancel?0:-v);
 }
 stage.addEventListener('pointerup',e=>release(e),opts);stage.addEventListener('pointercancel',e=>release(e,true),opts);stage.addEventListener('lostpointercapture',e=>release(e,true),opts);stage.addEventListener('dragstart',e=>e.preventDefault(),opts);
 window.addEventListener('resize',()=>paint(position),opts);
 paint(position);setSelected(index,false);
 return {select,dispose(){abort.abort();spring.stop();}};
}
