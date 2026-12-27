// Curated, individually verified, silent public-domain excerpts only.
// Add entries after checking the exact source edition, excerpt rights, absence
// of audio/music and spoiler context. Never add a remote movie/video URL.
// Media must be a short, same-origin, opaque-named .mp4 or .webm file.
export const approvedClips = [
 {
  "id": "tmdb-961",
  "tmdbId": 961,
  "title": "The General",
  "year": 1926,
  "language": "en",
  "runtime": 79,
  "genres": [
   "Comedy",
   "War",
   "Romance"
  ],
  "description": "An engineer races to recover his locomotive amid the American Civil War.",
  "director": "Clyde Bruckman and Buster Keaton",
  "clip": "/reel-clips/amber-track.mp4",
  "sourceTitle": "The General (1926) – short video selection",
  "sourceUrl": "https://commons.wikimedia.org/wiki/File:The_General_(1926)_-_short_video_selection.ogv",
  "rights": "Public-domain silent United Artists footage (Wikimedia Commons). Excerpt 00:07–00:17.6 of the source selection; portrait crop, H.264 conversion, no audio. Includes only the locomotive in motion, not the bridge sequence.",
  "mime": "video/mp4",
  "silent": true,
  "spoilerSafe": true,
  "orientation": "portrait"
 },
 {
  "id": "tmdb-775",
  "tmdbId": 775,
  "title": "A Trip to the Moon",
  "year": 1902,
  "language": "fr",
  "runtime": 15,
  "genres": [
   "Adventure",
   "Sci-fi",
   "Comedy"
  ],
  "description": "A group of astronomers prepares an extraordinary journey to the Moon.",
  "director": "Georges Méliès",
  "clip": "/reel-clips/lunar-workshop.mp4",
  "sourceTitle": "Le Voyage dans la Lune (Georges Méliès, 1902)",
  "sourceUrl": "https://commons.wikimedia.org/wiki/File:Le_Voyage_dans_la_Lune_(Georges_M%C3%A9li%C3%A8s,_1902).ogv",
  "rights": "Public-domain silent Georges Méliès footage (Wikimedia Commons, Internet Archive source). Excerpt 02:40–02:53: workshop preparation; portrait crop and H.264 conversion, no audio.",
  "mime": "video/mp4",
  "silent": true,
  "spoilerSafe": true,
  "orientation": "portrait"
 },
 {
  "id": "tmdb-144432",
  "tmdbId": 144432,
  "title": "The Enchanted Drawing",
  "year": 1900,
  "language": "en",
  "runtime": 2,
  "genres": [
   "Animation",
   "Comedy",
   "Fantasy"
  ],
  "description": "A cartoonist performs a series of stop-camera illusions using a sketch pad.",
  "director": "J. Stuart Blackton",
  "clip": "/reel-clips/ink-trick.mp4",
  "sourceTitle": "The Enchanted Drawing (1900), Library of Congress copy",
  "sourceUrl": "https://commons.wikimedia.org/wiki/File:The_Enchanted_Drawing.ogv",
  "rights": "Public-domain J. Stuart Blackton footage, Library of Congress Origins of American Animation, silent conversion by Dave Pape (Wikimedia Commons). Excerpt 00:34–00:47; portrait fit, soft background, H.264 conversion, no audio.",
  "mime": "video/mp4",
  "silent": true,
  "spoilerSafe": true,
  "orientation": "portrait"
 },
 {
  "id": "tmdb-134750",
  "tmdbId": 134750,
  "title": "Humorous Phases of Funny Faces",
  "year": 1906,
  "language": "en",
  "runtime": 3,
  "genres": [
   "Animation",
   "Comedy"
  ],
  "description": "A cartoonist draws faces and figures on a blackboard in a pioneering animation.",
  "director": "J. Stuart Blackton",
  "clip": "/reel-clips/chalk-motion.mp4",
  "sourceTitle": "Humorous Phases of Funny Faces (1906), Library of Congress copy",
  "sourceUrl": "https://commons.wikimedia.org/wiki/File:Humorous_Phases_of_Funny_Faces.ogv",
  "rights": "Public-domain J. Stuart Blackton footage from the Library of Congress (Wikimedia Commons). Excerpt 00:30–00:44: initial chalk face drawing; portrait fit and H.264 conversion, no audio.",
  "mime": "video/mp4",
  "silent": true,
  "spoilerSafe": true,
  "orientation": "portrait"
 }
];

const clean=(s,max)=>typeof s==='string'&&s.trim()&&s.length<=max&&!/[\u0000-\u001f\u007f]/.test(s)?s.trim():null;
const asset=/^\/reel-clips\/([a-z0-9][a-z0-9-]{0,79})\.(mp4|webm)$/;
const genreSet=new Set(['Action','Adventure','Animation','Comedy','Crime','Documentary','Drama','Family','Fantasy','History','Horror','Music','Mystery','Romance','Sci-fi','Thriller','War','Western']);
export function validateApprovedClip(x){
 if(!x||x.silent!==true||x.spoilerSafe!==true||!Number.isSafeInteger(x.tmdbId)||x.tmdbId<=0||x.tmdbId>2147483647||x.id!=='tmdb-'+x.tmdbId)return null;
 const path=typeof x.clip==='string'?asset.exec(x.clip):null,title=clean(x.title,250),sourceTitle=clean(x.sourceTitle,300),rights=clean(x.rights,750);
 if(!path||!title||!sourceTitle||!rights||!Number.isInteger(x.year)||x.year<1880||x.year>1931||!['portrait','landscape'].includes(x.orientation))return null;
 if(x.mime!=='video/'+path[2])return null;
 let url;try{url=new URL(x.sourceUrl);}catch{return null;}
 if(url.protocol!=='https:'||url.username||url.password||url.hash||url.port||url.href.length>1000)return null;
 const director=clean(x.director,200)||'',language=/^[a-z]{2}$/.test(x.language||'')?x.language:'';
 const genres=Array.isArray(x.genres)?[...new Set(x.genres.filter(g=>genreSet.has(g)))]:[];
 const film={id:x.id,title,year:x.year,runtime:Number.isFinite(x.runtime)&&x.runtime>0&&x.runtime<=1000?Math.round(x.runtime):null,language,director,genres,traits:[],description:clean(x.description,1800)||'',aliases:[],source:'TMDB',poster:null,backdrop:null,score:null};
 return Object.freeze({id:x.id,tmdbId:x.tmdbId,key:path[1],url:x.clip,mime:x.mime,orientation:x.orientation,sourceTitle,sourceUrl:url.href,rights,film:Object.freeze(film),curated:true,silent:true});
}
const clips=new Map(),byKey=new Map();
for(const row of approvedClips){
 const c=validateApprovedClip(row);if(c&&!clips.has(c.id)&&!byKey.has(c.key)){clips.set(c.id,c);byKey.set(c.key,c);}
}
export const curatedFilms=Object.freeze([...clips.values()].map(c=>c.film));
export const curatedPreview=id=>clips.get(id)||null;
export const curatedClipFromHash=hash=>{
 const p=new URLSearchParams(String(hash||'').replace(/^#/,''));
 return [...p.keys()].length===1&&p.has('clip')?byKey.get(p.get('clip'))||null:null;
};
export function curatedShareUrl(id,base){
 const c=curatedPreview(id);if(!c)return null;
 try{const url=new URL(base);if(!['https:','http:'].includes(url.protocol))return null;url.username='';url.password='';url.search='';url.hash='clip='+c.key;return url.href;}catch{return null;}
}
