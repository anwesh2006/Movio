import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceSpring,CONTROL,CARD} from '../public/motion.mjs';
for(const [name,preset] of Object.entries({CONTROL,CARD}))test(name+' spring settles consistently',()=>{
 for(const fps of [30,60,120]){let x=0,v=0;for(let j=0;j<fps*1.3;j++){[x,v]=advanceSpring(x,v,1,1/fps,preset);assert.ok(Number.isFinite(x)&&Number.isFinite(v));}assert.ok(Math.abs(x-1)<.005);}
});
