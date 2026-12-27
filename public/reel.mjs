// No external player scripts, tracking, or music. Only individually verified
// silent clips and user-supplied files can play inline. Ordinary trailers open at source.
import {DRAG, RELEASE, RATING, follower, reducedMotion, resistance, reelDecision} from './motion.mjs';
import {curatedPreview} from './reel-clips.mjs';

let activePlayback=null;
const clips=new Map();
export function officialTrailer(key) {
 return typeof key==='string' && /^[A-Za-z0-9_-]{11}$/.test(key)
  ? 'https://www.youtube.com/watch?v='+key : null;
}
export function ownPreview(id){return clips.get(id)||null;}
export function playablePreview(id){return ownPreview(id)||curatedPreview(id);}
export function togglePlayback(){activePlayback?.toggle?.();}
export function forgetPreview(id){
 const clip=clips.get(id);if(!clip)return;
 if(activePlayback?.id===id)stopPlayback();
 URL.revokeObjectURL(clip.url);clips.delete(id);
}
export function forgetAllPreviews(){for(const id of [...clips.keys()])forgetPreview(id);}
export function supplyPreview(id,file){
 if(!file || !/^video\/(mp4|webm|quicktime|ogg)$/.test(file.type))throw Error('Choose an MP4, WebM, MOV or Ogg video.');
 if(!file.size || file.size>50*1024*1024)throw Error('Choose a nonempty clip smaller than 50 MB.');
 if(!clips.has(id) && clips.size>=5)throw Error('Remove a preview first. Five local clips can be open at once.');
 forgetPreview(id);clips.set(id,{url:URL.createObjectURL(file)});
}
export function stopPlayback(){
 if(!activePlayback)return;
 const {video,cleanup}=activePlayback;activePlayback=null;cleanup();video.pause();
 video.removeAttribute('src');video.load();video.remove();
}
export function mountPlayback(card,id){
 stopPlayback();const clip=playablePreview(id);if(!clip||!card?.isConnected)return;
 const slot=card.querySelector('.reel-media'),mediaControl=card.querySelector('[data-reel-play]'),sound=card.querySelector('[data-reel-sound]'),notice=card.querySelector('.player-notice'),progress=card.querySelector('.reel-progress i');
 if(!slot||!mediaControl||!sound)return;
 const video=document.createElement('video');video.className='own-video'+(clip.curated?' curated-video':'');
 video.muted=true;video.defaultMuted=true;video.playsInline=true;video.loop=true;video.preload='metadata';
 video.setAttribute('aria-label',clip.curated?'Silent film excerpt':'Your preview');video.disablePictureInPicture=false;
 // No cropping or stretching of a source. Portrait exports use the full
 // feed, while true landscape material is letterboxed within the reel.
 const listeners=new AbortController(),opts={signal:listeners.signal};let inView=false,pausedByUser=false,errored=false;
 const msg=m=>{if(notice){notice.textContent=m;notice.hidden=!m;}};
 const sync=()=>{mediaControl.textContent=video.paused?(clip.curated?'Play clip':'Play preview'):(clip.curated?'Pause clip':'Pause preview');mediaControl.setAttribute('aria-label',video.paused?(clip.curated?'Play clip':'Play preview'):(clip.curated?'Pause clip':'Pause preview'));sound.textContent=video.muted?'Sound off':'Sound on';sound.setAttribute('aria-label',video.muted?'Unmute preview':'Mute preview');sound.setAttribute('aria-pressed',String(!video.muted));};
 const play=()=>{if(errored||!card.isConnected||document.hidden||!inView)return;video.play().then(()=>msg('')).catch(()=>{if(activePlayback?.video===video&&!document.hidden){msg(clip.curated?'Tap Play clip to start.':'Tap Play preview to start');sync();}});};
 const toggle=()=>{if(errored)return;if(video.paused){pausedByUser=false;play();}else{pausedByUser=true;video.pause();}};
 const mq=matchMedia('(prefers-reduced-motion: reduce)'),allowAuto=()=>!mq.matches&&!navigator.connection?.saveData&&!pausedByUser;
 const observe=()=>{if(inView&&!document.hidden&&allowAuto())play();else if(!inView||document.hidden||mq.matches)video.pause();};
 video.addEventListener('playing',()=>{card.dataset.playing='true';card.dataset.started='true';sync();},opts);
 video.addEventListener('pause',()=>{card.dataset.playing='false';sync();},opts);
 video.addEventListener('loadeddata',()=>{card.dataset.started='true';},opts);
 video.addEventListener('timeupdate',()=>{if(progress&&Number.isFinite(video.duration)&&video.duration>0)progress.style.transform='scaleX('+Math.min(1,video.currentTime/video.duration)+')';},opts);
 video.addEventListener('error',()=>{errored=true;card.dataset.playing='false';delete card.dataset.started;card.dataset.clipError='true';video.hidden=true;video.pause();mediaControl.hidden=true;sound.hidden=true;msg('This clip could not load. Reveal for trailer availability.');},opts);
 mediaControl.addEventListener('click',toggle,opts);
 if(!clip.silent)sound.addEventListener('click',()=>{video.muted=!video.muted;sync();},opts);
 const io=typeof IntersectionObserver==='function'?new IntersectionObserver(([entry])=>{inView=entry.isIntersecting&&entry.intersectionRatio>=.6;observe();},{threshold:[0,.6]}):null;
 document.addEventListener('visibilitychange',observe,opts);mq.addEventListener('change',observe,opts);
 window.addEventListener('pagehide',stopPlayback,opts);
 activePlayback={id,video,toggle,cleanup:()=>{listeners.abort();io?.disconnect();delete card.dataset.playing;delete card.dataset.started;delete card.dataset.clipError;if(progress)progress.style.transform='scaleX(0)';}};
 slot.append(video);video.src=clip.url;mediaControl.hidden=false;sound.hidden=!!clip.silent;sync();
 if(io)io.observe(card);else{inView=true;observe();}
}

export function attachReel(card,{onAdvance,canBack,onBack,onReveal=()=>{},onStart=()=>{},onCancel=()=>{},onIntent=()=>{},onTap=()=>{}}) {
 let locked=false,drag=null,wheel=0,wheelAt=0,boundary=null,x=0,y=0;const abort=new AbortController(),opts={signal:abort.signal};
 const stage=card.parentElement,next=stage.querySelector('.next-preview'),previous=stage.querySelector('.previous-preview'),hint=card.querySelector('.swipe-hint');
 function draw(){
  if(!card.isConnected)return;
  const h=Math.max(1,stage.clientHeight),w=Math.max(1,stage.clientWidth),progress=Math.min(1,(Math.abs(x)||Math.abs(y))/(x?w:h));
  card.style.transform=x||y?'translate3d('+x+'px,'+y+'px,0)':'';
  if(next){next.style.opacity=y<0?'1':'0';next.style.transform='translate3d(0,'+Math.max(0,h+y)+'px,0)';}
  if(previous){previous.style.opacity=y>0?'1':'0';previous.style.transform='translate3d(0,'+Math.min(0,y-h)+'px,0)';}
  card.style.setProperty('--drift',(-y*.08)+'px');
  if(hint){hint.textContent=x>0?'Reveal film':x<0?'Swipe right to reveal':y>0?(canBack()?'Previous film':'First film'):'Next film';hint.style.opacity=String(Math.min(1,progress*5));}
  if(boundary&&(boundary.axis==='x'?x*boundary.direction>=w:y*boundary.direction>=h)){const f=boundary.finish;boundary=null;queueMicrotask(f);}
 }
 const vertical=follower(0,v=>{y=v;draw();}),horizontal=follower(0,v=>{x=v;draw();});
 const commit=(direction,velocity=0,axis='y')=>{
  if(locked||axis==='y'&&!canBack()&&direction>0||axis==='x'&&direction!==1)return;
  locked=true;onStart();const physics=axis==='x'?horizontal:vertical,dest=((axis==='x'?stage.clientWidth:stage.clientHeight)+1)*direction;
  let fired=false;
  const fire=()=>{if(fired||!card.isConnected)return;fired=true;boundary=null;physics.stop();if(axis==='x')onReveal();else direction<0?onAdvance():onBack();};
  if(reducedMotion()){fire();return;}
  boundary={direction,axis,finish:fire};physics.to(dest,{preset:RELEASE,velocity:Math.max(-2400,Math.min(2400,velocity)),done:fire});
 };
 card.addEventListener('pointerdown',e=>{
  if(locked||drag||!e.isPrimary||e.button!==0||e.target.closest('a,button,input,select,summary,[data-noswipe]'))return;
  vertical.stop();horizontal.stop();drag={pointer:e.pointerId,x:e.clientX,y:e.clientY,startX:x,startY:y,axis:null,delta:0,samples:[[performance.now(),e.clientX,e.clientY]]};
  try{card.setPointerCapture(e.pointerId);}catch{}
 },opts);
 card.addEventListener('pointermove',e=>{
  if(!drag||e.pointerId!==drag.pointer||locked)return;
  const rawY=e.clientY-drag.y,rawX=e.clientX-drag.x;
  if(!drag.axis&&Math.max(Math.abs(rawY),Math.abs(rawX))>8)drag.axis=Math.abs(rawY)>Math.abs(rawX)*1.1?'y':'x';
  if(!drag.axis)return;
  if(!drag.delta)onIntent();
  e.preventDefault();const now=performance.now();drag.delta=drag.axis==='y'?rawY:rawX;
  drag.samples.push([now,e.clientX,e.clientY]);drag.samples=drag.samples.filter(([t])=>now-t<125);
  if(drag.axis==='y')vertical.to(drag.startY+resistance(rawY,stage.clientHeight,rawY>0&&!canBack()),{preset:DRAG,snap:reducedMotion()});
  else horizontal.to(drag.startX+resistance(rawX,stage.clientWidth,rawX<0),{preset:DRAG,snap:reducedMotion()});
 },opts);
 function release(e,cancel){
  if(!drag||drag.pointer!==e.pointerId)return;const d=drag;drag=null;
  if(!d.axis){horizontal.to(0,{preset:RELEASE});vertical.to(0,{preset:RELEASE});if(!cancel&&Math.max(Math.abs(e.clientX-d.x),Math.abs(e.clientY-d.y))<8)onTap();return;}
  const horizontalAxis=d.axis==='x',now=performance.now(),sample=d.samples.find(([t])=>now-t<=130&&now-t>=8);
  const velocity=sample?1000*((horizontalAxis?e.clientX:e.clientY)-sample[horizontalAxis?1:2])/Math.max(8,now-sample[0]):0;
  const span=horizontalAxis?stage.clientWidth:stage.clientHeight;
  if(!cancel&&reelDecision(d.delta,velocity,span)&&(horizontalAxis?d.delta>0:d.delta<0||canBack())){commit(Math.sign(d.delta),velocity,d.axis);return;}
  (horizontalAxis?horizontal:vertical).to(0,{preset:RELEASE,velocity:cancel?0:Math.max(-480,Math.min(480,velocity)),done:onCancel});
 }
 card.addEventListener('pointerup',e=>release(e,false),opts);
 card.addEventListener('pointercancel',e=>release(e,true),opts);
 card.addEventListener('lostpointercapture',e=>release(e,true),opts);
 card.addEventListener('dragstart',e=>e.preventDefault(),opts);
 card.addEventListener('wheel',e=>{
  if(e.ctrlKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)||e.target.closest('input,select'))return;
  if(e.cancelable)e.preventDefault();
  const time=performance.now(),delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?stage.clientHeight:1);
  if(time-wheelAt>130||Math.sign(wheel)!==Math.sign(delta))wheel=0;
  wheel+=delta;wheelAt=time;if(Math.abs(wheel)>=95){commit(-Math.sign(wheel));wheel=0;}
 },{signal:abort.signal,passive:false});
 card.addEventListener('keydown',e=>{if(e.target!==card||e.repeat)return;if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();commit(e.key==='ArrowDown'?-1:1);}else if(e.key==='ArrowRight'){e.preventDefault();commit(1,0,'x');}else if(e.key==='ArrowLeft'){e.preventDefault();}},opts);
 return {next:()=>commit(-1),back:()=>commit(1),reveal:()=>commit(1,0,'x'),dispose:()=>{abort.abort();vertical.stop();horizontal.stop();}};
}

export function ratingMarkup(value){
 const v=Number.isFinite(value)&&value>=.5&&value<=5?value:0;
 return '<div class="rating-control"><div class="section-head"><label for="rating-slider">Your rating</label><span class="rating-max">OUT OF 5</span></div><div class="rating-well"><div class="rating-bubble" aria-hidden="true"><span>'+(v?v.toFixed(1):'—')+'</span></div><div class="rating-track"><div class="rating-fill"></div><i class="rating-knob"></i></div><input id="rating-slider" name="rating" type="range" min="0" max="5" step="0.5" value="'+v+'" aria-valuetext="'+(v?v+' out of 5 stars':'Unrated')+'"></div><div class="rating-ends"><span>Unrated</span><span>5 stars</span></div></div>';
}
export function connectRating(el){
 if(!el)return ()=>{};
 const box=el.closest('.rating-control'),out=box.querySelector('.rating-bubble span'),abort=new AbortController(),opts={signal:abort.signal};
 let down=false;
 const paint=v=>{box.style.setProperty('--ratio',String(Math.max(0,Math.min(1,v))));};
 const move=follower(+el.value/5,paint,RATING,.0008);
 const zoom=follower(1,v=>box.style.setProperty('--bubble-scale',String(v)),RATING,.001);
 function set(snap=false){
  const v=+el.value,t=v/5;
  el.setAttribute('aria-valuetext',v?v+' out of 5 stars':'Unrated');out.textContent=v?v.toFixed(1):'—';
  move.to(t,{snap});zoom.to(.82+t*.36+(down?.12:0),{snap});
 }
 el.addEventListener('input',()=>set(),opts);
 el.addEventListener('pointerdown',()=>{down=true;set();},opts);
 const release=()=>{if(down){down=false;set();}};
 window.addEventListener('pointerup',release,opts);window.addEventListener('pointercancel',release,opts);el.addEventListener('blur',release,opts);
 set(true);return ()=>{abort.abort();move.stop();zoom.stop();};
}
