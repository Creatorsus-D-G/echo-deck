'use strict';
/* ---------- ESTADO UI ---------- */
const UI={ view:'player', viz:{mode:'bars',bars:32,glow:14}, dragging:false, err:null };
const VIEWS=['player','eq','denoise','lyrics','library','catalogs','remaster','settings'];
UI.toast=function(msg,type='ok',action){
  let box=$('toasts'); if(!box){ box=document.createElement('div'); box.id='toasts'; document.body.appendChild(box); }
  while(box.children.length>=3) box.firstChild.remove();
  const t=document.createElement('div'); t.className='toast '+type;
  t.innerHTML='<span class="sp">'+esc(msg)+'</span>';
  if(action){ const b=document.createElement('button'); b.className='btn small ghost'; b.textContent='Deshacer';
    b.onclick=()=>{ action(); t.remove(); }; t.appendChild(b); }
  box.appendChild(t); setTimeout(()=>t.remove(),action?6500:2800);
};
UI.undo=function(msg,fn){ UI.toast(msg,'warn',fn); };
UI.fail=function(where,e){
  const msg=where+': '+(e&&e.message?e.message:String(e));
  if(UI.err===msg) return;
  UI.err=msg; console.error('[EchoDeck]',where,e);
  const bar=$('diagBar');
  if(bar){ bar.classList.remove('hidden'); $('diagMsg').textContent=msg; }
};
/* ---------- SHELL ---------- */
UI.boot=function(){
  const app=$('app');
  app.innerHTML=
  '<header class="hd"><img src="icon.svg" alt=""><div><h1>ECHODECK</h1><div class="sub">Audio Remastering Studio</div></div>'+
  '<div class="sp"></div><button id="muteBtn" class="btn small">SONIDO: ON</button></header>'+
  '<div class="diag hidden" id="diagBar"><span id="diagMsg"></span><button class="btn small ghost" id="diagCopy">Copiar</button><button class="btn small ghost" id="diagFix">Limpiar caché</button><button class="btn small ghost" id="diagX">✕</button></div>'+
  '<nav class="nav">'+VIEWS.map(v=>'<button data-view="'+v+'">'+({player:'▶ Player',eq:'🎛 EQ',denoise:'🧹 Ruido',lyrics:'📝 Letra',library:'📚 Biblioteca',catalogs:'🌐 Catálogos',remaster:'🎚 Remaster',settings:'⚙ Ajustes'}[v])+'</button>').join('')+'</nav>'+
  '<section class="deckbar">'+
    cell('Volumen','<input type="range" id="volRange" min="0" max="100" value="80"><span class="val" id="volVal">80%</span>')+
    cell('BPM / Speed','<input type="range" id="speedRange" min="50" max="200" value="100"><span class="val" id="speedVal">1.00x</span>')+
    cell('Ruido','<select id="dnModeQuick"><option value="off">Como está</option><option value="light">Suave</option><option value="medium">Medio</option><option value="strong">Fuerte</option><option value="manual">Manual</option></select><input type="range" id="dnAmountQuick" min="0" max="100" value="50"><span class="val" id="dnAmountQuickVal">50%</span>')+
    cell('Visualizador','<select id="vizMode">'+CFG.VIZ_MODES.map(m=>'<option value="'+m[0]+'">'+m[1]+'</option>').join('')+'</select>')+
    cell('Densidad','<input type="range" id="barsRange" min="16" max="64" step="8" value="32"><span class="val" id="barsVal">32</span>')+
    cell('Glow','<input type="range" id="glowRange" min="0" max="30" value="14"><span class="val" id="glowVal">14</span>')+
    cell('Acento','<div class="row"><input type="color" id="accentPick" value="#00ff00"><button class="btn small ghost" id="randBtn">🎲</button></div>')+
    cell('Loop A-B','<div class="row"><input type="checkbox" id="loopToggle"><span class="val" id="loopVal">off</span></div>')+
    cell('Acciones','<div class="row"><button class="btn small ghost" id="resetBtn">Reset</button><button class="btn small" id="remasterBtn">🎚</button><button class="btn small ghost" id="exportBtn">Sesión</button></div>')+
  '</section>'+
  VIEWS.map(v=>'<section id="view-'+v+'" class="view'+(v==='player'?'':' hidden')+'"></section>').join('')+
  '<footer class="ft">EchoDeck · <span id="verLabel"></span> · local-first, sin cuentas · <a href="https://creatorsus-d-g.github.io" target="_blank" rel="noopener">Creatorsus Labs</a><a href="https://github.com/leonelb2840-design" target="_blank" rel="noopener">GitHub</a></footer>';
  function cell(label,inner){ return '<div class="cell"><label>'+label+'</label>'+inner+'</div>'; }
  $('verLabel').textContent=window.APP_VER||'dev';
  $('diagX').onclick=()=>$('diagBar').classList.add('hidden');
  $('diagCopy').onclick=async()=>UI.toast(await copyText(UI.err||'')?'Error copiado':'No se pudo copiar','ok');
  $('diagFix').onclick=()=>window.__hardReload&&window.__hardReload();

  const fails=[];
  const step=(name,fn)=>{ try{ fn(); }catch(e){ fails.push(name); UI.fail(name,e); } };
  step('vistas',()=>{ renderPlayer(); renderEqView(); renderDenoiseView(); renderLyricsView(); renderLibraryView(); renderCatalogsView(); renderRemasterView(); renderSettingsView(); });
  step('deck',wireDeck); step('nav',wireNav); step('player',wirePlayer);
  Deck.onChange=()=>{ try{ refreshTransport(); }catch(e){ UI.fail('transport',e); } };
  Deck.onEnded=()=>{ try{ Features.next(); }catch(e){ UI.fail('next',e); } };
  Deck.onError=m=>UI.toast(m,'err');
  requestAnimationFrame(loop);
  unlockAudio();
  if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{});
  step('features',()=>Features.init());
  step('ruido',()=>Denoise.init());
  step('letras',lrcInit);
  step('lrclib',searchInit);
  step('catalogos',catInit);
  step('remaster',()=>Remaster.init());
  step('m3u',()=>M3U.init());
  step('demo',loadDemoDefault);
  window.__edBoot=true;
  if(fails.length) UI.toast('Módulos con falla: '+fails.join(' · ')+' — el resto sigue funcionando','err');
};
function loadDemoDefault(){
  Deck.loadDemo(DEMO_TRACKS[0]);
  Features.setQueue(DEMO_TRACKS.map(t=>t.id),0);
  lrcLoadFor('demo-1',{ti:'Neon Pulse',ar:'EchoDeck Synth'});
  refreshTransport();
}
/* ---------- NAV ---------- */
function wireNav(){
  document.querySelectorAll('.nav button').forEach(b=>{ b.onclick=()=>UI.tab(b.dataset.view); });
  document.querySelector('.nav button').classList.add('on');
}
UI.tab=function(v){
  UI.view=v;
  document.querySelectorAll('.nav button').forEach(x=>x.classList.toggle('on',x.dataset.view===v));
  VIEWS.forEach(k=>{ const el=$('view-'+k); if(el) el.classList.toggle('hidden',k!==v); });
  if(v==='catalogs'&&typeof Cat!=='undefined'&&!Cat.results.length&&!Cat.loading){ try{ catSearch(); }catch(e){ UI.fail('catálogos',e); } }
  if(v==='remaster'&&typeof Remaster!=='undefined') Remaster.push();
  if(v==='denoise'&&typeof Denoise!=='undefined') Denoise.push();
  if(v==='player') requestAnimationFrame(sizeCanvas);
};
/* ---------- DECK BAR ---------- */
function wireDeck(){
  $('volRange').oninput=e=>{ Deck.setVolume(e.target.value/100); $('volVal').textContent=e.target.value+'%'; saveState({vol:+e.target.value}); };
  $('speedRange').oninput=e=>{ Deck.setRate(e.target.value/100); $('speedVal').textContent=(e.target.value/100).toFixed(2)+'x'; saveState({rate:+e.target.value}); };
  $('vizMode').onchange=e=>{ UI.viz.mode=e.target.value; persistViz(); };
  $('barsRange').oninput=e=>{ UI.viz.bars=+e.target.value; $('barsVal').textContent=e.target.value; persistViz(); };
  $('glowRange').oninput=e=>{ UI.viz.glow=+e.target.value; $('glowVal').textContent=e.target.value; document.documentElement.style.setProperty('--glow',e.target.value+'px'); persistViz(); };
  $('accentPick').oninput=e=>setAccent(e.target.value);
  $('loopToggle').onchange=e=>{
    if(e.target.checked){ const a=Deck.position(); Deck.setLoop(a,Math.min(a+8,Deck.duration()||a+8)); }
    else Deck.setLoop(null,null);
    refreshLoopUI();
  };
  $('resetBtn').onclick=()=>{
    eqGains=EQ_PRESETS['Flat'].slice(); Deck.setEQ(eqGains); Features.renderEq(); saveState({eq:eqGains});
    Deck.setVolume(.8); $('volRange').value=80; $('volVal').textContent='80%';
    Deck.setRate(1); $('speedRange').value=100; $('speedVal').textContent='1.00x';
    Deck.setLoop(null,null); refreshLoopUI();
    Denoise.preset('off',true);
    UI.viz={mode:'bars',bars:32,glow:14}; $('vizMode').value='bars'; $('barsRange').value=32; $('barsVal').textContent='32';
    $('glowRange').value=14; $('glowVal').textContent='14'; document.documentElement.style.setProperty('--glow','14px');
    setAccent('#00ff00'); persistViz(); saveState({vol:80,rate:100});
    UI.toast('Deck reseteado','ok');
  };
  $('randBtn').onclick=()=>{
    eqGains=CFG.EQ_FREQS.map(()=>Math.round((Math.random()*2-1)*8));
    Deck.setEQ(eqGains); Features.renderEq(); saveState({eq:eqGains});
    setAccent(CFG.PALETTE[Math.floor(Math.random()*CFG.PALETTE.length)]);
    UI.toast('EQ + acento aleatorios','ok');
  };
  $('exportBtn').onclick=()=>Features.exportSession();
  $('remasterBtn').onclick=()=>UI.tab('remaster');
  $('muteBtn').onclick=()=>{ Deck.setMuted(!Deck.muted); refreshMute(); };
}
function persistViz(){ saveState({viz:UI.viz}); }
function setAccent(c){
  const r=document.documentElement.style;
  r.setProperty('--accent',c); r.setProperty('--accent-soft',hexA(c,.14));
  r.setProperty('--accent-glow',hexA(c,.45)); r.setProperty('--grid',hexA(c,.05));
  $('accentPick').value=c;
  const tp=$('themePresets'); if(tp) tp.value=c;
  saveState({accent:c});
}
function refreshMute(){ const b=$('muteBtn'); if(!b) return; b.textContent=Deck.muted?'SONIDO: OFF':'SONIDO: ON'; b.classList.toggle('off',Deck.muted); }
function refreshLoopUI(){
  const ab=Deck.loopAB;
  if($('loopToggle')) $('loopToggle').checked=!!ab;
  if($('loopVal')) $('loopVal').textContent=ab?fmtTime(ab.a)+'–'+fmtTime(ab.b):'off';
}
/* ---------- PLAYER ---------- */
function renderPlayer(){
  $('view-player').innerHTML=
  '<h2>Reproductor</h2>'+
  '<div class="trackbox"><img id="trackCover" src="icon.svg" alt=""><div style="flex:1;min-width:0"><div class="tt" id="trackTitle">—</div><div class="ta" id="trackArtist">—</div></div>'+
  '<span class="badge live hidden" id="liveBadge">EN VIVO</span>'+
  '<label class="btn small ghost" for="fileInput">📂 Cargar</label><input type="file" id="fileInput" accept="audio/*" class="hidden"></div>'+
  '<div class="screenWrap" id="screenWrap"><canvas id="vizCanvas"></canvas><div class="dropHint">Suelta tus audios aquí</div></div>'+
  '<div class="note hidden" id="streamNote"></div>'+
  '<div class="timebar"><span id="timeCur">0:00</span><input type="range" id="seekRange" min="0" max="1000" value="0"><span id="timeDur">0:00</span><b id="clipLed" title="Pico de señal"></b></div>'+
  '<div class="transport"><button class="btn ghost" id="prevBtn">⏮</button><button class="btn" id="playBtn">▶ Play</button><button class="btn ghost" id="nextBtn">⏭</button>'+
  '<button class="btn ghost small" id="loopAbtn">A</button><button class="btn ghost small" id="loopBbtn">B</button><button class="btn ghost small" id="loopClear">✕</button>'+
  '<label class="chk" style="display:inline-flex;gap:5px;align-items:center;font-size:10px;margin:0 0 0 auto"><input type="checkbox" id="previewToggle" checked> Karaoke</label></div>'+
  '<div class="lyric-preview" id="lyricPreview"></div>'+
  '<div class="engine" id="engineState"></div>'+
  '<div class="queue"><h2>Cola</h2><div id="queueList"></div></div>';
}
function wirePlayer(){
  $('playBtn').onclick=()=>{ Deck.toggle(); refreshTransport(); };
  $('prevBtn').onclick=()=>Features.prev();
  $('nextBtn').onclick=()=>Features.next();
  $('previewToggle').onchange=e=>{ saveState({preview:e.target.checked}); lrcPaint(LRC.active); };
  $('fileInput').onchange=async e=>{ const f=e.target.files[0]; if(f) await Features.addLocal(f,true); e.target.value=''; };
  const seek=$('seekRange');
  seek.oninput=()=>{ UI.dragging=true; $('timeCur').textContent=fmtTime(seek.value/1000*Deck.duration()); };
  seek.onchange=()=>{ Deck.seek(seek.value/1000*Deck.duration()); UI.dragging=false; };
  seek.addEventListener('pointerdown',()=>UI.dragging=true);
  seek.addEventListener('pointerup',()=>{ Deck.seek(seek.value/1000*Deck.duration()); UI.dragging=false; });
  let a=null;
  $('loopAbtn').onclick=()=>{ a=Deck.position(); UI.toast('A = '+fmtTime(a),'ok'); };
  $('loopBbtn').onclick=()=>{ if(a==null){ UI.toast('Marcá A primero','warn'); return; } Deck.setLoop(a,Deck.position()); refreshLoopUI(); };
  $('loopClear').onclick=()=>{ Deck.setLoop(null,null); refreshLoopUI(); };
  const wrap=$('screenWrap');
  ['dragover','dragenter'].forEach(ev=>wrap.addEventListener(ev,e=>{ e.preventDefault(); wrap.classList.add('drag'); }));
  ['dragleave','drop'].forEach(ev=>wrap.addEventListener(ev,e=>{ e.preventDefault(); wrap.classList.remove('drag'); }));
  wrap.addEventListener('drop',async e=>{ for(const f of e.dataTransfer.files) await Features.addLocal(f,false); Features.renderLibrary(); });
  if(window.ResizeObserver) new ResizeObserver(()=>sizeCanvas()).observe(wrap);
  window.addEventListener('resize',sizeCanvas);
  sizeCanvas();
}
function refreshTransport(){
  const t=Deck.track;
  if($('trackTitle')) $('trackTitle').textContent=t?t.title:'—';
  if($('trackArtist')) $('trackArtist').textContent=t?(t.artist||'—')+(t.album?' · '+t.album:''):'—';
  const pb=$('playBtn');
  if(pb){ pb.textContent=Deck.playing?'⏸ Pause':'▶ Play'; pb.classList.toggle('playing',Deck.playing); }
  const live=Deck.isLive();
  if($('liveBadge')) $('liveBadge').classList.toggle('hidden',!live);
  if($('timeDur')) $('timeDur').textContent=live?'∞':fmtTime(Deck.duration());
  if($('seekRange')) $('seekRange').disabled=live;
  const note=$('streamNote');
  if(note){
    if(Deck.streamMode&&!Deck.analyzable){ note.classList.remove('hidden'); note.textContent='Stream sin CORS: suena directo, pero el EQ, el ruido y el visualizador no pueden analizarlo.'; }
    else if(Deck.streamMode){ note.classList.remove('hidden'); note.textContent='Stream remoto con análisis activo · EQ, ruido y visualizador en vivo.'; }
    else note.classList.add('hidden');
  }
  refreshMute(); refreshLoopUI();
  if(typeof Features!=='undefined') Features.renderQueue();
  if(typeof Remaster!=='undefined'&&$('rmSrc')) Remaster.push();
}
/* ---------- VIEWS ---------- */
function renderEqView(){
  $('view-eq').innerHTML='<h2>Ecualizador · 10 bandas</h2><div class="grid2"><div><label>Preset</label><select id="eqPresets">'+Object.keys(EQ_PRESETS).map(p=>'<option>'+p+'</option>').join('')+'</select></div><div><label>&nbsp;</label><button class="btn ghost" id="eqReset">Flat</button></div></div><div class="eq-bands" id="eqBands"></div>';
}
function renderDenoiseView(){
  $('view-denoise').innerHTML='<h2>Reducción de ruido</h2>'+
  '<div class="dn-head"><span class="dn-state" id="dnState">INACTIVA</span><button class="btn small ghost" id="dnBypass">Activar</button><button class="btn small ghost" id="dnReset">↺ Como está</button></div>'+
  '<div class="dn-meters"><div class="dn-m"><label>Nivel de entrada <output id="dnInVal">−∞ dBFS</output></label><div class="dn-track"><i class="dn-in" id="dnInBar"></i></div></div>'+
  '<div class="dn-m"><label>Reducción aplicada <output id="dnGrVal">0.0 dB</output></label><div class="dn-track"><i class="dn-gr" id="dnGr"></i></div></div></div>'+
  '<div class="rm-grid">'+
    '<div class="cell"><label>Nivel</label><select id="dnMode"><option value="off">Como está (sin tocar)</option><option value="light">Suave</option><option value="medium">Medio</option><option value="strong">Fuerte</option><option value="manual">Manual</option></select></div>'+
    '<div class="cell"><label>Intensidad <output id="dnAmountVal">50%</output></label><input type="range" id="dnAmount" min="0" max="100" value="50"></div>'+
    '<div class="cell"><label>Umbral puerta <output id="dnThreshVal">-52 dB</output></label><input type="range" id="dnThresh" min="-90" max="-20" step="1" value="-52"></div>'+
    '<div class="cell"><label>Atenuación máx <output id="dnRangeVal">−24 dB</output></label><input type="range" id="dnRange" min="0" max="60" step="1" value="24"></div>'+
    '<div class="cell"><label>Pasa-altos (retumbe) <output id="dnHpVal">90 Hz</output></label><input type="range" id="dnHp" min="10" max="400" step="5" value="90"></div>'+
    '<div class="cell"><label>Pasa-bajos (siseo) <output id="dnLpVal">16.0 kHz</output></label><input type="range" id="dnLp" min="4000" max="20000" step="500" value="16000"></div>'+
    '<div class="cell"><label>Notch de zumbido</label><select id="dnHum"><option value="0">Sin notch</option><option value="50">50 Hz (red europea)</option><option value="60">60 Hz (red americana)</option></select></div>'+
    '<div class="cell"><label>Apertura <output id="dnAttackVal">5 ms</output></label><input type="range" id="dnAttack" min="1" max="60" step="1" value="5"></div>'+
    '<div class="cell"><label>Cierre <output id="dnReleaseVal">140 ms</output></label><input type="range" id="dnRelease" min="20" max="800" step="10" value="140"></div>'+
    '<div class="cell"><label>Método al exportar</label><select id="dnMethod"><option value="gate">Puerta (rápido)</option><option value="spectral">Espectral (FFT, lento)</option></select></div>'+
  '</div>'+
  '<div class="rm-grid" id="dnSpecWrap">'+
    '<div class="cell"><label>Sobre-sustracción <output id="dnOverVal">2.2×</output></label><input type="range" id="dnOver" min="1" max="5" step="0.1" value="2.2"></div>'+
    '<div class="cell"><label>Piso espectral <output id="dnFloorVal">8%</output></label><input type="range" id="dnFloor" min="1" max="40" step="1" value="8"></div>'+
  '</div>'+
  '<div class="note">En vivo: pasa-altos contra retumbe, pasa-bajos contra siseo, notch de zumbido y puerta descendente con detector de envolvente. Al exportar podés elegir <b>Puerta</b> (idéntico a lo que oís, instantáneo) o <b>Espectral</b> (FFT 1024, perfil tomado del 10% más silencioso, sustracción con piso y overlap-add: quita hiss de fondo, tarda más). Subir sobre-sustracción limpia más pero puede dejar restos metálicos; subir el piso los disimula a costa de dejar algo de ruido.</div>';
}
function renderLyricsView(){
  $('view-lyrics').innerHTML='<h2>Editor .lrc · pista actual</h2><div class="grid2"><div><label>Título</label><input id="lrcMetaTi"></div><div><label>Artista</label><input id="lrcMetaAr"></div></div>'+
  '<div class="lrc-actions"><button class="btn small" id="lrcMark">⏱ Marcar (Espacio)</button><button class="btn small ghost" id="lrcUndo">↩</button><button class="btn small ghost" id="lrcNudgeB">−0.1s</button><button class="btn small ghost" id="lrcNudgeF">+0.1s</button><button class="btn small ghost" id="lrcAdd">+ Línea</button><span class="count" id="lrcCount"></span></div>'+
  '<div id="lrcLines"></div>'+
  '<div class="lrc-actions"><button class="btn small" id="lrcExport">⬇ Exportar .lrc</button><button class="btn small ghost" id="lrcCopy">📋 Copiar</button><label class="btn small ghost" for="lrcImport">⬆ Importar</label><input type="file" id="lrcImport" accept=".lrc,.txt,text/plain" class="hidden"><button class="btn small danger" id="lrcClear">🗑 Limpiar</button></div>'+
  '<h2 style="margin-top:14px">Buscar letra online</h2><div class="grid2"><div><label>Título</label><input id="srchTitle"></div><div><label>Artista</label><input id="srchArtist"></div></div>'+
  '<div class="lrc-actions"><button class="btn small" id="srchBtn">🔎 Buscar (LRCLIB)</button><button class="btn small ghost" id="enrichBtn">🌐 Metadata (Piped)</button></div><div class="srch-results" id="srchResults"></div>';
}
function renderLibraryView(){
  $('view-library').innerHTML='<h2>Biblioteca</h2><div class="grid2"><div><label>Buscar</label><input id="libSearch" placeholder="título o artista"></div><div><label>Orden</label><select id="libSort"><option value="title">Título</option><option value="artist">Artista</option><option value="recent">Recientes</option><option value="duration">Duración</option></select></div></div>'+
  '<div class="lrc-actions"><label class="btn small" for="libAdd">📂 Añadir audio</label><input type="file" id="libAdd" accept="audio/*" multiple class="hidden"><label class="btn small ghost" for="libImport">⬆ JSON (YT Resolver)</label><input type="file" id="libImport" accept=".json" class="hidden"><button class="btn small ghost" id="libExport">⬇ JSON</button><button class="btn small danger" id="libClear">Vaciar</button></div>'+
  '<div class="lib-bulk hidden" id="libBulk"><label class="chk" style="display:inline-flex;gap:5px;align-items:center;margin:0"><input type="checkbox" id="selAll"> Todos</label><span id="selCount">0 sel.</span><button class="btn small danger" id="bulkDel">🗑 Eliminar sel.</button></div>'+
  '<div id="libList"></div><h2 style="margin-top:14px">Playlists</h2><div class="grid2"><div><label>Nueva / nombre</label><input id="plName" placeholder="Mi playlist…"></div><div><label>Existente</label><select id="plSelect"></select></div></div>'+
  '<div class="pl-actions"><button class="btn small" id="plCreate">＋ Crear</button><button class="btn small" id="plLoad">▶ Cargar</button><button class="btn small ghost" id="plAddCur">＋ Track actual</button><button class="btn small ghost" id="plSave">Guardar cola</button><button class="btn small ghost" id="plExport">⬇ JSON</button><label class="btn small ghost" for="plImport">⬆ JSON</label><input type="file" id="plImport" accept=".json" class="hidden"><button class="btn small danger" id="plDelete">✕</button></div>'+
  '<div class="pl-actions"><button class="btn small ghost" id="m3uExport">⬇ .m3u</button><button class="btn small ghost" id="m3u8Export">⬇ .m3u8</button><button class="btn small ghost" id="m3uQueue">⬇ Cola .m3u8</button><label class="btn small ghost" for="m3uImport">⬆ Importar M3U</label><input type="file" id="m3uImport" accept=".m3u,.m3u8,.txt" class="hidden"></div>'+
  '<div class="note">M3U/M3U8 son listas estándar: las pistas locales se escriben con su nombre de archivo y las de catálogo con su URL.</div>';
}
function renderCatalogsView(){
  $('view-catalogs').innerHTML='<h2>Catálogos legales · audio libre</h2>'+
  '<div class="cat-srcs"><button class="cat-src on" data-src="archive">🏛 Internet Archive</button><button class="cat-src" data-src="jamendo">🎵 Jamendo</button><button class="cat-src" data-src="radio">📻 Radio</button></div>'+
  '<div class="cat-bar"><input id="catQuery" placeholder="Buscar…"><button class="btn small" id="catSearchBtn">🔎 Buscar</button><button class="btn small ghost" id="catLucky">🎲 Explorar</button>'+
  '<select id="catSort"><option value="relevance">Relevancia</option><option value="popular">Popularidad</option><option value="name">Nombre</option><option value="duration">Duración</option></select></div>'+
  '<div id="catArchiveOpts" class="cat-opts"><div class="chips" id="catColls"></div>'+
  '<label class="chk" style="display:inline-flex;gap:6px;align-items:center;margin:0"><input type="checkbox" id="catOpenOnly"> Solo licencias abiertas (CC / dominio público)</label></div>'+
  '<div id="catJamendoOpts" class="cat-opts hidden"><div class="jam-box" id="jamendoWarn">Jamendo requiere un <b>client_id gratuito</b>. Registralo en <a href="https://devportal.jamendo.com/" target="_blank" rel="noopener">devportal.jamendo.com</a> y pegalo acá. Se guarda solo en tu dispositivo.</div>'+
  '<div class="row"><input id="jamendoId" placeholder="Tu client_id de Jamendo"><button class="btn small" id="jamendoSave">Guardar</button></div>'+
  '<div class="note">Jamendo exige atribución al artista: EchoDeck la muestra en cada ficha y la conserva al exportar.</div></div>'+
  '<div id="catRadioOpts" class="cat-opts hidden"><div class="row"><select id="catTag"></select><select id="catBitrate"><option value="0">Cualquier bitrate</option><option value="64">≥ 64 kbps</option><option value="128">≥ 128 kbps</option><option value="192">≥ 192 kbps</option></select></div>'+
  '<div class="note">Solo se listan radios HTTPS. Las radios en vivo no permiten seek.</div></div>'+
  '<div class="cat-count" id="catCount">0 resultados</div><div class="cat-results" id="catResults"></div>';
}
function renderRemasterView(){
  $('view-remaster').innerHTML='<h2>Remaster · exportar con procesado</h2>'+
  '<div class="rm-src"><span>Pista actual</span><b id="rmSrc">—</b><i id="rmDur">—</i></div>'+
  '<div class="rm-grid">'+
    '<div class="cell"><label>Profundidad</label><select id="rmDepth"><option value="16">16-bit PCM</option><option value="24">24-bit PCM</option></select></div>'+
    '<div class="cell"><label>Sample rate</label><select id="rmSr"><option value="source">Original</option><option value="44100">44 100 Hz</option><option value="48000">48 000 Hz</option><option value="96000">96 000 Hz</option></select></div>'+
    '<div class="cell"><label>Velocidad <output id="rmRateVal">1.00×</output></label><input type="range" id="rmRate" min="0.5" max="2" step="0.01" value="1"></div>'+
    '<div class="cell"><label>Preamp <output id="rmPreVal">0.0 dB</output></label><input type="range" id="rmPre" min="-12" max="12" step="0.5" value="0"></div>'+
    '<div class="cell"><label>Umbral comp <output id="rmThreshVal">-6 dB</output></label><input type="range" id="rmThresh" min="-40" max="0" step="1" value="-6"></div>'+
    '<div class="cell"><label>Ratio comp <output id="rmRatioVal">8:1</output></label><input type="range" id="rmRatio" min="1" max="20" step="1" value="8"></div>'+
    '<div class="cell"><label>Fade in <output id="rmFadeInVal">0.0 s</output></label><input type="range" id="rmFadeIn" min="0" max="10" step="0.1" value="0"></div>'+
    '<div class="cell"><label>Fade out <output id="rmFadeOutVal">0.0 s</output></label><input type="range" id="rmFadeOut" min="0" max="10" step="0.1" value="0"></div>'+
    '<div class="cell"><label>Normalizar</label><select id="rmNorm"><option value="none">Sin normalizar</option><option value="peak">Pico a −1 dBFS</option><option value="loud">Loudness aprox.</option></select></div>'+
    '<div class="cell hidden" id="rmTargetWrap"><label>Objetivo <output id="rmTargetVal">-14 LUFS</output></label><input type="range" id="rmTarget" min="-24" max="-6" step="0.5" value="-14"></div>'+
    '<div class="cell"><label>Cadena</label><div class="rm-toggles"><label class="chk"><input type="checkbox" id="rmEq" checked> EQ actual</label><label class="chk"><input type="checkbox" id="rmComp" checked> Compresor</label><label class="chk"><input type="checkbox" id="rmDn" checked> Reducción de ruido</label></div></div>'+
    '<div class="cell"><label>Extras</label><div class="rm-toggles"><label class="chk"><input type="checkbox" id="rmMeta" checked> Etiquetas INFO</label><label class="chk"><input type="checkbox" id="rmLrc"> Exportar .lrc</label></div></div>'+
  '</div>'+
  '<div class="note" id="rmDnInfo"></div>'+
  '<div class="lrc-actions"><button class="btn small" id="rmRender">🎚 Renderizar y exportar</button><button class="btn small ghost" id="rmLive">⤵ Traer del deck</button><button class="btn small ghost" id="rmReset">↺ Reset</button><button class="btn small ghost" id="rmPrev">▶ Preescuchar</button><button class="btn small ghost" id="rmDown">⬇ Re-descargar</button></div>'+
  '<div class="rm-bar hidden" id="rmBar"><i></i></div>'+
  '<div class="rm-log" id="rmLog"></div>'+
  '<div class="rm-result hidden" id="rmResult"><div class="rm-stats" id="rmStats"></div>'+
  '<div class="note">WAV sale sin pérdida con el procesado ya impreso. MP3/AAC necesitan un encoder externo.</div></div>';
}
function renderSettingsView(){
  $('view-settings').innerHTML='<h2>Ajustes</h2><div class="grid2"><div><label>Tema</label><select id="themePresets">'+CFG.PALETTE.map((c,i)=>'<option value="'+c+'">'+['Verde neón','Cian','Magenta','Ámbar','Violeta','Lima'][i]+'</option>').join('')+'</select></div>'+
  '<div><label>Fondo</label><div class="row"><label class="btn small ghost" for="bgFile">🖼 Imagen</label><input type="file" id="bgFile" accept="image/*" class="hidden"><button class="btn small ghost" id="bgClear">✕</button></div></div></div>'+
  '<div class="grid2" style="margin-top:10px"><div><label>Suavizado viz</label><input type="range" id="smoothRange" min="0" max="90" value="80"><span class="val" id="smoothVal">0.80</span></div>'+
  '<div><label>Calidad FFT</label><select id="fftSelect"><option>256</option><option selected>512</option><option>1024</option></select></div></div>'+
  '<div class="grid2" style="margin-top:10px"><div><label>Sleep timer (min)</label><input type="number" id="sleepMin" min="1" max="180" value="30"></div><div><label>&nbsp;</label><div class="row"><button class="btn small" id="sleepBtn">Iniciar</button><span class="val" id="sleepState">off</span></div></div></div>'+
  '<h2 style="margin-top:14px">Sesión</h2><div class="lrc-actions"><button class="btn small" id="sessionExport">⬇ Exportar sesión</button><label class="btn small ghost" for="sessionImport">⬆ Importar sesión</label><input type="file" id="sessionImport" accept=".json" class="hidden"><button class="btn small ghost" id="purgeBtn">♻ Limpiar caché</button><button class="btn small danger" id="wipeBtn">⚠ Borrar todo</button></div>'+
  '<h2 style="margin-top:14px">Atajos</h2><p style="font-size:12px;color:var(--text-2)"><span class="kbd">Espacio</span> play / marcar · <span class="kbd">←/→</span> ±5s · <span class="kbd">↑/↓</span> volumen · <span class="kbd">M</span> mute · <span class="kbd">L</span> marcar · <span class="kbd">1–8</span> vistas</p>';
}
/* ---------- CANVAS ---------- */
function sizeCanvas(){
  const cv=$('vizCanvas'); if(!cv) return;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  const w=cv.clientWidth||(cv.parentElement?cv.parentElement.clientWidth:320);
  const h=cv.clientHeight||150;
  cv.width=Math.max(1,Math.round(w*dpr)); cv.height=Math.max(1,Math.round(h*dpr));
}
/* ---------- LOOP ---------- */
let lastT=performance.now();
function loop(now){
  requestAnimationFrame(loop);
  const dt=Math.min(120,now-lastT); lastT=now;
  try{
    const pos=Deck.position(),dur=Deck.duration();
    Deck.checkLoop();
    const tc=$('timeCur'); if(tc&&!UI.dragging) tc.textContent=Deck.isLive()?'● vivo':fmtTime(pos);
    const sk=$('seekRange'); if(sk&&!UI.dragging) sk.value=dur?Math.round(pos/dur*1000):0;
    const td=$('timeDur'); if(td) td.textContent=Deck.isLive()?'∞':fmtTime(dur);
  }catch(e){ UI.fail('tiempo',e); }
  try{ lrcSync(Deck.position()); }catch(e){ UI.fail('letra',e); }
  try{ Denoise.tick(dt); Denoise.meter(); }catch(e){ UI.fail('ruido',e); }
  try{ drawViz(); }catch(e){ UI.fail('visualizador',e); }
  try{
    const w=Deck.waveform(),led=$('clipLed');
    if(led){ if(w){ let p=0; for(let i=0;i<w.length;i+=8) p=Math.max(p,Math.abs(w[i]-128)); led.classList.toggle('hot',p>122); } else led.classList.remove('hot'); }
    const es=$('engineState');
    if(es) es.textContent='motor '+Deck.state+' · '+(Deck.streamMode?(Deck.analyzable?'stream analizable':'stream sin CORS'):'buffer')+' · '+fmtTime(Deck.duration())+' · ruido '+Denoise.o.mode;
  }catch(e){ UI.fail('medidor',e); }
}
function drawViz(){
  const cv=$('vizCanvas'); if(!cv) return;
  const dpr=Math.min(2,window.devicePixelRatio||1);
  const w=cv.clientWidth,h=cv.clientHeight;
  if(!w||!h) return;
  if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)) sizeCanvas();
  const ctx=cv.getContext('2d');
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,w,h);
  const accent=getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()||'#00ff00';
  ctx.strokeStyle=hexA(accent,.07); ctx.lineWidth=1;
  for(let y=h/4;y<h;y+=h/4){ ctx.beginPath(); ctx.moveTo(0,y); ctx.lineTo(w,y); ctx.stroke(); }
  const data=Deck.levels();
  if(!data){
    ctx.fillStyle=accent; ctx.globalAlpha=.55; ctx.font='11px monospace'; ctx.textAlign='center';
    ctx.fillText(Deck.streamMode?'STREAM SIN ANÁLISIS (CORS)':'— sin señal —',w/2,h/2);
    ctx.globalAlpha=1;
    const t=performance.now()*.002;
    ctx.strokeStyle=hexA(accent,.35); ctx.lineWidth=2; ctx.beginPath();
    for(let x=0;x<=w;x+=6){ const y=h/2+Math.sin(x*.03+t)*8; x?ctx.lineTo(x,y):ctx.moveTo(x,y); }
    ctx.stroke(); return;
  }
  const n=UI.viz.bars,glow=UI.viz.glow;
  ctx.shadowBlur=glow; ctx.shadowColor=accent; ctx.fillStyle=accent; ctx.strokeStyle=accent;
  if(UI.viz.mode==='wave'){
    const td=Deck.waveform(); if(!td) return;
    const g=ctx.createLinearGradient(0,0,w,0); g.addColorStop(0,accent); g.addColorStop(.5,'#00e5ff'); g.addColorStop(1,'#ff2ea6');
    ctx.strokeStyle=g; ctx.lineWidth=2; ctx.beginPath();
    for(let i=0;i<td.length;i++){ const x=i/(td.length-1)*w,y=h/2+(td[i]-128)/128*h*.44; i?ctx.lineTo(x,y):ctx.moveTo(x,y); }
    ctx.stroke();
  } else if(UI.viz.mode==='mirror'){
    const bw=w/n;
    for(let i=0;i<n;i++){ const v=data[Math.floor(i/n*data.length*.72)]/255,bh=Math.max(1,v*h*.45); ctx.fillRect(i*bw+1,h/2-bh,Math.max(1,bw-2),bh*2); }
  } else if(UI.viz.mode==='echo'){
    let sum=0; for(let i=0;i<data.length;i++) sum+=data[i];
    const rms=sum/data.length/255,cx=w/2,cy=h/2;
    for(let i=0;i<3;i++){ ctx.beginPath(); ctx.strokeStyle=hexA(accent,.8-i*.25); ctx.lineWidth=2; ctx.arc(cx,cy,14+i*18+rms*30,0,Math.PI*2); ctx.stroke(); }
    const nb=28,rot=performance.now()*.0004,r0=Math.min(56,h*.36);
    for(let i=0;i<nb;i++){
      const v=data[Math.floor(i/nb*data.length*.7)]/255,a=rot+i/nb*Math.PI*2,r1=r0+5+v*36;
      ctx.strokeStyle=i%3===0?'#00e5ff':i%3===1?accent:'#ff2ea6'; ctx.lineWidth=3; ctx.beginPath();
      ctx.moveTo(cx+Math.cos(a)*r0,cy+Math.sin(a)*r0); ctx.lineTo(cx+Math.cos(a)*r1,cy+Math.sin(a)*r1); ctx.stroke();
    }
    ctx.fillStyle=accent; ctx.beginPath(); ctx.arc(cx,cy,3+rms*6,0,Math.PI*2); ctx.fill();
  } else {
    const g=ctx.createLinearGradient(0,h,0,0); g.addColorStop(0,accent); g.addColorStop(.6,'#00e5ff'); g.addColorStop(1,'#ff2ea6');
    ctx.fillStyle=g; const bw=w/n;
    for(let i=0;i<n;i++){ const v=data[Math.floor(i/n*data.length*.72)]/255,bh=Math.max(2,v*h*.92); ctx.fillRect(i*bw+1,h-bh,Math.max(1,bw-2),bh); }
  }
  ctx.shadowBlur=0;
}
/* ---------- DESBLOQUEO ---------- */
function unlockAudio(){
  const un=async()=>{ Deck.init(); try{ await Deck.context().resume(); }catch(e){} window.removeEventListener('pointerdown',un); window.removeEventListener('keydown',un); };
  window.addEventListener('pointerdown',un); window.addEventListener('keydown',un);
}