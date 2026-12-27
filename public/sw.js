const CACHE='movio-shell-131a22c287214d8e';
const SHELL=['./','./index.html','./launch-131a22c287214d8e.mjs','./motion.mjs','./reel.mjs','./reel-clips.mjs','./search-fast.mjs','./home.mjs','./social.mjs','./social.css','./account.mjs','./avatars.mjs','./remote-catalog.mjs','./style.css','./catalog.mjs','./engine.mjs','./importer.mjs','./manifest.webmanifest','./icon.svg','./tmdb-attribution.svg'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('movio-shell-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin||new URL(e.request.url).pathname.includes('/api/'))return;
 const path=new URL(e.request.url).pathname;
 if(e.request.mode==='navigate')e.respondWith(fetch(e.request).catch(()=>caches.match('./index.html')));
 else if(/\/launch-[a-f0-9]{16}\.mjs$/.test(path))e.respondWith(caches.match(e.request).then(hit=>hit||fetch(e.request)));
 else if(SHELL.some(x=>path.endsWith(x.slice(1))))e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));
});
