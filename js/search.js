'use strict';
/* ---------- LETRAS (LRCLIB) + METADATA (Piped) ---------- */
function searchInit(){
  $('srchBtn').onclick=doSearch;
  $('enrichBtn').onclick=doEnrich;
  $('srchTitle').onkeydown=e=>{ if(e.key==='Enter') doSearch(); };
}
async function doSearch(){
  const title=$('srchTitle').value.trim(), artist=$('srchArtist').value.trim();
  if(!title){ UI.toast('Escribí un título','warn'); return; }
  const box=$('srchResults'); box.innerHTML='<div class="srch-item">Buscando en LRCLIB…</div>';
  try{
    let data=null;
    const dur=Math.round(Deck.duration())||undefined;
    const q=new URLSearchParams({track_name:title}); if(artist) q.set('artist_name',artist); if(dur) q.set('duration',dur);
    try{ data=await fetchJSONProxy(CFG.LRCLIB+'/get?'+q); }catch{}
    let results=[];
    if(data&&(data.syncedLyrics||data.plainLyrics)) results=[data];
    else{
      const s=await fetchJSONProxy(CFG.LRCLIB+'/search?q='+encodeURIComponent(title+(artist?' '+artist:'')));
      results=Array.isArray(s)?s:[];
      results.sort((a,b)=>(b.syncedLyrics?1:0)-(a.syncedLyrics?1:0));
    }
    if(!results.length){ box.innerHTML='<div class="srch-item">Sin resultados. Pegá la letra manualmente en el editor.</div>'; return; }
    box.innerHTML='';
    results.slice(0,8).forEach(r=>{
      const el=document.createElement('div'); el.className='srch-item';
      el.innerHTML='<div>'+esc(r.trackName||r.title||title)+' <span class="badge'+(r.syncedLyrics?' sync':'')+'">'+(r.syncedLyrics?'SYNC':'TEXTO')+'</span></div>'+
        '<div class="a">'+esc(r.artistName||r.artist||artist)+(r.duration?' · '+fmtTime(r.duration):'')+'</div>';
      el.onclick=()=>{
        if(r.syncedLyrics){
          const p=parseLRC(r.syncedLyrics);
          lrcApply({ti:r.trackName||title,ar:r.artistName||artist},p.lines);
          UI.toast('Letra sincronizada aplicada ('+p.lines.length+' líneas)','ok');
        }else{
          const lines=String(r.plainLyrics||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map(text=>({t:null,text}));
          lrcApply({ti:r.trackName||title,ar:r.artistName||artist},lines);
          UI.toast('Letra sin tiempos: reproducí y marcá con Espacio','warn');
        }
        box.innerHTML='';
      };
      box.appendChild(el);
    });
  }catch(e){ box.innerHTML='<div class="srch-item">⚠️ '+esc(e.message)+'. Podés pegar la letra manualmente.</div>'; }
}
async function doEnrich(){
  const title=$('srchTitle').value.trim(); if(!title){ UI.toast('Escribí un título','warn'); return; }
  UI.toast('Consultando Piped (solo metadata, sin audio)…','ok');
  for(const base of CFG.PIPED){
    for(const filter of ['music_songs','videos']){
      try{
        const s=await fetchJSON(base+'/search?q='+encodeURIComponent(title)+'&filter='+filter,6000);
        const it=(s.items||[])[0]; if(!it) continue;
        $('srchTitle').value=it.title||title;
        $('srchArtist').value=it.uploaderName||'';
        LRC.meta.ti=it.title||title; LRC.meta.ar=it.uploaderName||'';
        lrcRender(); lrcPersist();
        UI.toast('Metadata enriquecida vía '+new URL(base).host,'ok'); return;
      }catch{}
    }
  }
  UI.toast('No se pudo enriquecer; seguí manual','warn');
}