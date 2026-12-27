// A bounded, deterministic damped spring. Semi-implicit Euler with <=1/120s
// substeps keeps both small controls and larger cards stable across frame rates.
export const CONTROL={stiffness:400,damping:28,mass:.6};
export const CARD={stiffness:240,damping:26,mass:1.1};
export const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
export function advanceSpring(value,velocity,target,dt,{stiffness,damping,mass}){
 let remaining=Math.max(0,Math.min(.05,dt));
 while(remaining>0){const step=Math.min(remaining,1/120);velocity+=(-stiffness*(value-target)-damping*velocity)/mass*step;value+=velocity*step;remaining-=step;}
 return [value,velocity];
}
export function spring(from,to,{preset=CARD,velocity=0,update,done=()=>{},precision=.25,reduce=reducedMotion()}){
 let x=from,v=velocity,raf=0,alive=true,last=0,elapsed=0;
 if(reduce||Math.abs(x-to)<precision&&Math.abs(v)<precision){update(to);done();return ()=>{};}
 update(x);
 function tick(now){
  if(!alive)return;
  const dt=last?Math.min(.05,(now-last)/1000):1/60;last=now;elapsed+=dt;
  [x,v]=advanceSpring(x,v,to,dt,preset);
  if(reducedMotion()||elapsed>=1.3||Math.abs(x-to)<=precision&&Math.abs(v)<precision*12){alive=false;update(to);done();return;}
  update(x);raf=requestAnimationFrame(tick);
 }
 raf=requestAnimationFrame(tick);
 return ()=>{alive=false;cancelAnimationFrame(raf);};
}
const pressers=new WeakMap();
export function installPressFeedback(root=document){
 let down=null;
 function run(el,target){
  pressers.get(el)?.();
  const current=Number(el.style.scale)||1;
  pressers.set(el,spring(current,target,{preset:CONTROL,precision:.0006,update:v=>{el.style.scale=String(v);},done:()=>{if(target===1)el.style.scale='';}}));
 }
 root.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0)return;
  const el=e.target.closest('button:not(:disabled),a.primary,a.secondary');
  if(el&&!reducedMotion()&&!el.closest('.home-carousel')){down={el,id:e.pointerId};run(el,.96);}
 });
 const release=e=>{if(down&&down.id===e.pointerId){run(down.el,1);down=null;}};
 root.addEventListener('pointerup',release);root.addEventListener('pointercancel',release);
 window.addEventListener('blur',()=>{if(down){run(down.el,1);down=null;}});
}
export function enterView(main){
 if(reducedMotion())return;
 // The Web Animations API gives the browser one composited opacity/transform
 // animation per leading block. Avoid JS frame loops, filters and width changes.
 const blocks=[...main.children].filter(el=>el.getBoundingClientRect().top<innerHeight).slice(0,3);
 blocks.forEach((el,i)=>{if(typeof el.animate!=='function')return;
  el.animate([{transform:'translateY(8px)',opacity:.84},{transform:'translateY(0)',opacity:1}],{
   duration:200,delay:i*24,easing:'cubic-bezier(.2,.75,.3,1)',fill:'none'});
 });
}
// Gesture springs preserve velocity when the target changes. A heavier follower
// during drag and a slightly underdamped release make short flicks different
// from slow pulls without ever queuing transitions or blocking navigation.
export const DRAG = {stiffness:1270,damping:79,mass:1.55};
export const RELEASE = {stiffness:545,damping:48,mass:1.75};
export const RATING = {stiffness:550,damping:32,mass:1.08};
export function resistance(px, span, blocked=false) {
 const n=Math.abs(px),h=Math.max(100,span);
 return Math.sign(px)*(blocked ? h*.12*(1-Math.exp(-n/(h*.3))) : h*.94*(1-Math.exp(-n/(h*.94))));
}
export function reelDecision(distance,velocity,height) {
 // A sustained low-speed pull or a deliberate short flick. Velocity is px/s.
 const extent=Math.max(36,Math.min(112,height*.17));
 return Math.abs(distance)>=extent || (Math.abs(distance)>=28 && Math.abs(velocity)>=570 && Math.sign(velocity)===Math.sign(distance));
}
export function follower(value, update, preset=DRAG, epsilon=.12) {
 let x=value,v=0,dest=x,raf=0,last=0,complete=null;
 const draw=()=>update(x);
 function frame(now) {
  const dt=last?Math.min(.05,(now-last)/1000):1/60;last=now;
  [x,v]=advanceSpring(x,v,dest,dt,preset);
  if(reducedMotion()||(Math.abs(x-dest)<epsilon && Math.abs(v)<epsilon*16)) {
   x=dest;v=0;last=raf=0;draw();const done=complete;complete=null;done?.();return;
  }
  draw();raf=requestAnimationFrame(frame);
 }
 return {
  get value(){return x;},get velocity(){return v;},
  to(next,opts={}) {
   dest=next;if(opts.preset)preset=opts.preset;if(Number.isFinite(opts.velocity))v=opts.velocity;
   complete=opts.done||null;
   if(reducedMotion()||opts.snap){cancelAnimationFrame(raf);last=raf=0;x=dest;v=0;draw();const done=complete;complete=null;done?.();return;}
   if(!raf){last=0;raf=requestAnimationFrame(frame);}
  },
  stop(){cancelAnimationFrame(raf);last=raf=0;complete=null;}
 };
}
