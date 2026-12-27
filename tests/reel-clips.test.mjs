import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateApprovedClip,curatedClipFromHash,curatedShareUrl} from '../public/reel-clips.mjs';
import {getFilmLikes,setFilmLike} from '../public/social.mjs';
const row={id:'tmdb-900001',tmdbId:900001,title:'Synthetic test',year:1920,language:'en',runtime:10,genres:['Drama'],clip:'/reel-clips/fx-a.mp4',mime:'video/mp4',sourceTitle:'Synthetic fixture only',sourceUrl:'https://example.invalid/fixture',rights:'Test-only silent synthetic fixture',silent:true,spoilerSafe:true,orientation:'portrait'};
test('only explicit curated silent spoiler-safe local clip manifests accepted',()=>{
 const c=validateApprovedClip(row);
 assert.equal(c.id,row.id);assert.equal(c.key,'fx-a');assert.equal(c.url,row.clip);
 for(const change of [{silent:false},{spoilerSafe:false},{clip:'https://youtube.com/clip.mp4'},{clip:'/reel-clips/../../x.mp4'},{clip:'/reel-clips/fx-a.mp4?x=y'},{year:1990},{sourceUrl:'javascript:alert(1)'},{sourceUrl:'https://user@evil.invalid/x'},{rights:''},{id:'tmdb-1'},{tmdbId:1},{mime:'video/webm'}])assert.equal(validateApprovedClip({...row,...change}),null,JSON.stringify(change));
 assert.equal(curatedClipFromHash('#clip=invalid'),null);assert.equal(curatedShareUrl('tmdb-99999999','https://example.invalid/?code=abc'),null);
});
const film={tmdbId:329865,communityProof:'verified-proof-fixture'};
function account(optedIn=true,liked=false){
 const calls=[],actor={accountMode:true,account:{id:'fixture-account'},epoch:1,async api(path,opts){
  const args=JSON.parse(opts.body);calls.push({path,args});
  if(path.endsWith('/movio_community_me'))return [{alias:'Fixture',opted_in:optedIn}];
  if(path.endsWith('/movio_community_film_likes'))return [{like_count:liked?1:0,liked}];
  if(path.endsWith('/movio_community_film_like')){liked=args.wanted;return [{like_count:liked?1:0,liked}];}
  throw Error('unexpected');
 }};return {actor,calls};
}
test('film likes require signed-in account, verified id, and membership before adding; unlike after opt-out is permitted',async()=>{
 const {actor,calls}=account(false,true);
 assert.equal((await getFilmLikes(film,{...actor,accountMode:false})).available,false);assert.equal(calls.length,0);
 assert.equal((await getFilmLikes(film,actor)).liked,true);
 const denied=await setFilmLike(film,actor,true);assert.equal(denied.needsMembership,true);assert.equal(calls.filter(c=>c.path.endsWith('/movio_community_film_like')).length,0);
 assert.equal((await setFilmLike(film,actor,false)).liked,false);
 const member=account(true,false);
 assert.deepEqual(await setFilmLike(film,member.actor,true),{available:true,likeCount:1,liked:true});
 assert.deepEqual(member.calls.at(-1).args,{movie_id:329865,film_proof:'verified-proof-fixture',wanted:true});
 assert.equal((await setFilmLike(film,member.actor,true)).likeCount,1);
 assert.equal((await setFilmLike({...film,communityProof:null},member.actor,true)).available,false);
});
