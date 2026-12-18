'use strict';
/* ---------- CACHE ---------- */
const CACHE_NAME='echodeck-v1.7';
const ASSETS=['./','./index.html','./loader.js','./icon.svg','./manifest.json',
  './css/base.css','./css/components.css',
  './js/config.js','./js/utils.js','./js/core.js','./js/denoise.js','./js/lrc-editor.js','./js/search.js','./js/catalogs.js','./js/remaster.js','./js/m3u.js','./js/ui.js','./js/features.js'];
/* ---------- INSTALL ---------- */
self.addEventListener('install',e=>{ e.waitUntil(caches.open(CACHE_NAME).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())); });
/* ---------- ACTIVATE ---------- */
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE_NAME).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
/* ---------- MENSAJE ---------- */
self.addEventListener('message',e=>{ if(e.data==='purge') e.waitUntil(caches.keys().then(ks=>Promise.all(ks.map(k=>caches.delete(k))))); });
/* ---------- FETCH ---------- */
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET') return;
  const url=new URL(e.request.url);
  if(url.origin!==location.origin) return;
  if(e.request.headers.has('range')) return;
  e.respondWith(
    fetch(e.request,{cache:'no-store'}).then(r=>{
      if(r&&r.status===200){ const c=r.clone(); caches.open(CACHE_NAME).then(ch=>ch.put(e.request,c)); }
      return r;
    }).catch(()=>caches.match(e.request).then(c=>c||(e.request.mode==='navigate'?caches.match('./index.html'):Response.error())))
  );
});