import {build} from 'esbuild';
import {readFile} from 'node:fs/promises';
const license=await readFile(new URL('./THIRD_PARTY_LICENSES.txt',import.meta.url),'utf8');
await build({entryPoints:['entry.js'],platform:'browser',format:'esm',bundle:true,target:'es2022',legalComments:'inline',minify:true,outfile:'../../public/auth-client.mjs',banner:{js:'/*! Movio bundled dependency: @supabase/auth-js 2.121.0 and tslib.\n'+license.replaceAll('*/','* /')+'\n*/'}});
