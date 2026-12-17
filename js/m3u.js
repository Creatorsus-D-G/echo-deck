'use strict';
/* ---------- M3U / M3U8 ---------- */
const M3U={};
M3U.init=function(){
  $('m3uExport').onclick=()=>M3U.exportPlaylist(false);
  $('m3u8Export').onclick=()=>M3U.exportPlaylist(true);
  $('m3uQueue').onclick=()=>M3U.exportQueue();
  $('m3uImport').onchange=async e=>{
    const f=e.target.files[0]; if(!f) return;
    await M3U.importFile(f);
    e.target.value='';
  };
};
/* ---------- PARSEO ---------- */
M3U.parse=function(text){
  const raw=String(text||'').replace(/^\uFEFF,'');
  if(/#EXT-X-(STREAM-INF|TARGETDURATION|MEDIA-SEQUENCE)/i.test(raw)) return {hls:true,entries:[]};
  const lines=raw.split(/\r?\n/);
  const entries=[]; let pending=null, name='';
  for(const ln of lines){
    const s=ln.trim();
    if(!s) continue;
    const pl=s.match(/^#PLAYLIST:(.*)$/i);
    if(pl){ name=pl[1].trim(); continue; }
    const inf=s.match(/^#EXTINF:\s*(-?[\d.]+)\s*,(.*)$/i);
    if(inf){
      const label=inf[2].trim();
      const parts=label.split(/\s+-\s+/);
      pending={duration:Math.max(0,Math.round(+inf[1]||0)),
        artist:parts.length>1?parts[0].trim():'',
        title:parts.length>1?parts.slice(1).join(' - ').trim():label};
      continue;
    }
    if(s.startsWith('#')) continue;
    const e=pending||{duration:0,artist:'',title:''};
    e.path=s;
    if(!e.title) e.title=decodeURIComponent(s.split('/').pop()||s).replace(/\.[^.]+$/,'');
    entries.push(e); pending=null;
  }
  return {hls:false,name,entries};
};
/* ---------- RUTA DE SALIDA ---------- */
M3U.pathFor=function(t){
  if(t.url) return t.url;
  if(t.fileName) return t.fileName;
  const ext=(t.type==='local'?'mp3':'mp3');
  return safeName((t.artist?t.artist+' - ':'')+t.title)+'.'+ext;
};
M3U.build=function(name,tracks){
  const out=['#EXTM3U','#PLAYLIST:'+name];
  tracks.forEach(t=>{
    const label=((t.artist?t.artist+' - ':'')+t.title).replace(/[\r\n]+/g,' ');
    out.push('#EXTINF:'+Math.round(t.duration||0)+','+label);
    if(t.album) out.push('#EXTALB:'+String(t.album).replace(/[\r\n]+/g,' '));
    out.push(M3U.pathFor(t));
  });
  return out.join('\n')+'\n';
};
M3U.latin1=function(text){
  const clean=String(text).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const bytes=new Uint8Array(clean.length);
  for(let i=0;i<clean.length;i++){ const cp=clean.charCodeAt(i); bytes[i]=cp<256?cp:63; }
  return new Blob([bytes],{type:'audio/x-mpegurl'});
};
/* ---------- EXPORT ---------- */
M3U.selected=function(){ return Features.playlists.find(p=>p.id===$('plSelect').value); };
M3U.exportPlaylist=function(utf8){
  const p=M3U.selected();
  if(!p){ UI.toast('Elegí una playlist','warn'); return; }
  const tracks=p.items.map(id=>Features.library.find(t=>t.id===id)).filter(Boolean);
  if(!tracks.length){ UI.toast('Esa playlist no tiene pistas resolubles','warn'); return; }
  const text=M3U.build(p.name,tracks);
  const base=safeName(p.name);
  if(utf8) downloadText(text,base+'.m3u8','audio/x-mpegurl');
  else downloadBlob(M3U.latin1(text),base+'.m3u');
  UI.toast(tracks.length+' pistas → '+base+(utf8?'.m3u8 (UTF-8)':'.m3u (Latin-1)'),'ok');
};
M3U.exportQueue=function(){
  const tracks=Features.queue.map(id=>Features.library.find(t=>t.id===id)).filter(Boolean);
  if(!tracks.length){ UI.toast('La cola está vacía','warn'); return; }
  downloadText(M3U.build('EchoDeck · Cola actual',tracks),'echodeck-cola.m3u8','audio/x-mpegurl');
  UI.toast('Cola exportada ('+tracks.length+' pistas)','ok');
};
/* ---------- IMPORT ---------- */
M3U.importFile=async function(file){
  let parsed;
  try{ parsed=M3U.parse(await file.text()); }
  catch{ UI.toast('No se pudo leer el archivo','err'); return; }
  if(parsed.hls){ UI.toast('Eso es un playlist HLS de streaming, no una lista de canciones','warn'); return; }
  if(!parsed.entries.length){ UI.toast('El playlist no contiene entradas','warn'); return; }
  const norm=s=>String(s||'').toLowerCase().replace(/\.[^.]+$/,'').replace(/[^\w]/g,'');
  const ids=[]; let matched=0,streamed=0,refs=0;
  parsed.entries.forEach(e=>{
    if(/^https?:\/\//i.test(e.path)){
      const t=Features.addRemote({url:e.path,title:e.title,artist:e.artist,duration:e.duration,source:'archive',kind:'track'},false);
      if(t){ ids.push(t.id); streamed++; }
      return;
    }
    const fileBase=norm(decodeURIComponent(e.path.split('/').pop()||''));
    const hit=Features.library.find(t=>
      (t.fileName&&norm(t.fileName)===fileBase)||
      (norm(t.title)===norm(e.title)&&(!e.artist||norm(t.artist)===norm(e.artist)))||
      (norm((t.artist?t.artist+' - ':'')+t.title)===fileBase));
    if(hit){ ids.push(hit.id); matched++; return; }
    const ref={id:uid(),type:'ref',title:e.title,artist:e.artist||'',duration:e.duration||0,path:e.path,addedAt:Date.now()};
    Features.library.push(ref); ids.push(ref.id); refs++;
  });
  const name=parsed.name||file.name.replace(/\.(m3u8?|txt)$/i,'')||'Importada M3U';
  Features.playlists.push({id:uid(),name,items:ids});
  saveState({playlists:Features.playlists,libRefs:Features.library.filter(t=>t.type!=='demo')});
  Features.renderLibrary(); Features.renderPlaylists();
  $('plSelect').value=Features.playlists[Features.playlists.length-1].id;
  UI.toast('«'+name+'»: '+matched+' locales · '+streamed+' streams · '+refs+' referencias pendientes',refs?'warn':'ok');
};