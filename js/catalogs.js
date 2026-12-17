'use strict';
/* ---------- CATÁLOGOS LEGALES ---------- */
const Cat={ source:'archive', results:[], loading:false, coll:'etree', onlyOpen:false, sort:'relevance', tag:'', minBitrate:0, tags:[], expanded:null };

function catInit(){
  const st=loadState();
  if(st.cat){ Object.assign(Cat,{source:st.cat.source||'archive',coll:st.cat.coll||'etree',onlyOpen:!!st.cat.onlyOpen,sort:st.cat.sort||'relevance',tag:st.cat.tag||''}); }
  Cat.results=(st.catCache&&st.catCache[Cat.source])||[];
  $('jamendoId').value=st.jamendoId||'';
  document.querySelectorAll('.cat-src').forEach(b=>b.onclick=()=>catSource(b.dataset.src));
  $('catQuery').onkeydown=e=>{ if(e.key==='Enter') catSearch(); };
  $('catSearchBtn').onclick=()=>catSearch();
  $('catLucky').onclick=()=>{
    if(Cat.source==='archive'){ const c=CFG.ARCHIVE.collections[Math.floor(Math.random()*CFG.ARCHIVE.collections.length)][0]; Cat.coll=c; $('catQuery').value=''; catRenderControls(); catSearch(); }
    else if(Cat.source==='radio'){ const t=CFG.RADIO.fallbackTags[Math.floor(Math.random()*CFG.RADIO.fallbackTags.length)]; Cat.tag=t; $('catQuery').value=''; catRenderControls(); catSearch(); }
    else { $('catQuery').value=['electronic','ambient','rock','jazz','experimental'][Math.floor(Math.random()*5)]; catSearch(); }
  };
  $('catSort').onchange=e=>{ Cat.sort=e.target.value; catPersist(); catRender(); };
  $('jamendoSave').onclick=()=>{
    const v=$('jamendoId').value.trim();
    saveState({jamendoId:v});
    UI.toast(v?'client_id guardado en este dispositivo':'client_id borrado', v?'ok':'warn');
    if(v&&Cat.source==='jamendo') catSearch();
  };
  catRenderControls(); catRender();
}
function catPersist(){
  const st=loadState(); const cache=st.catCache||{};
  cache[Cat.source]=Cat.results.slice(0,30);
  saveState({cat:{source:Cat.source,coll:Cat.coll,onlyOpen:Cat.onlyOpen,sort:Cat.sort,tag:Cat.tag},catCache:cache});
}
function catSource(s){
  Cat.source=s; Cat.expanded=null;
  document.querySelectorAll('.cat-src').forEach(b=>b.classList.toggle('on',b.dataset.src===s));
  const st=loadState(); Cat.results=(st.catCache&&st.catCache[s])||[];
  catRenderControls(); catRender(); catPersist();
  if(!Cat.results.length) catSearch();
}
function catRenderControls(){
  document.querySelectorAll('.cat-src').forEach(b=>b.classList.toggle('on',b.dataset.src===Cat.source));
  $('catSort').value=Cat.sort;
  const arc=$('catArchiveOpts'), jam=$('catJamendoOpts'), rad=$('catRadioOpts');
  arc.classList.toggle('hidden',Cat.source!=='archive');
  jam.classList.toggle('hidden',Cat.source!=='jamendo');
  rad.classList.toggle('hidden',Cat.source!=='radio');
  $('catQuery').placeholder={archive:'Buscar en Internet Archive (ej. "grateful dead 1977")…',jamendo:'Buscar música CC en Jamendo…',radio:'Buscar radios (ej. "lofi", "salsa")…'}[Cat.source];
  if(Cat.source==='archive'){
    const box=$('catColls'); box.innerHTML='';
    CFG.ARCHIVE.collections.forEach(([id,label])=>{
      const b=document.createElement('button'); b.className='chip'+(Cat.coll===id?' on':''); b.textContent=label;
      b.onclick=()=>{ Cat.coll=id; catRenderControls(); catSearch(); };
      box.appendChild(b);
    });
    $('catOpenOnly').checked=Cat.onlyOpen;
    $('catOpenOnly').onchange=e=>{ Cat.onlyOpen=e.target.checked; catPersist(); catRender(); };
  }
  if(Cat.source==='radio'&&!Cat.tags.length) catLoadTags();
  if(Cat.source==='radio'){
    const sel=$('catTag');
    sel.innerHTML='<option value="">Cualquier género</option>'+Cat.tags.map(t=>'<option value="'+esc(t.name)+'">'+esc(t.name)+' ('+t.count+')</option>').join('');
    sel.value=Cat.tag;
    sel.onchange=e=>{ Cat.tag=e.target.value; catPersist(); catSearch(); };
    $('catBitrate').value=Cat.minBitrate;
    $('catBitrate').onchange=e=>{ Cat.minBitrate=+e.target.value; catRender(); };
  }
  const jid=loadState().jamendoId;
  $('jamendoWarn').classList.toggle('hidden',!!jid);
}
async function catLoadTags(){
  for(const h of CFG.RADIO.hosts){
    try{
      const d=await fetchJSON(h+'/json/tags?order=stationcount&reverse=true&limit=60',7000);
      if(Array.isArray(d)&&d.length){ Cat.tags=d.filter(t=>t.stationcount>20).map(t=>({name:t.name,count:t.stationcount})); break; }
    }catch{}
  }
  if(!Cat.tags.length) Cat.tags=CFG.RADIO.fallbackTags.map(t=>({name:t,count:0}));
  if(Cat.source==='radio') catRenderControls();
}
/* ---------- BÚSQUEDA ---------- */
async function catSearch(){
  if(Cat.loading) return;
  const q=$('catQuery').value.trim();
  Cat.loading=true; Cat.expanded=null; catRender();
  try{
    if(Cat.source==='archive') Cat.results=await catArchive(q);
    else if(Cat.source==='jamendo') Cat.results=await catJamendo(q);
    else Cat.results=await catRadio(q);
    catPersist();
    if(!Cat.results.length) UI.toast('Sin resultados para esa búsqueda','warn');
  }catch(e){ UI.toast('Catálogo: '+e.message,'err'); }
  Cat.loading=false; catRender();
}
async function catArchive(q){
  const parts=[];
  if(q) parts.push('('+q.split(/\s+/).map(w=>w.replace(/[^\wáéíóúñü-]/gi,'')).join(' AND ')+')');
  parts.push('mediatype:(audio)');
  if(Cat.coll) parts.push('collection:('+Cat.coll+')');
  const p=new URLSearchParams();
  p.set('q',parts.join(' AND '));
  ['identifier','title','creator','year','downloads','licenseurl','description'].forEach(f=>p.append('fl[]',f));
  p.append('sort[]','downloads desc'); p.set('rows','30'); p.set('page','1'); p.set('output','json');
  const d=await fetchJSONProxy(CFG.ARCHIVE.search+'?'+p.toString());
  const docs=(d.response&&d.response.docs)||[];
  return docs.map(x=>({
    key:'arc:'+x.identifier, source:'archive', kind:'item', identifier:x.identifier,
    title:x.title||x.identifier, artist:Array.isArray(x.creator)?x.creator.join(', '):(x.creator||'Internet Archive'),
    year:x.year||'', downloads:x.downloads||0, license:x.licenseurl||'', duration:0
  }));
}
async function catJamendo(q){
  const id=loadState().jamendoId;
  if(!id){ $('jamendoWarn').classList.remove('hidden'); $('jamendoId').focus(); throw new Error('falta tu client_id gratuito'); }
  const p=new URLSearchParams({client_id:id,format:'json',limit:'30',imagesize:'200',audioformat:'mp32',include:'licenses musicinfo'});
  if(q) p.set('search',q); else p.set('order','popularity_total');
  if(q) p.set('order',CFG.JAMENDO.orders[0][0]);
  const d=await fetchJSONProxy(CFG.JAMENDO.api+'/tracks/?'+p.toString());
  if(d.headers&&d.headers.status!=='success') throw new Error(d.headers.error_message||'Jamendo rechazó la consulta');
  return (d.results||[]).map(t=>({
    key:'jam:'+t.id, source:'jamendo', kind:'track', url:t.audio, download:t.audiodownload,
    title:t.name, artist:t.artist_name, album:t.album_name||'', duration:+t.duration||0,
    license:t.license_ccurl||'', image:t.image||t.album_image||'', canDownload:t.audiodownload_allowed!==false
  }));
}
async function catRadio(q){
  const p=new URLSearchParams({limit:'40',order:'votes',reverse:'true',hidebroken:'true'});
  if(q) p.set('name',q);
  if(Cat.tag) p.set('tag',Cat.tag);
  let last='sin respuesta';
  for(const h of CFG.RADIO.hosts){
    try{
      const d=await fetchJSON(h+'/json/stations/search?'+p.toString(),8000);
      if(!Array.isArray(d)) continue;
      return d.map(s=>({
        key:'rad:'+s.stationuuid, source:'radio', kind:'radio',
        url:s.url_resolved||s.url, title:s.name.trim()||'Radio', artist:(s.tags||'').split(',').slice(0,3).join(', '),
        country:s.countrycode||'', bitrate:+s.bitrate||0, codec:s.codec||'', image:s.favicon||'', votes:s.votes||0, duration:0
      })).filter(s=>s.url&&/^https:/i.test(s.url));
    }catch(e){ last=e.message; }
  }
  throw new Error(last);
}
/* ---------- RENDER ---------- */
function catSorted(){
  let list=Cat.results.slice();
  if(Cat.source==='archive'&&Cat.onlyOpen) list=list.filter(x=>/creativecommons|publicdomain/i.test(x.license||''));
  if(Cat.source==='radio'&&Cat.minBitrate) list=list.filter(x=>x.bitrate>=Cat.minBitrate);
  const s=Cat.sort;
  if(s==='name') list.sort((a,b)=>a.title.localeCompare(b.title));
  else if(s==='duration') list.sort((a,b)=>(b.duration||0)-(a.duration||0));
  else if(s==='popular') list.sort((a,b)=>(b.downloads||b.votes||0)-(a.downloads||a.votes||0));
  return list;
}
function licBadge(url){
  if(!url) return '<span class="badge warnlic">licencia s/d</span>';
  if(/publicdomain/i.test(url)) return '<span class="badge pd">dominio público</span>';
  const m=url.match(/licenses\/([a-z-]+)\/([\d.]+)/i);
  return '<span class="badge cc">CC '+esc(m?m[1].toUpperCase()+' '+m[2]:'abierta')+'</span>';
}
function catRender(){
  const box=$('catResults'); box.innerHTML='';
  const list=catSorted();
  $('catCount').textContent=Cat.loading?'buscando…':(list.length+' resultados');
  if(Cat.loading){
    for(let i=0;i<5;i++){ const s=document.createElement('div'); s.className='cat-card skel'; s.innerHTML='<div class="sk-line"></div><div class="sk-line short"></div>'; box.appendChild(s); }
    return;
  }
  if(!list.length){
    box.innerHTML='<div class="cat-empty">Sin resultados. Probá otra búsqueda, cambiá de fuente o usá 🎲 para explorar.</div>';
    return;
  }
  list.forEach(it=>{
    const card=document.createElement('div'); card.className='cat-card';
    const img=document.createElement('img'); img.src=it.image||'icon.svg'; img.alt=''; img.loading='lazy';
    img.onerror=()=>{ img.src='icon.svg'; };
    card.appendChild(img);
    const meta=document.createElement('div'); meta.className='cat-meta';
    let badges='';
    if(it.source==='archive') badges=licBadge(it.license)+(it.year?' <span class="badge">'+esc(it.year)+'</span>':'')+' <span class="badge">'+(it.downloads||0)+' ↓</span>';
    if(it.source==='jamendo') badges=licBadge(it.license)+(it.duration?' <span class="badge">'+fmtTime(it.duration)+'</span>':'');
    if(it.source==='radio') badges='<span class="badge live">EN VIVO</span> <span class="badge">'+esc(it.codec||'?')+' '+it.bitrate+'k</span>'+(it.country?' <span class="badge">'+esc(it.country)+'</span>':'');
    meta.innerHTML='<div class="cat-t">'+esc(it.title)+'</div><div class="cat-a">'+esc(it.artist||'—')+(it.album?' · '+esc(it.album):'')+'</div><div class="cat-b">'+badges+'</div>';
    card.appendChild(meta);
    const acts=document.createElement('div'); acts.className='cat-acts';
    const play=document.createElement('button'); play.className='btn small'; play.textContent='▶';
    play.title='Reproducir'; play.onclick=()=>catPlay(it,play);
    const add=document.createElement('button'); add.className='btn small ghost'; add.textContent='＋';
    add.title='Añadir a la biblioteca'; add.onclick=()=>catAdd(it);
    acts.append(play,add);
    if(it.kind==='item'){
      const exp=document.createElement('button'); exp.className='btn small ghost'; exp.textContent='📂';
      exp.title='Ver pistas'; exp.onclick=()=>catExpand(it,card);
      acts.appendChild(exp);
    } else if(it.kind!=='radio'){
      const dl=document.createElement('button'); dl.className='btn small ghost'; dl.textContent='⬇';
      dl.title='Descargar (licencia lo permite)'; dl.onclick=()=>catDownload(it,dl);
      if(it.source==='jamendo'&&!it.canDownload) dl.disabled=true;
      acts.appendChild(dl);
    }
    card.appendChild(acts);
    box.appendChild(card);
    if(Cat.expanded===it.key) catExpand(it,card,true);
  });
}
async function catExpand(it,card,silent){
  if(Cat.expanded===it.key&&!silent){ Cat.expanded=null; catRender(); return; }
  Cat.expanded=it.key;
  let sub=card.querySelector('.cat-tracks');
  if(!sub){ sub=document.createElement('div'); sub.className='cat-tracks'; sub.innerHTML='<div class="cat-loading">Cargando pistas…</div>'; card.appendChild(sub); }
  try{
    const d=await fetchJSONProxy(CFG.ARCHIVE.meta+encodeURIComponent(it.identifier));
    const files=(d.files||[]).filter(f=>CFG.ARCHIVE.audioFormats.includes(f.format)&&f.name&&!/_meta|_files\.xml|\.torrent|\.png|\.jpg/i.test(f.name));
    const seen=new Set(); const tracks=[];
    files.forEach(f=>{
      const base=f.name.replace(/\.[^.]+$/,'');
      if(seen.has(base)) return; seen.add(base);
      tracks.push(f);
    });
    if(!tracks.length){ sub.innerHTML='<div class="cat-loading">Este ítem no expone audio reproducible.</div>'; return; }
    sub.innerHTML='';
    tracks.slice(0,60).forEach((f,i)=>{
      const url=CFG.ARCHIVE.dl+it.identifier+'/'+f.name.split('/').map(encodeURIComponent).join('/');
      const dur=f.length?(String(f.length).includes(':')?f.length:fmtTime(+f.length)):'';
      const row=document.createElement('div'); row.className='cat-track';
      row.innerHTML='<span class="n">'+String(i+1).padStart(2,'0')+'</span><span class="t">'+esc(f.title||f.name.replace(/\.[^.]+$/,''))+'</span><span class="d">'+esc(dur)+'</span>';
      const tr={key:'arct:'+it.identifier+':'+f.name,source:'archive',kind:'track',url,download:url,
        title:f.title||f.name.replace(/\.[^.]+$/,''),artist:it.artist,album:it.title,license:it.license,image:'',canDownload:true,duration:0};
      const p=document.createElement('button'); p.className='btn small'; p.textContent='▶';
      p.onclick=()=>catPlay(tr,p);
      const a=document.createElement('button'); a.className='btn small ghost'; a.textContent='＋';
      a.onclick=()=>catAdd(tr);
      const dl=document.createElement('button'); dl.className='btn small ghost'; dl.textContent='⬇';
      dl.onclick=()=>catDownload(tr,dl);
      row.append(p,a,dl); sub.appendChild(row);
    });
  }catch(e){ sub.innerHTML='<div class="cat-loading">⚠️ '+esc(e.message)+'</div>'; }
}
/* ---------- ACCIONES ---------- */
async function catPlay(it,btn){
  let target=it;
  if(it.kind==='item'){
    if(btn){ btn.textContent='…'; btn.disabled=true; }
    try{
      const d=await fetchJSONProxy(CFG.ARCHIVE.meta+encodeURIComponent(it.identifier));
      const f=(d.files||[]).find(x=>CFG.ARCHIVE.audioFormats.includes(x.format)&&x.name);
      if(!f) throw new Error('sin audio reproducible');
      target={key:'arct:'+it.identifier+':'+f.name,source:'archive',kind:'track',
        url:CFG.ARCHIVE.dl+it.identifier+'/'+f.name.split('/').map(encodeURIComponent).join('/'),
        title:f.title||f.name.replace(/\.[^.]+$/,''),artist:it.artist,album:it.title,license:it.license,image:''};
    }catch(e){ UI.toast('No se pudo abrir el ítem: '+e.message,'err'); if(btn){btn.textContent='▶';btn.disabled=false;} return; }
    if(btn){ btn.textContent='▶'; btn.disabled=false; }
  }
  const t=Features.addRemote(target,false);
  if(t) await Features.playTrack(t.id);
}
function catAdd(it){
  if(it.kind==='item'){ UI.toast('Abrí 📂 y añadí una pista concreta','warn'); return; }
  const t=Features.addRemote(it,false);
  if(t) UI.toast('Añadido: '+t.title,'ok');
}
async function catDownload(it,btn){
  const url=it.download||it.url;
  if(!url){ UI.toast('Este elemento no ofrece descarga','warn'); return; }
  const old=btn.textContent; btn.textContent='…'; btn.disabled=true;
  try{
    const ctl=new AbortController(); const to=setTimeout(()=>ctl.abort(),60000);
    const r=await fetch(url,{signal:ctl.signal}); clearTimeout(to);
    if(!r.ok) throw new Error('HTTP '+r.status);
    const b=await r.blob();
    const ext=(url.match(/\.(mp3|ogg|flac|m4a|wav)(\?|$)/i)||[,'mp3'])[1];
    downloadBlob(b,safeName((it.artist?it.artist+' - ':'')+it.title)+'.'+ext);
    UI.toast('Descargado ('+fmtBytes(b.size)+') — respetá la licencia','ok');
  }catch(e){
    window.open(url,'_blank','noopener');
    UI.toast('Descarga directa abierta en otra pestaña','warn');
  }
  btn.textContent=old; btn.disabled=false;
}