'use strict';
/* ---------- CONFIG ---------- */
const VER='mega-fix';
window.APP_VER=VER;
const CSS=['css/base.css','css/components.css'];
const JS=['js/config.js','js/utils.js','js/core.js','js/denoise.js','js/lrc-editor.js','js/search.js','js/catalogs.js','js/remaster.js','js/m3u.js','js/ui.js','js/features.js'];

/* ---------- LOADER ---------- */
const base=((document.currentScript&&document.currentScript.src)||'').replace(/[^/]*$/,'');
let failed=false;
function panel(html){ const app=document.getElementById('app'); if(app) app.innerHTML='<div class="load-error">'+html+'</div>'; }
function showError(file){
  if(failed) return; failed=true;
  panel('⚠️ No se pudo cargar <b>'+file+'</b>.<br>Verificá que exista y que el nombre coincida.<br><br><button class="btn small" onclick="window.__hardReload()">Limpiar caché y recargar</button>');
}
window.__hardReload=async function(){
  try{
    if(navigator.serviceWorker){ const rs=await navigator.serviceWorker.getRegistrations(); await Promise.all(rs.map(r=>r.unregister())); }
    if(window.caches){ const ks=await caches.keys(); await Promise.all(ks.map(k=>caches.delete(k))); }
  }catch(e){}
  location.reload();
};
/* ---------- CSS ---------- */
CSS.forEach(f=>{ const l=document.createElement('link'); l.rel='stylesheet'; l.href=base+f+'?v='+VER; l.onerror=()=>showError(f); document.head.appendChild(l); });
/* ---------- JS ---------- */
JS.forEach(f=>{ const s=document.createElement('script'); s.src=base+f+'?v='+VER; s.async=false; s.onerror=()=>showError(f); document.head.appendChild(s); });
/* ---------- VERIFICACIÓN ---------- */
window.addEventListener('load',()=>{
  if(failed) return;
  if(window.__edBoot!==true){
    failed=true;
    panel('⚠️ El arranque no terminó (probable caché vieja del Service Worker).<br>Versión esperada: <b>'+VER+'</b><br><br><button class="btn small" onclick="window.__hardReload()">Limpiar caché y recargar</button>');
  }
});