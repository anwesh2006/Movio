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
  const el=e.target.closest('button:not(:disabled)');
  if(el){down={el,id:e.pointerId};run(el,.973);}
 });
 const release=e=>{if(down&&down.id===e.pointerId){run(down.el,1);down=null;}};
 root.addEventListener('pointerup',release);root.addEventListener('pointercancel',release);
 window.addEventListener('blur',()=>{if(down){run(down.el,1);down=null;}});
}
export function enterView(main){
 if(reducedMotion())return;
 const blocks=[...main.children].filter(el=>el.offsetHeight>0).slice(0,5);
 blocks.forEach((el,i)=>{
  el.style.transform='translateY(12px)';el.style.opacity='.76';
  setTimeout(()=>{if(!el.isConnected)return;
   spring(0,1,{preset:CARD,precision:.01,update:t=>{el.style.transform='translateY('+12*(1-t)+'px)';el.style.opacity=String(Math.max(0,Math.min(1,.76+.24*t)));},
    done:()=>{el.style.transform='';el.style.opacity='';}});
  },i*38);
 });
}
