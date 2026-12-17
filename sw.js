const CACHE='puzzle-pocket-v38';
const ASSETS=['./','./index.html','./alibi.js?v=1','./grid-reference.js?v=35','./grid-reference-realistic.js?v=28','./grid-reference-three.js?v=34','./vendor/three/three.module.min.js','./vendor/three/three.core.min.js','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('puzzle-pocket-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
// A preview must never become the live game's offline home page.
const relative=e.request.url.slice(self.registration.scope.length);
if(e.request.url.startsWith(self.registration.scope)&&/^pr-\d+(?:[/?]|$)/.test(relative))return;
if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put('./index.html',copy));}return r;}).catch(()=>caches.match('./index.html')));return;}if(new URL(e.request.url).pathname.includes('/textures/grid-v3/')){e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(c=>c.put(e.request,copy)).catch(()=>{});}return response;})));return;}e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request)));});
