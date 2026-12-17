'use strict';
/* ---------- ESTADO LRC (por pista) ---------- */
const LRC={ meta:{ti:'',ar:''}, lines:[], active:-1, current:'demo-1' };
const lrcUndoStack=[];
function lrcBuckets(){
  const st=loadState();
  let map=st.lrcByTrack;
  if(!map){ map={}; if(st.lrc) map[st.lrcCurrent||'demo-1']=st.lrc; }
  return map;
}
function lrcLoadFor(id, hint){
  LRC.current=id||'draft';
  const map=lrcBuckets();
  let b=map[LRC.current];
  if(!b&&LRC.current==='demo-1') b={ meta:{ti:'Neon Pulse',ar:'EchoDeck Synth'}, lines:DEMO_LRC.map(l=>({...l})) };
  LRC.meta=b?b.meta:{ti:(hint&&hint.ti)||'',ar:(hint&&hint.ar)||''};
  LRC.lines=b?b.lines.map(l=>({...l})):[];
  LRC.active=-1; lrcUndoStack.length=0;
  lrcRender(); lrcPersist();
}
function lrcPersist(){
  const map=lrcBuckets();
  map[LRC.current]={meta:LRC.meta,lines:LRC.lines};
  saveState({lrcByTrack:map,lrcCurrent:LRC.current});
}
function lrcInit(){
  $('lrcAdd').onclick=()=>{ LRC.lines.push({t:null,text:''}); lrcRender(); lrcPersist(); };
  $('lrcMark').onclick=lrcStamp;
  $('lrcUndo').onclick=()=>{
    const u=lrcUndoStack.pop(); if(!u) return;
    LRC.lines[u.i].t=u.prev; lrcRender(); lrcPersist();
  };
  $('lrcNudgeB').onclick=()=>lrcNudge(-.1);
  $('lrcNudgeF').onclick=()=>lrcNudge(.1);
  $('lrcExport').onclick=lrcExport;
  $('lrcCopy').onclick=async()=>{
    if(!LRC.lines.some(l=>l.t!=null)){ UI.toast('Marcá al menos una línea','warn'); return; }
    UI.toast(await copyText(buildLRC(LRC.meta,LRC.lines))?'LRC copiado':'No se pudo copiar','ok');
  };
  $('lrcClear').onclick=()=>{
    if(!LRC.lines.length) return;
    const snap={meta:{...LRC.meta},lines:LRC.lines.map(l=>({...l}))};
    LRC.lines=[]; lrcRender(); lrcPersist();
    UI.undo('Letra limpiada',()=>{ LRC.meta=snap.meta; LRC.lines=snap.lines; lrcRender(); lrcPersist(); });
  };
  $('lrcImport').onchange=async e=>{
    const f=e.target.files[0]; if(!f) return;
    const txt=await f.text(); const p=parseLRC(txt);
    if(p.lines.length){ LRC.meta=Object.assign(LRC.meta,p.meta); LRC.lines=p.lines; }
    else LRC.lines=txt.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).map(text=>({t:null,text}));
    lrcRender(); lrcPersist(); UI.toast('.lrc importado','ok'); e.target.value='';
  };
  $('lrcMetaTi').oninput=e=>{ LRC.meta.ti=e.target.value; lrcPersist(); };
  $('lrcMetaAr').oninput=e=>{ LRC.meta.ar=e.target.value; lrcPersist(); };
}
function lrcStamp(){
  if(!LRC.lines.length){ UI.toast('Añadí o importá líneas primero','warn'); return; }
  if(!Deck.track){ UI.toast('Cargá un audio','warn'); return; }
  let i=LRC.lines.findIndex(l=>l.t==null);
  if(i<0) i=LRC.active>=0?LRC.active:LRC.lines.length-1;
  lrcUndoStack.push({i,prev:LRC.lines[i].t});
  LRC.lines[i].t=Deck.position();
  const b=$('lrcMark'); b.classList.add('flash'); setTimeout(()=>b.classList.remove('flash'),120);
  lrcRender(); lrcPersist();
}
function lrcNudge(d){
  let n=0; LRC.lines.forEach(l=>{ if(l.t!=null){ l.t=Math.max(0,l.t+d); n++; } });
  if(n){ lrcRender(); lrcPersist(); UI.toast((d>0?'+':'')+d.toFixed(1)+'s en '+n+' líneas','ok'); }
}
function lrcExport(){
  if(!LRC.lines.some(l=>l.t!=null)){ UI.toast('Marcá al menos una línea antes de exportar','warn'); return; }
  downloadText(buildLRC(LRC.meta,LRC.lines),safeName((LRC.meta.ar?LRC.meta.ar+' - ':'')+(LRC.meta.ti||'letra'))+'.lrc');
  UI.toast('.lrc exportado — listo para apps nativas','ok');
}
function lrcRender(){
  $('lrcMetaTi').value=LRC.meta.ti||''; $('lrcMetaAr').value=LRC.meta.ar||'';
  const box=$('lrcLines'); box.innerHTML='';
  LRC.lines.forEach((l,i)=>{
    const row=document.createElement('div'); row.className='lrc-line'+(l.t==null?' null':''); row.dataset.i=i;
    const ts=document.createElement('span'); ts.className='ts';
    ts.textContent=l.t!=null?fmtLrcTime(l.t):'[—:—]';
    ts.title=l.t!=null?'Saltar a este tiempo':'Marcar esta línea ahora';
    ts.onclick=()=>{ if(l.t!=null) Deck.seek(l.t); else { lrcUndoStack.push({i,prev:null}); l.t=Deck.position(); lrcRender(); lrcPersist(); } };
    const inp=document.createElement('input'); inp.value=l.text; inp.placeholder='Texto de la línea';
    inp.oninput=()=>{ l.text=inp.value; lrcPersist(); };
    const up=document.createElement('button'); up.className='btn ghost small'; up.textContent='↑';
    up.onclick=()=>{ if(i>0){ [LRC.lines[i-1],LRC.lines[i]]=[LRC.lines[i],LRC.lines[i-1]]; lrcRender(); lrcPersist(); } };
    const del=document.createElement('button'); del.className='btn danger small'; del.textContent='✕';
    del.onclick=()=>{ const removed=LRC.lines.splice(i,1)[0]; lrcRender(); lrcPersist();
      UI.undo('Línea eliminada',()=>{ LRC.lines.splice(i,0,removed); lrcRender(); lrcPersist(); }); };
    row.append(ts,inp,up,del); box.appendChild(row);
  });
  const timed=LRC.lines.filter(l=>l.t!=null).length;
  $('lrcCount').textContent=timed+'/'+LRC.lines.length+' marcadas';
  LRC.active=-2;
}
function lrcSync(pos){
  let idx=-1, best=-1;
  LRC.lines.forEach((l,i)=>{ if(l.t!=null&&l.t<=pos&&l.t>best){ best=l.t; idx=i; } });
  if(idx!==LRC.active){
    LRC.active=idx;
    document.querySelectorAll('.lrc-line').forEach(r=>r.classList.toggle('active',+r.dataset.i===idx));
  }
  const pv=$('lyricPreview'); if(!pv) return;
  if(!$('previewToggle').checked){ pv.innerHTML='<div class="prev">Karaoke oculto</div>'; return; }
  const cur=idx>=0?LRC.lines[idx]:null, nxt=LRC.lines[idx+1]||null, prv=idx>0?LRC.lines[idx-1]:null;
  pv.innerHTML='<div class="prev">'+esc(prv?prv.text:'')+'</div>'+
    '<div class="cur">'+esc(cur?cur.text:'— sin letra —')+'</div>'+
    '<div class="next">'+esc(nxt?nxt.text:'')+'</div>';
}
function lrcApply(meta, lines){ LRC.meta=Object.assign({},LRC.meta,meta); LRC.lines=lines.map(l=>({...l})); lrcUndoStack.length=0; lrcRender(); lrcPersist(); }