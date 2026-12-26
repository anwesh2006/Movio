// Small original vector avatars. Fixed preset identifiers; no image URLs, uploads or user input in SVG.
export const AVATAR_PRESETS=Object.freeze([
 ['orbit','Orbit','#b5dbd4','#172b2a','<circle cx="24" cy="24" r="8"/><ellipse cx="24" cy="24" rx="18" ry="7" transform="rotate(-38 24 24)"/><circle cx="36" cy="14" r="2.5" fill="currentColor" stroke="none"/>'],
 ['clapper','Clapper','#e0cab1','#30251e','<rect x="11" y="20" width="26" height="16" rx="3"/><path d="M11 20 9 13 34 7l2 7-25 6m4-9 6 6m6-10 6 7M12 27h24"/>'],
 ['spark','Spark','#efe4b6','#30291b','<path d="M24 8c2 10 6 14 16 16-10 2-14 6-16 16-2-10-6-14-16-16 10-2 14-6 16-16Z"/><path d="M36 8v7m-3.5-3.5h7"/>'],
 ['moon','Moon','#c6c4dc','#25263b','<path d="M34 32A15 15 0 1 1 17 10 13 13 0 0 0 34 32Z"/><path d="M33 9v9m-4.5-4.5h9"/>'],
 ['ghost','Ghost','#e0e0dd','#353535','<path d="M12 36V22a12 12 0 0 1 24 0v14l-6-4-6 4-6-4Z"/><path d="M20 23v2m8-2v2"/>'],
 ['reel','Reel','#c8d2ea','#222b3b','<circle cx="24" cy="23" r="15"/><circle cx="24" cy="23" r="2" fill="currentColor"/><circle cx="24" cy="15" r="3"/><circle cx="32" cy="23" r="3"/><circle cx="24" cy="31" r="3"/><circle cx="16" cy="23" r="3"/>'],
 ['mountain','Mountain','#c7d7b6','#283224','<circle cx="34" cy="12" r="4"/><path d="M6 35 19 13l9 14 5-7 9 15H6Zm9-15 4 5 4-5"/>'],
 ['cat','Cat','#e2c1d0','#392632','<path d="M12 30V13l9 6h6l9-6v17a12 9 0 0 1-24 0Z"/><path d="M19 28h1m8 0h1m-6 5 1 1 1-1m-13-3-5-1m29 1 5-1"/>']
]);
export const AVATARS=Object.freeze(AVATAR_PRESETS.map(p=>p[0]));
export function validAvatar(id){return typeof id==='string'&&AVATAR_PRESETS.some(p=>p[0]===id);}
export function avatarGraphic(id){
 const [, , color,bg,shape]=AVATAR_PRESETS.find(p=>p[0]===id)||AVATAR_PRESETS[0];
 return '<svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><rect width="48" height="48" rx="24" fill="'+bg+'"/><g color="'+color+'" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.85">'+shape+'</g></svg>';
}
