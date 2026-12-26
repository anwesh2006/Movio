import test from 'node:test';
import assert from 'node:assert/strict';
import {reelDecision,resistance,advanceSpring,RELEASE} from '../public/motion.mjs';
import {officialTrailer,ratingMarkup} from '../public/reel.mjs';
test('short flick vs slow pull, resistant first item, overscroll bounds',()=>{
 assert.equal(reelDecision(-44,-700,800),true);assert.equal(reelDecision(-44,-130,800),false);
 assert.equal(reelDecision(61,-710,800),false);assert.equal(reelDecision(-120,0,800),true);
 assert.ok(resistance(300,700,true)<resistance(300,700));assert.ok(resistance(9000,700)<700);
 assert.ok(resistance(-130,700)<0);assert.equal(resistance(0,600),0);
});
test('weighted release carries velocity, overshoots subtly and settles',()=>{
 let x=0,v=0,max=0,n=0;for(;n<150;n++){[x,v]=advanceSpring(x,v,1,1/120,RELEASE);max=Math.max(max,x);}
 assert.ok(max>1&&max<1.08);assert.ok(Math.abs(x-1)<.001);
});
test('only well-formed official ID becomes a standard provider link',()=>{
 assert.equal(officialTrailer('0123456789a'),'https://www.youtube.com/watch?v=0123456789a');assert.equal(officialTrailer('javascript:alert(1)'),null);
});
test('range supports nullable rating and half-stars',()=>{
 assert.match(ratingMarkup(null),/aria-valuetext="Unrated"/);assert.match(ratingMarkup(4.5),/step="0.5" value="4.5"/);
});
