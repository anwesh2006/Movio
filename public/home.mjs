// Native compositor scrolling for touch; only a mouse drag needs a tiny
// pointer handler. Snap targets are measured on resize, not on every frame.
import {reducedMotion} from './motion.mjs';
export const HOME_CATEGORIES=['Popular','New','Sci-fi','Drama','Thriller','Action','Comedy','Romance','Mystery','Adventure','Animation','Family','Fantasy','Crime','Documentary','History','Horror','War','Western'];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function attachHomeCarousel(stage,{selected=0,onSelect=()=>{},onOpen=()=>{}}={}){
 const track=stage.querySelector('.home-track'),dots=stage.parentElement.querySelector('.home-pagination');
 if(!track?.children.length)return {dispose(){},select(){}};
 const cards=[...track.children],n=cards.length,abort=new AbortController(),opts={signal:abort.signal},dotButtons=[...dots?.querySelectorAll('[data-home-dot]')||[]];
 let active=clamp(selected,0,n-1),visual=-1,offsets=[],forced=null,drag=null,suppress=0,raf=0,timer=0,observer=null,resizer=null,step=1,lastWidth=0,lastCardWidth=0;
 function show(i){
  if(i===visual)return;visual=i;
  cards.forEach((card,j)=>{const yes=i===j;card.dataset.current=String(yes);card.tabIndex=yes?0:-1;card.setAttribute('aria-current',String(yes));});
  dotButtons.forEach((dot,j)=>dot.setAttribute('aria-current',String(i===j)));
 }
 function commit(i){show(i);if(active!==i){active=i;onSelect(i);}}
 function nearest(){
  const x=stage.scrollLeft;let best=0,d=Infinity;
  offsets.forEach((pos,i)=>{const gap=Math.abs(x-pos);if(gap<d){best=i;d=gap;}});
  return best;
 }
 function measure(){
  // Side spacers center first/last without fictional cards or cloned DOM.
  const w=stage.clientWidth,cardWidth=cards[0].offsetWidth;lastWidth=w;lastCardWidth=cardWidth;
  track.style.setProperty('--home-side',Math.max(0,(w-cardWidth)/2)+'px');
  const base=cards[0].offsetLeft;
  offsets=cards.map(c=>c.offsetLeft-base);
  step=n>1?offsets[1]-offsets[0]:cardWidth+8;
 }
 function select(i,{instant=false}={}){
  i=clamp(Math.round(i),0,n-1);
  forced=i;
  commit(i);
  stage.scrollTo({left:offsets[i]||0,behavior:instant||reducedMotion()?'instant':'smooth'});
  if(instant||reducedMotion())forced=null;
  deferSettle();
 }
 function settle(){
  if(drag?.locked)return;
  clearTimeout(timer);timer=0;
  const i=nearest();
  // A fallback scroll-end timer may fire during a platform's snap settle.
  // Only activate the film action once its card is actually centered.
  if(Math.abs(stage.scrollLeft-(offsets[i]||0))>2){forced=i;stage.scrollTo({left:offsets[i]||0,behavior:reducedMotion()?'instant':'smooth'});deferSettle();return;}
  forced=null;commit(i);delete stage.dataset.scrolling;
 }
 function deferSettle(){clearTimeout(timer);timer=setTimeout(settle,125);}
 function observeScroll(){
  if(raf)return;
  raf=requestAnimationFrame(()=>{raf=0;if(!stage.isConnected)return;
   if(forced===null&&!drag?.locked)show(nearest());
   if(!drag?.locked)deferSettle();
  });
 }
 function installObserver(){
  observer?.disconnect();if(!('IntersectionObserver'in window))return;
  // Narrow center strip detects the card nearest the viewport center even on
  // desktop where several full-size cards can be visible simultaneously.
  const side=Math.max(0,Math.floor((stage.clientWidth-Math.min(72,stage.clientWidth*.35))/2));
  observer=new IntersectionObserver(()=>observeScroll(),{root:stage,rootMargin:'0px -'+side+'px 0px -'+side+'px',threshold:[0,.08,.18,.35]});
  cards.forEach(c=>observer.observe(c));
 }
 stage.addEventListener('scroll',()=>{stage.dataset.scrolling='true';observeScroll();}, {...opts,passive:true});
 stage.addEventListener('scrollend',settle,opts);
 stage.addEventListener('click',e=>{
  const card=e.target.closest('[data-home-card]');if(!card||performance.now()<suppress)return;
  const i=Number(card.dataset.homeCard);if(i===active&&forced===null&&!drag){onOpen(i);return;}select(i);
 },opts);
 dots?.addEventListener('click',e=>{const dot=e.target.closest('[data-home-dot]');if(dot)select(+dot.dataset.homeDot);},opts);
 stage.addEventListener('keydown',e=>{
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
  e.preventDefault();select(e.key==='Home'?0:e.key==='End'?n-1:active+(e.key==='ArrowRight'?1:-1));
 },opts);
 stage.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||n<2||!e.target.closest('[data-home-card]'))return;
  forced=null;
  // Touch remains entirely native (including fling momentum and snap).
  if(e.pointerType==='touch')return;
  drag={id:e.pointerId,x:e.clientX,y:e.clientY,start:stage.scrollLeft,lastX:e.clientX,lastT:performance.now(),v:0,locked:false};
 },opts);
 stage.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.id)return;
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
  if(!drag.locked){if(Math.abs(dy)>Math.abs(dx)*1.15&&Math.abs(dy)>9){drag=null;return;}if(Math.abs(dx)<8)return;drag.locked=true;stage.dataset.dragging='true';stage.setPointerCapture(e.pointerId);}
  const now=performance.now(),v=(e.clientX-drag.lastX)/Math.max(1,now-drag.lastT)*1000/step;
  drag.v=.65*drag.v+.35*v;drag.lastX=e.clientX;drag.lastT=now;
  stage.scrollLeft=clamp(drag.start-dx,0,offsets.at(-1)||0);
 },opts);
 function release(e,cancel=false){
  if(!drag||e.pointerId!==drag.id)return;
  const d=drag;drag=null;if(!d.locked)return;
  suppress=performance.now()+350;
  if(stage.hasPointerCapture(e.pointerId))stage.releasePointerCapture(e.pointerId);
  delete stage.dataset.dragging;
  const dx=e.clientX-d.x,v=performance.now()-d.lastT>120?0:d.v;
  const start=offsets.reduce((best,pos,i)=>Math.abs(pos-d.start)<Math.abs(offsets[best]-d.start)?i:best,0);
  const delta=!cancel&&(Math.abs(dx)>step*.23||Math.abs(v)>1.3&&Math.abs(dx)>18)?(dx<0?1:-1):0;
  select(start+delta);
 }
 stage.addEventListener('pointerup',e=>release(e),opts);stage.addEventListener('pointercancel',e=>release(e,true),opts);stage.addEventListener('lostpointercapture',e=>release(e,true),opts);stage.addEventListener('dragstart',e=>e.preventDefault(),opts);
 function resize(){if(!stage.isConnected||stage.clientWidth===lastWidth&&cards[0].offsetWidth===lastCardWidth)return;measure();select(active,{instant:true});installObserver();}
 measure();show(active);stage.scrollLeft=offsets[active]||0;installObserver();
 if('ResizeObserver'in window){resizer=new ResizeObserver(()=>resize());resizer.observe(stage);}
 else window.addEventListener('resize',resize,opts);
 return {select,dispose(){abort.abort();observer?.disconnect();resizer?.disconnect();cancelAnimationFrame(raf);clearTimeout(timer);}};
}
