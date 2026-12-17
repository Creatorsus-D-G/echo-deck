'use strict';
/* ---------- ESTADO ---------- */
const Features={ library:[], queue:[], qi:0, playlists:[], sleepT:null, sleepI:null, localBlobs:new Map(), covers:new Map(), sel:new Set() };
let eqGains=EQ_PRESETS['Flat'].slice();
Features.init=function(){
  const st=loadState();
  Features.playlists=st.playlists||[{id:'pl-demo',name:'Sesión de demostración',items:DEMO_TRACKS.map(t=>t.id)}];
  Features.library=DEMO_TRACKS.concat(st.libRefs||[]);
  eqGains=(st.eq||EQ_PRESETS['Flat']).slice(); Deck.setEQ(eqGains);
  if(st.viz) UI.viz=Object.assign(UI.viz,st.viz);
  $('vizMode').value=UI.viz.mode; $('barsRange').value=UI.viz.bars; $('barsVal').textContent=UI.viz.bars;
  $('glowRange').value=UI.viz.glow; $('glowVal').textContent=UI.viz.glow; document.documentElement.style.setProperty('--glow',UI.viz.glow+'px');
  if(st.vol!=null){ Deck.setVolume(st.vol/100); $('volRange').value=st.vol; $('volVal').textContent=st.vol+'%'; }
  if(st.rate!=null){ Deck.setRate(st.rate/100); $('speedRange').value=st.rate; $('speedVal').textContent=(st.rate/100).toFixed(2)+'x'; }
  if(st.sort) $('libSort').value=st.sort;
  if(st.preview!=null) $('previewToggle').checked=st.preview;
  if(st.smooth!=null){ Deck.setSmooth(st.smooth/100); $('smoothRange').value=st.smooth; $('smoothVal').textContent=(st.smooth/100).toFixed(2); }
  if(st.fft){ Deck.setFFT(st.fft); $('fftSelect').value=st.fft; }
  setAccent(st.accent||'#00ff00');
  IDB.get('bg').then(b=>{ if(b) applyBg(b); }).catch(()=>{});
  wireEq(); wireLibrary(); wireSettings(); wireShortcuts();
  Features.renderLibrary(); Features.renderPlaylists(); Features.renderEq();
};
/* ---------- EQ ---------- */
function wireEq(){
  $('eqPresets').onchange=e=>{ eqGains=EQ_PRESETS[e.target.value].slice(); Deck.setEQ(eqGains); Features.renderEq(); saveState({eq:eqGains}); };
  $('eqReset').onclick=()=>{ eqGains=EQ_PRESETS['Flat'].slice(); Deck.setEQ(eqGains); Features.renderEq(); saveState({eq:eqGains}); };
}
Features.renderEq=function(){
  const box=$('eqBands'); if(!box) return; box.innerHTML='';
  CFG.EQ_FREQS.forEach((f,i)=>{
    const b=document.createElement('div'); b.className='eq-band';
    const r=document.createElement('input'); r.type='range'; r.min=CFG.EQ_MIN; r.max=CFG.EQ_MAX; r.step=1; r.value=eqGains[i];
    const db=document.createElement('span'); db.className='db'; db.textContent=(eqGains[i]>0?'+':'')+eqGains[i];
    r.oninput=()=>{ eqGains[i]=+r.value; Deck.setEQ(eqGains); db.textContent=(eqGains[i]>0?'+':'')+eqGains[i]; saveState({eq:eqGains}); };
    const hz=document.createElement('span'); hz.className='hz'; hz.textContent=f>=1000?(f/1000)+'k':f;
    b.append(db,r,hz); box.appendChild(b);
  });
};
/* ---------- COLA ---------- */
Features.setQueue=function(ids,idx){ Features.queue=ids.slice(); Features.qi=idx||0; Features.renderQueue(); };
Features.renderQueue=function(){
  const box=$('queueList'); if(!box) return; box.innerHTML='';
  Features.queue.forEach((id,i)=>{
    const t=Features.library.find(x=>x.id===id); if(!t) return;
    const row=document.createElement('div'); row.className='qrow'+(i===Features.qi?' now':'');
    row.innerHTML='<span class="sp">'+(t.type==='stream'?'🌐 ':'')+esc(t.title)+'</span>';
    row.onclick=e=>{ if(e.target.tagName!=='BUTTON'){ Features.qi=i; Features.playTrack(id); } };
    const up=document.createElement('button'); up.className='btn ghost small'; up.textContent='↑';
    up.onclick=()=>{ if(i>0){ [Features.queue[i-1],Features.queue[i]]=[Features.queue[i],Features.queue[i-1]]; Features.renderQueue(); } };
    const rm=document.createElement('button'); rm.className='btn danger small'; rm.textContent='✕';
    rm.onclick=()=>{ Features.queue.splice(i,1); Features.renderQueue(); };
    row.append(up,rm); box.appendChild(row);
  });
};
Features.playTrack=async function(id){
  const t=Features.library.find(x=>x.id===id); if(!t) return;
  const idx=Features.queue.indexOf(id); if(idx>=0) Features.qi=idx; else { Features.queue.push(id); Features.qi=Features.queue.length-1; }
  try{
    if(t.type==='demo'){ Deck.loadDemo(t); }
    else if(t.type==='stream'){
      UI.toast('Conectando con '+t.title+'…','ok');
      await Deck.loadStream(t.url,t);
      if(!Deck.analyzable) UI.toast('Stream sin CORS: suena, pero sin EQ ni visualizador','warn');
    }
    else if(t.type==='local'){
      let blob=Features.localBlobs.get(id);
      if(!blob){ try{ blob=await IDB.get(id); }catch{} }
      if(!blob){ UI.toast('Audio local no disponible en este dispositivo','warn'); return; }
      await Deck.loadBlob(blob,t);
    } else { UI.toast('Entrada de referencia: usá 📝 para buscar su letra','warn'); return; }
  }catch(e){ UI.toast(e.message,'err'); UI.fail('cargar pista',e); return; }
  lrcLoadFor(t.id,{ti:t.title,ar:t.artist});
  setCover(t);
  await Deck.play();
  refreshTransport(); Features.renderLibrary();
};
Features.next=function(){ if(!Features.queue.length) return; Features.qi=(Features.qi+1)%Features.queue.length; Features.playTrack(Features.queue[Features.qi]); };
Features.prev=function(){ if(!Features.queue.length) return; if(Deck.position()>3){ Deck.seek(0); return; } Features.qi=(Features.qi-1+Features.queue.length)%Features.queue.length; Features.playTrack(Features.queue[Features.qi]); };
/* ---------- CARÁTULAS ---------- */
async function coverFor(t){
  if(t.image) return t.image;
  if(Features.covers.has(t.id)) return Features.covers.get(t.id);
  let blob=null; try{ blob=await IDB.get('cover:'+t.id); }catch{}
  if(!blob) return null;
  const u=URL.createObjectURL(blob); Features.covers.set(t.id,u); return u;
}
async function setCover(t){
  const img=$('trackCover'); if(!img) return; img.src='icon.svg';
  const u=await coverFor(t); if(u&&Deck.track&&Deck.track.id===t.id) img.src=u;
}
/* ---------- ALTAS ---------- */
Features.addLocal=async function(file,playNow){
  const tags=await id3(file); const fm=fileMeta(file.name);
  const t={id:uid(),type:'local',title:tags.title||fm.title,artist:tags.artist||fm.artist||'Local',album:tags.album||'',duration:0,size:file.size,fileName:file.name,addedAt:Date.now()};
  try{ t.duration=await Deck.probe(file); }catch(e){ UI.toast('Formato no soportado: '+file.name,'err'); return; }
  Features.library.push(t); Features.localBlobs.set(t.id,file);
  try{ await IDB.put(t.id,file); if(tags.cover) await IDB.put('cover:'+t.id,tags.cover); }catch{}
  persistRefs(); Features.renderLibrary();
  if(playNow){ Features.playTrack(t.id); UI.toast('Audio cargado: '+t.title,'ok'); }
};
Features.addRemote=function(item,playNow){
  if(!item||!item.url){ UI.toast('Ese elemento no expone una URL de audio','warn'); return null; }
  const exist=Features.library.find(t=>t.url===item.url);
  if(exist){ if(playNow) Features.playTrack(exist.id); return exist; }
  const t={id:uid(),type:'stream',title:item.title||'Stream',artist:item.artist||'',album:item.album||'',
    duration:item.duration||0,url:item.url,download:item.download||'',origin:item.source||'web',
    license:item.license||'',image:item.image||'',live:item.kind==='radio',addedAt:Date.now()};
  Features.library.push(t); persistRefs(); Features.renderLibrary();
  if(playNow) Features.playTrack(t.id);
  return t;
};
/* ---------- BIBLIOTECA ---------- */
Features.renderLibrary=function(){
  const box=$('libList'); if(!box) return;
  const q=($('libSearch').value||'').toLowerCase(),sort=$('libSort').value;
  let list=Features.library.filter(t=>(t.title+' '+t.artist).toLowerCase().includes(q));
  if(sort==='title') list.sort((a,b)=>a.title.localeCompare(b.title));
  if(sort==='artist') list.sort((a,b)=>(a.artist||'').localeCompare(b.artist||''));
  if(sort==='recent') list.sort((a,b)=>(b.addedAt||0)-(a.addedAt||0));
  if(sort==='duration') list.sort((a,b)=>(b.duration||0)-(a.duration||0));
  box.innerHTML='';
  $('libBulk').classList.toggle('hidden',!Features.library.some(t=>t.type!=='demo'));
  if(!list.length){ box.innerHTML='<div class="srch-item">Nada coincide. Añadí audios, importá referencias o traé algo de 🌐 Catálogos.</div>'; return; }
  list.forEach(t=>{
    const row=document.createElement('div'); row.className='lib-row';
    if(t.type!=='demo'){
      const cb=document.createElement('input'); cb.type='checkbox'; cb.checked=Features.sel.has(t.id);
      cb.onchange=()=>{ cb.checked?Features.sel.add(t.id):Features.sel.delete(t.id); syncSel(); };
      row.appendChild(cb);
    }
    const img=document.createElement('img'); img.src='icon.svg'; img.alt=''; img.loading='lazy';
    img.onerror=()=>{ img.src='icon.svg'; };
    coverFor(t).then(u=>{ if(u) img.src=u; });
    row.appendChild(img);
    const meta=document.createElement('div'); meta.className='meta';
    meta.innerHTML='<div class="t">'+esc(t.title)+'</div><div class="a">'+esc(t.artist)+(t.duration?' · '+fmtTime(t.duration):'')+(t.size?' · '+fmtBytes(t.size):'')+(t.live?' · en vivo':'')+'</div>';
    row.appendChild(meta);
    const badge=document.createElement('span');
    badge.className='badge '+(t.origin||t.type);
    badge.textContent=t.origin?({archive:'ARCHIVE',jamendo:'JAMENDO',radio:'RADIO'}[t.origin]||t.origin):t.type;
    row.appendChild(badge);
    const play=document.createElement('button'); play.className='btn small'; play.textContent='▶';
    play.onclick=()=>Features.playTrack(t.id);
    const add=document.createElement('button'); add.className='btn small ghost'; add.textContent='+';
    add.onclick=()=>{ Features.queue.push(t.id); Features.renderQueue(); UI.toast('Añadido a la cola','ok'); };
    const lyr=document.createElement('button'); lyr.className='btn small ghost'; lyr.textContent='📝';
    lyr.onclick=()=>{ $('srchTitle').value=t.title; $('srchArtist').value=t.artist||''; UI.tab('lyrics'); };
    row.append(play,add,lyr);
    if(t.type!=='demo'){
      const del=document.createElement('button'); del.className='btn small danger'; del.textContent='✕';
      del.onclick=()=>removeTrack(t);
      row.appendChild(del);
    }
    box.appendChild(row);
  });
  syncSel();
};
function syncSel(){ $('selCount').textContent=Features.sel.size+' sel.'; $('bulkDel').disabled=!Features.sel.size; }
function removeTrack(t){
  const i=Features.library.indexOf(t); Features.library.splice(i,1); Features.sel.delete(t.id);
  persistRefs(); Features.renderLibrary();
  UI.undo('Eliminado «'+t.title+'»',()=>{ Features.library.splice(i,0,t); persistRefs(); Features.renderLibrary(); });
}
function persistRefs(){ saveState({libRefs:Features.library.filter(t=>t.type!=='demo')}); }
function wireLibrary(){
  $('libSearch').oninput=Features.renderLibrary;
  $('libSort').onchange=()=>{ Features.renderLibrary(); saveState({sort:$('libSort').value}); };
  $('libAdd').onchange=async e=>{ for(const f of e.target.files) await Features.addLocal(f,false); UI.toast('Añadidos a la biblioteca','ok'); e.target.value=''; };
  $('libExport').onclick=()=>downloadText(JSON.stringify(Features.library.filter(t=>t.type!=='demo'),null,2),'echodeck-library.json','application/json');
  $('libImport').onchange=async e=>{
    const f=e.target.files[0]; if(!f) return;
    try{
      const arr=JSON.parse(await f.text());
      const entries=Array.isArray(arr)?arr:(arr.entries||arr.tracks||[]);
      let n=0;
      entries.forEach(x=>{ Features.library.push({id:uid(),type:'ref',title:x.title||x.name||'Referencia',artist:x.artist||x.author||'',duration:x.duration||0,addedAt:Date.now()}); n++; });
      persistRefs(); Features.renderLibrary(); UI.toast(n+' referencias importadas','ok');
    }catch{ UI.toast('JSON inválido','err'); }
    e.target.value='';
  };
  $('selAll').onchange=e=>{ Features.sel=e.target.checked?new Set(Features.library.filter(t=>t.type!=='demo').map(t=>t.id)):new Set(); Features.renderLibrary(); };
  $('bulkDel').onclick=()=>{
    const snap=Features.library.filter(t=>Features.sel.has(t.id));
    Features.library=Features.library.filter(t=>!Features.sel.has(t.id));
    Features.sel.clear(); persistRefs(); Features.renderLibrary();
    UI.undo(snap.length+' eliminados',()=>{ Features.library=Features.library.concat(snap); persistRefs(); Features.renderLibrary(); });
  };
  $('libClear').onclick=()=>{
    const snap=Features.library.filter(t=>t.type!=='demo'); if(!snap.length) return;
    Features.library=Features.library.filter(t=>t.type==='demo');
    Features.sel.clear(); persistRefs(); Features.renderLibrary();
    UI.undo('Biblioteca vaciada (demos intactas)',()=>{ Features.library=Features.library.concat(snap); persistRefs(); Features.renderLibrary(); });
  };
  $('plCreate').onclick=()=>{
    const name=$('plName').value.trim(); if(!name){ UI.toast('Ponle nombre','warn'); return; }
    Features.playlists.push({id:uid(),name,items:[]}); $('plName').value='';
    persistPl(); Features.renderPlaylists(); UI.toast('Playlist creada','ok');
  };
  $('plSave').onclick=()=>{
    const name=$('plName').value.trim()||('Cola '+new Date().toLocaleTimeString());
    Features.playlists.push({id:uid(),name,items:Features.queue.slice()});
    $('plName').value=''; persistPl(); Features.renderPlaylists(); UI.toast('Cola guardada como playlist','ok');
  };
  $('plLoad').onclick=()=>{ const p=Features.playlists.find(x=>x.id===$('plSelect').value); if(p&&p.items.length){ Features.setQueue(p.items,0); Features.playTrack(p.items[0]); UI.toast('Playlist cargada','ok'); } else UI.toast('Playlist vacía','warn'); };
  $('plAddCur').onclick=()=>{
    const p=Features.playlists.find(x=>x.id===$('plSelect').value); const t=Deck.track;
    if(!p||!t){ UI.toast('Elegí playlist y cargá un track','warn'); return; }
    if(p.items.includes(t.id)){ UI.toast('Ya está en la playlist'); return; }
    p.items.push(t.id); persistPl(); Features.renderPlaylists(); UI.toast('«'+t.title+'» → '+p.name,'ok');
  };
  $('plExport').onclick=()=>{
    const p=Features.playlists.find(x=>x.id===$('plSelect').value); if(!p) return;
    const payload={app:'EchoDeck',kind:'playlist',name:p.name,tracks:p.items.map(id=>Features.library.find(t=>t.id===id)).filter(Boolean).map(t=>({title:t.title,artist:t.artist,duration:Math.round(t.duration||0),url:t.url||'',license:t.license||''}))};
    downloadText(JSON.stringify(payload,null,2),safeName(p.name)+'.echodeck.json','application/json');
  };
  $('plImport').onchange=async e=>{
    const f=e.target.files[0]; if(!f) return;
    try{
      const d=JSON.parse(await f.text());
      if(d.app!=='EchoDeck'||!Array.isArray(d.tracks)) throw new Error();
      const ids=[]; let miss=0;
      d.tracks.forEach(rt=>{
        let hit=Features.library.find(t=>(rt.url&&t.url===rt.url)||(t.title.toLowerCase()===String(rt.title).toLowerCase()&&(t.artist||'').toLowerCase()===String(rt.artist||'').toLowerCase()));
        if(!hit&&rt.url) hit=Features.addRemote({url:rt.url,title:rt.title,artist:rt.artist,duration:rt.duration,license:rt.license,source:'archive',kind:'track'},false);
        hit?ids.push(hit.id):miss++;
      });
      Features.playlists.push({id:uid(),name:d.name||'Importada',items:ids});
      persistPl(); Features.renderPlaylists();
      UI.toast('Importada: '+ids.length+' pistas'+(miss?', '+miss+' sin resolver':''),'ok');
    }catch{ UI.toast('JSON de playlist inválido','err'); }
    e.target.value='';
  };
  $('plDelete').onclick=()=>{ const i=Features.playlists.findIndex(x=>x.id===$('plSelect').value); if(i<0) return;
    const rm=Features.playlists.splice(i,1)[0]; persistPl(); Features.renderPlaylists();
    UI.undo('Playlist eliminada',()=>{ Features.playlists.splice(i,0,rm); persistPl(); Features.renderPlaylists(); }); };
}
function persistPl(){ saveState({playlists:Features.playlists}); }
Features.renderPlaylists=function(){
  const s=$('plSelect'); if(!s) return;
  s.innerHTML=Features.playlists.map(p=>'<option value="'+p.id+'">'+esc(p.name)+' ('+p.items.length+')</option>').join('');
};
/* ---------- SETTINGS ---------- */
function applyBg(blob){
  const u=URL.createObjectURL(blob);
  document.body.style.backgroundImage='linear-gradient(rgba(5,8,7,.88),rgba(5,8,7,.92)),url('+u+')';
}
function wireSettings(){
  $('themePresets').onchange=e=>setAccent(e.target.value);
  $('bgFile').onchange=async e=>{ const f=e.target.files[0]; if(!f) return;
    try{ await IDB.put('bg',f); }catch{} applyBg(f); UI.toast('Fondo aplicado y guardado','ok'); e.target.value=''; };
  $('bgClear').onclick=async()=>{ try{ await IDB.del('bg'); }catch{} document.body.style.backgroundImage=''; UI.toast('Fondo restituido','ok'); };
  $('smoothRange').oninput=e=>{ Deck.setSmooth(e.target.value/100); $('smoothVal').textContent=(e.target.value/100).toFixed(2); saveState({smooth:+e.target.value}); };
  $('fftSelect').onchange=e=>{ Deck.setFFT(+e.target.value); saveState({fft:+e.target.value}); };
  $('purgeBtn').onclick=()=>window.__hardReload&&window.__hardReload();
  $('sleepBtn').onclick=()=>{
    if(Features.sleepT){ clearTimeout(Features.sleepT); clearInterval(Features.sleepI); Features.sleepT=null; $('sleepState').textContent='off'; $('sleepBtn').textContent='Iniciar'; return; }
    const m=+$('sleepMin').value||30; let left=m*60;
    Features.sleepT=setTimeout(()=>{ Deck.pause(); refreshTransport(); clearInterval(Features.sleepI); Features.sleepT=null; $('sleepState').textContent='off'; $('sleepBtn').textContent='Iniciar'; UI.toast('Sleep timer: pausado','ok'); },left*1000);
    Features.sleepI=setInterval(()=>{ left--; $('sleepState').textContent=fmtTime(left); },1000);
    $('sleepState').textContent=fmtTime(left); $('sleepBtn').textContent='Cancelar';
  };
  $('sessionExport').onclick=Features.exportSession;
  $('sessionImport').onchange=async e=>{
    const f=e.target.files[0]; if(!f) return;
    try{ const s=JSON.parse(await f.text());
      if(s.app!=='EchoDeck') throw new Error();
      if(s.lrcByTrack) saveState({lrcByTrack:s.lrcByTrack});
      if(s.playlists){ Features.playlists=s.playlists; persistPl(); Features.renderPlaylists(); }
      if(s.libRefs){ Features.library=DEMO_TRACKS.concat(s.libRefs); persistRefs(); Features.renderLibrary(); }
      if(s.eq){ eqGains=s.eq.slice(); Deck.setEQ(eqGains); Features.renderEq(); saveState({eq:eqGains}); }
      if(s.denoise){ Object.assign(Denoise.o,s.denoise); Denoise.preset(Denoise.o.mode,true); }
      if(s.accent) setAccent(s.accent);
      lrcLoadFor(LRC.current);
      UI.toast('Sesión importada','ok');
    }catch{ UI.toast('Sesión inválida','err'); }
    e.target.value='';
  };
  let armed=false;
  $('wipeBtn').onclick=()=>{
    if(!armed){ armed=true; $('wipeBtn').textContent='⚠ ¿Seguro? Clic otra vez'; setTimeout(()=>{ armed=false; $('wipeBtn').textContent='⚠ Borrar todo'; },3000); return; }
    try{ localStorage.removeItem(CFG.STORE); indexedDB.deleteDatabase('echodeck'); }catch{}
    location.reload();
  };
}
Features.exportSession=function(){
  const st=loadState();
  const s={app:'EchoDeck',version:window.APP_VER,accent:st.accent||'#00ff00',
    lrcByTrack:st.lrcByTrack||{},lrcCurrent:LRC.current,
    queue:Features.queue,playlists:Features.playlists,eq:eqGains,denoise:Denoise.settings(),
    libRefs:Features.library.filter(t=>t.type!=='demo'),viz:UI.viz,vol:st.vol,rate:st.rate,sort:st.sort,preview:st.preview};
  downloadText(JSON.stringify(s,null,2),'echodeck-session.json','application/json');
  UI.toast('Sesión exportada','ok');
};
/* ---------- ATAJOS ---------- */
function wireShortcuts(){
  window.addEventListener('keydown',e=>{
    if(/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if(e.code==='Space'){ e.preventDefault();
      if(UI.view==='lyrics'&&LRC.lines.length) lrcStamp(); else { Deck.toggle(); refreshTransport(); } }
    else if(e.key==='ArrowRight') Deck.seek(Deck.position()+5);
    else if(e.key==='ArrowLeft') Deck.seek(Deck.position()-5);
    else if(e.key==='ArrowUp'){ e.preventDefault(); $('volRange').value=Math.min(100,+$('volRange').value+5); $('volRange').dispatchEvent(new Event('input')); }
    else if(e.key==='ArrowDown'){ e.preventDefault(); $('volRange').value=Math.max(0,+$('volRange').value-5); $('volRange').dispatchEvent(new Event('input')); }
    else if(e.key.toLowerCase()==='m'){ Deck.setMuted(!Deck.muted); refreshMute(); }
    else if(e.key.toLowerCase()==='l') lrcStamp();
    else if(['1','2','3','4','5','6','7','8'].includes(e.key)) UI.tab(VIEWS[+e.key-1]);
  });
}
/* ---------- ARRANQUE ---------- */
UI.boot();