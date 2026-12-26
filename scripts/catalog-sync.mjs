// Backend allowlist is generated from the one curated client catalog.
import {readFile,writeFile} from 'node:fs/promises';
import {films,countries} from '../public/catalog.mjs';
const file=new URL('../catalog-data.json',import.meta.url);
const contents=JSON.stringify({films:films.map(({id,title,year,language,director,aliases})=>({id,title,year,language,director,aliases})),regions:Object.keys(countries)},null,2)+'\n';
if(process.argv.includes('--check')){if(await readFile(file,'utf8')!==contents)throw Error('Go catalog allowlist out of sync: npm run catalog:sync');}
else await writeFile(file,contents);
