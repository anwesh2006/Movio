import {normalizeTitle,updateLibrary} from './engine.mjs';
const MAX_FILE=12*1024*1024,MAX_UNPACK=20*1024*1024,MAX_ROWS=12000;
const kinds=new Set(['watched','ratings','diary','reviews','watchlist']);
export function parseCSV(text) {
 text=String(text).replace(/^\uFEFF/,'');
 let row=[],field='',quoted=false,closed=false,rows=[];
 const push=()=>{row.push(field);field='';closed=false;};
 const line=()=>{push();if(row.some(x=>x.trim()))rows.push(row);row=[];if(rows.length>MAX_ROWS+1)throw Error('Too many CSV rows.');};
 for(let i=0;i<text.length;i++){
  let c=text[i];
  if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;}
  else if(c===',')push();
  else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;line();}
  else if(c==='"'&&!field&&!closed)quoted=true;
  else if(closed||c==='"')throw Error('Malformed CSV quoting.');
  else field+=c;
  if(field.length>250000)throw Error('CSV field too long.');
 }
 if(quoted)throw Error('Unclosed CSV quote.');
 if(field||row.length)line();
 if(!rows.length)return [];
 const header=rows.shift().map(x=>x.trim().toLowerCase());
 if(new Set(header).size!==header.length||!header.includes('name'))throw Error('Expected a Letterboxd CSV with a Name column.');
 return rows.map((r,i)=>{if(r.length!==header.length)throw Error('CSV row '+(i+2)+' has an unexpected column count.');return Object.fromEntries(header.map((key,n)=>[key,r[n]]));});
}
const archiveView=b=>new DataView(b.buffer,b.byteOffset,b.byteLength);
const crc32=b=>{let c=0xffffffff;for(const x of b){c^=x;for(let j=0;j<8;j++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;};
export async function unzipSelected(buf) {
 const bytes=new Uint8Array(buf);if(bytes.length>MAX_FILE||bytes.length<22)throw Error('Invalid or oversized ZIP.');
 const v=archiveView(bytes),u16=(p)=>v.getUint16(p,true),u32=(p)=>v.getUint32(p,true);
 let end=-1;for(let p=bytes.length-22;p>=Math.max(0,bytes.length-65557);p--)if(u32(p)===0x06054b50&&p+22+u16(p+20)===bytes.length){end=p;break;}
 if(end<0||u16(end+4)||u16(end+6)||u16(end+8)!==u16(end+10))throw Error('Unsupported ZIP directory.');
 let count=u16(end+10),size=u32(end+12),p=u32(end+16),limit=p+size;
 if(count>150||limit>end||p>limit)throw Error('ZIP directory is too large or invalid.');
 const entries={},decoder=new TextDecoder('utf-8',{fatal:true});let unpacked=0;
 for(let j=0;j<count;j++){
  if(p+46>limit||u32(p)!==0x02014b50)throw Error('Invalid ZIP entry.');
  let flag=u16(p+8),method=u16(p+10),crc=u32(p+16),compressed=u32(p+20),raw=u32(p+24),n=u16(p+28),ex=u16(p+30),com=u16(p+32),local=u32(p+42);
  if(p+46+n+ex+com>limit)throw Error('Invalid ZIP directory bounds.');
  const name=decoder.decode(bytes.slice(p+46,p+46+n));p+=46+n+ex+com;
  if(name.includes('\\')||name.startsWith('/')||name.includes('\0')||name.split('/').includes('..')||/^[A-Za-z]:/.test(name))throw Error('Unsafe file path in ZIP.');
  const kind=name.toLowerCase().replace(/\.csv$/,'');
  if(!name.toLowerCase().endsWith('.csv')||!kinds.has(kind))continue; // ignore non-root lists/private other categories
  if(entries[kind]!==undefined)throw Error('Duplicate '+kind+' CSV.');
  unpacked+=raw;
  if((flag&1)||![0,8].includes(method)||unpacked>MAX_UNPACK||raw>MAX_FILE||local+30>limit||u32(local)!==0x04034b50)throw Error('Unsupported or oversized ZIP entry.');
  let start=local+30+u16(local+26)+u16(local+28);
  if(start+compressed>limit)throw Error('Invalid ZIP data bounds.');
  const data=bytes.slice(start,start+compressed);let decoded;
  if(method===0)decoded=data;
  else {
    const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    let chunks=[],total=0;
    try{while(true){const{done,value}=await stream.read();if(done)break;total+=value.length;if(total>raw||total>MAX_FILE){await stream.cancel();throw Error('ZIP expands beyond size limit.');}chunks.push(value);}}
    finally{stream.releaseLock();}
    decoded=new Uint8Array(total);let at=0;for(const c of chunks){decoded.set(c,at);at+=c.length;}
  }
  if(decoded.length!==raw||crc32(decoded)!==crc)throw Error('ZIP checksum or size mismatch.');
  entries[kind]=decoder.decode(decoded);
 }
 if(p!==limit)throw Error('ZIP directory size mismatch.');
 if(!Object.keys(entries).length)throw Error('No supported root Letterboxd CSV files found.');
 return entries;
}
export async function readExport(file,kindOverride) {
 if(!file||file.size>MAX_FILE)throw Error('Choose a ZIP or CSV no larger than 12 MB.');
 if(file.name.toLowerCase().endsWith('.zip'))return unzipSelected(await file.arrayBuffer());
 if(!file.name.toLowerCase().endsWith('.csv'))throw Error('Choose a .zip or .csv file.');
 const kind=kindOverride||file.name.toLowerCase().replace(/\.csv$/,'');
 if(!kinds.has(kind))throw Error('Choose the CSV category (watched, ratings, diary, reviews, watchlist).');
 return {[kind]:await file.text()};
}
const validDate=x=>/^\d{4}-\d{2}-\d{2}$/.test(x||'')&&!isNaN(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
function candidatesFor(title,year,catalog){
 const name=normalizeTitle(title);
 return catalog.filter(x=>(!year||x.year===year)&&[x.title,...x.aliases].some(t=>normalizeTitle(t)===name));
}
export function previewImport(entries,catalog,{includeNotes=false}={}) {
 let rows=[],invalid=0;
 for(const [kind,csv] of Object.entries(entries)){
   if(!kinds.has(kind)||kind==='reviews'&&!includeNotes)continue;
   const parsed=parseCSV(csv);
   for(const raw of parsed){
     const title=raw.name?.trim(),year=raw.year?.trim()?Number(raw.year):null;
     if(!title||title.length>500||(year!==null&&(!Number.isInteger(year)||year<1850||year>2100))){invalid++;continue;}
     let rating=raw.rating?.trim()?Number(raw.rating):null;
     if(rating!==null&&(!Number.isFinite(rating)||rating<.5||rating>5||rating*2%1)){invalid++;continue;}
     const watchedDate=raw['watched date']?.trim()||null;
     if(watchedDate&&!validDate(watchedDate)){invalid++;continue;}
     const review=includeNotes?(raw.review||'').slice(0,10000):'';
     if(kind==='reviews'&&!review)continue;
     const candidates=candidatesFor(title,year,catalog);
     const id=candidates.length===1&&year!==null?candidates[0].id:null;
     const observedDate=validDate(raw.date?.trim())?raw.date.trim():null;
     const canonical=[kind,normalizeTitle(title),year,rating,watchedDate,observedDate,review];
     const fingerprint=JSON.stringify(canonical); // local provenance; raw URLs are never requested
     rows.push({key:fingerprint,kind,title,year,rating,watchedDate,observedDate,review,match:id,candidates:candidates.map(f=>f.id),skip:false});
     if(rows.length>MAX_ROWS)throw Error('Too many records in this import.');
   }
 }
 const unique=[];const keys=new Set();for(const r of rows)if(!keys.has(r.key)){unique.push(r);keys.add(r.key);} 
 return {rows:unique,invalid,duplicates:rows.length-unique.length,files:Object.keys(entries).filter(x=>kinds.has(x))};
}
function rowPatch(r,prev,overwrite){
 let patch={};
 if(r.kind==='watchlist')patch.watchlist=true;
 else {
  patch.watched=true;
  if(r.watchedDate)patch.watchDates=[...new Set([...(prev?.watchDates||[]),r.watchedDate])].sort();
  if(r.rating!==null&&(overwrite||prev?.rating==null||prev.rating===r.rating))patch.rating=r.rating;
  if(r.review&&(overwrite||!prev?.review||prev.review===r.review))patch.review=r.review;
 }
 return patch;
}
export function importPlan(preview,state,catalog,{overwrite=false}={}) {
 const activeKeys=new Set(state.imports.filter(b=>!b.undone).flatMap(b=>b.keys));
 const projected={library:structuredClone(state.library)};
 return preview.rows.map(r=>{
  if(r.skip)return {...r,status:'skipped'};
  if(!r.match||!catalog.some(f=>f.id===r.match))return {...r,status:'unmatched'};
  if(activeKeys.has(r.key+'|'+r.match))return {...r,status:'duplicate'};
  const prev=projected.library[r.match];
  const conflict=!!(prev&&r.rating!==null&&prev.rating!==null&&prev.rating!==r.rating||prev&&r.review&&prev.review&&prev.review!==r.review);
  if(conflict&&!overwrite)return {...r,status:'conflict'};
  const already=prev&&((r.kind==='watchlist'&&prev.watchlist)||(r.kind==='watched'&&prev.watched&&!r.rating)||(r.kind==='ratings'&&prev.rating===r.rating)||(r.kind==='diary'&&r.watchedDate&&prev.watchDates.includes(r.watchedDate)&&(!r.rating||r.rating===prev.rating))||(r.kind==='reviews'&&r.review===prev.review&&(!r.rating||r.rating===prev.rating)));
  if(already&&!conflict)return {...r,status:'duplicate'};
  updateLibrary(projected,r.match,rowPatch(r,prev,overwrite),'preview');
  activeKeys.add(r.key+'|'+r.match);
  return {...r,status:conflict?'conflict':'ready'};
 });
}
export function commitImport(preview,state,catalog,{overwrite=false,now=new Date().toISOString()}={}) {
 const plan=importPlan(preview,state,catalog,{overwrite}),before={},changed={},keys=[];
 let imported=0,skipped=0,unmatched=0,duplicates=0,conflicts=0;
 for(const r of plan){
  if(r.status==='unmatched'){unmatched++;continue;}if(r.status==='duplicate'){duplicates++;continue;}if(r.status==='skipped'){skipped++;continue;}if(r.status==='conflict'&&!overwrite){conflicts++;continue;}
  const prev=state.library[r.match];
  // Preserve earlier local rating/review unless explicit conflict overwrite; within one batch, first explicit value wins by default.
  if(!Object.hasOwn(before,r.match))before[r.match]=prev?structuredClone(prev):null;
  changed[r.match]=updateLibrary(state,r.match,rowPatch(r,prev,overwrite),now).revision;keys.push(r.key+'|'+r.match);imported++;
 }
 const b={id:globalThis.crypto?.randomUUID?.()||'batch-'+Date.now(),at:now,keys,before,changed,imported,skipped,unmatched,duplicates,conflicts,undone:false};
 if(imported)state.imports.push(b);
 return b;
}
export function undoBatch(state,id){
 const b=state.imports.find(x=>x.id===id);if(!b||b.undone)return {restored:0,preserved:0};
 let restored=0,preserved=0;
 for(const [film,revision] of Object.entries(b.changed)){
  if(state.library[film]?.revision!==revision){preserved++;continue;}
  if(b.before[film]===null)delete state.library[film];
  else state.library[film]={...structuredClone(b.before[film]),revision:revision+1,updatedAt:new Date().toISOString()};
  restored++;
 }
 b.undone=true;b.before={};b.keys=[];return{restored,preserved};
}
