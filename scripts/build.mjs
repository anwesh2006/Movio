import {cp,mkdir,readdir,stat} from 'node:fs/promises';
import {resolve} from 'node:path';
const src=resolve('public'),dest=resolve('dist');
await mkdir(dest,{recursive:true});
for(const file of await readdir(src)){if(!(await stat(src+'/'+file)).isFile())throw Error('Unexpected nested public asset');await cp(src+'/'+file,dest+'/'+file);}
console.log('Built static production assets in dist/. Optional server adapter: MOVIO_PUBLIC=dist node server.mjs');
