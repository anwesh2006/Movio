import {cp,mkdir,readdir,stat} from 'node:fs/promises';
import {resolve} from 'node:path';
const src=resolve('public'),dest=resolve('dist');
await mkdir(dest,{recursive:true});
for(const entry of await readdir(src,{withFileTypes:true})){
 if(entry.isFile()){await cp(src+'/'+entry.name,dest+'/'+entry.name);continue;}
 if(!entry.isDirectory()||entry.name!=='reel-clips')throw Error('Unexpected nested public asset');
 await mkdir(dest+'/reel-clips',{recursive:true});
 for(const media of await readdir(src+'/reel-clips',{withFileTypes:true})){
  if(!media.isFile()||!/^[a-z0-9][a-z0-9-]{0,79}\.(mp4|webm)$/.test(media.name))throw Error('Unexpected reel asset');
  await cp(src+'/reel-clips/'+media.name,dest+'/reel-clips/'+media.name);
 }
}
console.log('Built static production assets in dist/. Go HTTP preview: go run . (embeds public assets)');
