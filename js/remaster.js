'use strict';
/* ---------- ESTADO ---------- */
const Remaster={
  o:{depth:16,sr:'source',rate:1,preamp:0,useEq:true,useComp:true,threshold:-6,ratio:8,norm:'none',target:-14,fadeIn:0,fadeOut:0,meta:true,withLrc:false},
  busy:false,last:null,prevSrc:null,prevCtx:null
};
/* ---------- INIT ---------- */
Remaster.init=function(){
  const o=Remaster.o;
  const bind=(id,key,fn)=>{ const el=$(id); if(!el) return; el.oninput=el.onchange=()=>{ o[key]=el.type==='checkbox'?el.checked:(el.type==='range'?+el.value:el.value); if(fn) fn(); Remaster.sync(); }; };
  bind('rmDepth','depth'); bind('rmSr','sr');
  bind('rmRate','rate'); bind('rmPre','preamp');
  bind('rmEq','useEq'); bind('rmComp','useComp');
  bind('rmThresh','threshold'); bind('rmRatio','ratio');
  bind('rmNorm','norm',()=>{ $('rmTargetWrap').classList.toggle('hidden',o.norm!=='loud'); });
  bind('rmTarget','target'); bind('rmFadeIn','fadeIn'); bind('rmFadeOut','fadeOut');
  bind('rmMeta','meta'); bind('rmLrc','withLrc');
  $('rmLive').onclick=()=>{ o.rate=Deck.rate||1; o.useEq=true; Remaster.push(); UI.toast('Ajustes traídos del deck en vivo','ok'); };
  $('rmReset').onclick=()=>{ Object.assign(o,{depth:16,sr:'source',rate:1,preamp:0,useEq:true,useComp:true,threshold:-6,ratio:8,norm:'none',target:-14,fadeIn:0,fadeOut:0,meta:true,withLrc:false}); Remaster.push(); UI.toast('Remaster reseteado','ok'); };
  $('rmRender').onclick=Remaster.run;
  $('rmDown').onclick=()=>{ if(Remaster.last) downloadBlob(Remaster.last.blob,Remaster.last.name); };
  $('rmPrev').onclick=Remaster.preview;
  Remaster.push();
};
Remaster.push=function(){
  const o=Remaster.o;
  $('rmDepth').value=o.depth; $('rmSr').value=o.sr;
  $('rmRate').value=o.rate; $('rmRateVal').textContent=o.rate.toFixed(2)+'×';
  $('rmPre').value=o.preamp; $('rmPreVal').textContent=(o.preamp>0?'+':'')+o.preamp.toFixed(1)+' dB';
  $('rmEq').checked=o.useEq; $('rmComp').checked=o.useComp;
  $('rmThresh').value=o.threshold; $('rmThreshVal').textContent=o.threshold+' dB';
  $('rmRatio').value=o.ratio; $('rmRatioVal').textContent=o.ratio+':1';
  $('rmNorm').value=o.norm; $('rmTarget').value=o.target; $('rmTargetVal').textContent=o.target+' LUFS';
  $('rmTargetWrap').classList.toggle('hidden',o.norm!=='loud');
  $('rmFadeIn').value=o.fadeIn; $('rmFadeInVal').textContent=o.fadeIn.toFixed(1)+' s';
  $('rmFadeOut').value=o.fadeOut; $('rmFadeOutVal').textContent=o.fadeOut.toFixed(1)+' s';
  $('rmMeta').checked=o.meta; $('rmLrc').checked=o.withLrc;
  const t=Deck.track;
  $('rmSrc').textContent=t?(t.title+' — '+(t.artist||'s/a')):'ninguna pista cargada';
  $('rmDur').textContent=t?fmtTime(Deck.duration()||0):'—';
};
Remaster.sync=function(){
  const o=Remaster.o;
  $('rmRateVal').textContent=(+o.rate).toFixed(2)+'×';
  $('rmPreVal').textContent=(o.preamp>0?'+':'')+(+o.preamp).toFixed(1)+' dB';
  $('rmThreshVal').textContent=o.threshold+' dB';
  $('rmRatioVal').textContent=o.ratio+':1';
  $('rmTargetVal').textContent=o.target+' LUFS';
  $('rmFadeInVal').textContent=(+o.fadeIn).toFixed(1)+' s';
  $('rmFadeOutVal').textContent=(+o.fadeOut).toFixed(1)+' s';
};
Remaster.log=function(msg,kind){
  const box=$('rmLog');
  const line=document.createElement('div');
  line.className='rm-line'+(kind?' '+kind:'');
  line.textContent=msg;
  box.appendChild(line); box.scrollTop=box.scrollHeight;
};
/* ---------- FUENTE ---------- */
Remaster.source=async function(){
  const t=Deck.track;
  if(!t) throw new Error('Cargá una pista primero');
  if(Deck.isLive()) throw new Error('Una radio en vivo no se puede exportar');
  const live=Deck.getBuffer();
  if(live) return live;
  if(t.type==='local'){
    const blob=Features.localBlobs.get(t.id)||await IDB.get(t.id);
    if(!blob) throw new Error('El audio local no está en este dispositivo');
    return await Deck.decodeBlob(blob);
  }
  if(t.url){
    Remaster.log('Descargando fuente remota para poder procesarla…');
    const ctl=new AbortController(); const to=setTimeout(()=>ctl.abort(),90000);
    const r=await fetch(t.url,{signal:ctl.signal}); clearTimeout(to);
    if(!r.ok) throw new Error('HTTP '+r.status+' al descargar la fuente');
    return await Deck.decodeBlob(await r.blob());
  }
  throw new Error('Esta entrada no tiene audio asociado');
};
/* ---------- CADENA OFFLINE ---------- */
Remaster.chain=async function(buf,o){
  const sr=o.sr==='source'?buf.sampleRate:+o.sr;
  const len=Math.max(1,Math.ceil(buf.duration/o.rate*sr));
  const ctx=new OfflineAudioContext(buf.numberOfChannels,len,sr);
  const src=ctx.createBufferSource(); src.buffer=buf; src.playbackRate.value=o.rate;
  let node=ctx.createGain(); node.gain.value=Math.pow(10,o.preamp/20);
  src.connect(node);
  if(o.useEq){
    CFG.EQ_FREQS.forEach((f,i)=>{
      const b=ctx.createBiquadFilter();
      b.type=i===0?'lowshelf':(i===CFG.EQ_FREQS.length-1?'highshelf':'peaking');
      b.frequency.value=f; b.Q.value=1.1; b.gain.value=clamp(eqGains[i]||0,CFG.EQ_MIN,CFG.EQ_MAX);
      node.connect(b); node=b;
    });
  }
  if(o.useComp){
    const c=ctx.createDynamicsCompressor();
    c.threshold.value=o.threshold; c.ratio.value=o.ratio; c.attack.value=.003; c.release.value=.2;
    node.connect(c); node=c;
  }
  node.connect(ctx.destination);
  src.start(0);
  return await ctx.startRendering();
};
/* ---------- MEDICIÓN ---------- */
Remaster.peak=function(buf){
  let p=0;
  for(let c=0;c<buf.numberOfChannels;c++){ const d=buf.getChannelData(c); for(let i=0;i<d.length;i++){ const a=Math.abs(d[i]); if(a>p) p=a; } }
  return p;
};
Remaster.kWeight=async function(buf){
  const ctx=new OfflineAudioContext(buf.numberOfChannels,buf.length,buf.sampleRate);
  const src=ctx.createBufferSource(); src.buffer=buf;
  const hs=ctx.createBiquadFilter(); hs.type='highshelf'; hs.frequency.value=1500; hs.gain.value=4;
  const hp=ctx.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=38; hp.Q.value=.5;
  src.connect(hs); hs.connect(hp); hp.connect(ctx.destination); src.start(0);
  return await ctx.startRendering();
};
Remaster.loudness=function(buf){
  const sr=buf.sampleRate, win=Math.round(.4*sr), hop=Math.round(.1*sr), ch=buf.numberOfChannels;
  const data=[]; for(let c=0;c<ch;c++) data.push(buf.getChannelData(c));
  const blocks=[];
  for(let s=0;s+win<=buf.length;s+=hop){
    let sum=0;
    for(let c=0;c<ch;c++){ let acc=0; const d=data[c]; for(let i=s;i<s+win;i++) acc+=d[i]*d[i]; sum+=acc/win; }
    if(sum>0) blocks.push(sum);
  }
  if(!blocks.length) return -70;
  const abs=blocks.filter(b=>-0.691+10*Math.log10(b)>-70);
  if(!abs.length) return -70;
  const meanAbs=abs.reduce((a,b)=>a+b,0)/abs.length;
  const relThr=-0.691+10*Math.log10(meanAbs)-10;
  const gated=abs.filter(b=>-0.691+10*Math.log10(b)>relThr);
  const mean=(gated.length?gated:abs).reduce((a,b)=>a+b,0)/((gated.length?gated:abs).length);
  return -0.691+10*Math.log10(mean);
};
/* ---------- GANANCIA / FADES ---------- */
Remaster.apply=function(buf,gain,fadeIn,fadeOut){
  const sr=buf.sampleRate, n=buf.length;
  const fi=Math.min(Math.round(fadeIn*sr),Math.floor(n/2));
  const fo=Math.min(Math.round(fadeOut*sr),Math.floor(n/2));
  for(let c=0;c<buf.numberOfChannels;c++){
    const d=buf.getChannelData(c);
    for(let i=0;i<n;i++){
      let g=gain;
      if(fi&&i<fi) g*=.5-.5*Math.cos(Math.PI*i/fi);
      if(fo&&i>n-fo) g*=.5-.5*Math.cos(Math.PI*(n-i)/fo);
      d[i]=clamp(d[i]*g,-1,1);
    }
  }
};
/* ---------- WAV ---------- */
Remaster.wav=function(buf,depth,info){
  const ch=buf.numberOfChannels,n=buf.length,sr=buf.sampleRate,bp=depth/8;
  const dataLen=n*ch*bp;
  const infos=[];
  if(info){
    const push=(id,txt)=>{ if(!txt) return; const bytes=[]; for(const c of String(txt)){ const cp=c.codePointAt(0); bytes.push(cp<256?cp:63); } bytes.push(0); if(bytes.length%2) bytes.push(0); infos.push({id,bytes}); };
    push('INAM',info.title); push('IART',info.artist); push('IPRD',info.album);
    push('ISFT','EchoDeck '+(window.APP_VER||'')); push('ICMT',info.comment);
  }
  const listLen=infos.length?4+infos.reduce((a,x)=>a+8+x.bytes.length,0):0;
  const total=4+24+(listLen?8+listLen:0)+8+dataLen;
  const ab=new ArrayBuffer(8+total), v=new DataView(ab);
  let p=0;
  const str=s=>{ for(let i=0;i<s.length;i++) v.setUint8(p++,s.charCodeAt(i)); };
  const u32=x=>{ v.setUint32(p,x,true); p+=4; };
  const u16=x=>{ v.setUint16(p,x,true); p+=2; };
  str('RIFF'); u32(total); str('WAVE');
  str('fmt '); u32(16); u16(1); u16(ch); u32(sr); u32(sr*ch*bp); u16(ch*bp); u16(depth);
  if(listLen){ str('LIST'); u32(listLen); str('INFO'); infos.forEach(x=>{ str(x.id); u32(x.bytes.length); x.bytes.forEach(b=>v.setUint8(p++,b)); }); }
  str('data'); u32(dataLen);
  const chans=[]; for(let c=0;c<ch;c++) chans.push(buf.getChannelData(c));
  if(depth===16){
    for(let i=0;i<n;i++) for(let c=0;c<ch;c++){ const s=clamp(chans[c][i],-1,1); v.setInt16(p,s<0?s*0x8000:s*0x7FFF,true); p+=2; }
  }else{
    for(let i=0;i<n;i++) for(let c=0;c<ch;c++){
      const s=clamp(chans[c][i],-1,1);
      let x=Math.round(s<0?s*0x800000:s*0x7FFFFF);
      if(x<0) x+=0x1000000;
      v.setUint8(p++,x&255); v.setUint8(p++,(x>>8)&255); v.setUint8(p++,(x>>16)&255);
    }
  }
  return new Blob([ab],{type:'audio/wav'});
};
/* ---------- PIPELINE ---------- */
Remaster.run=async function(){
  if(Remaster.busy) return;
  Remaster.busy=true;
  const btn=$('rmRender'); btn.disabled=true; btn.textContent='⏳ Procesando…';
  $('rmBar').classList.remove('hidden');
  $('rmResult').classList.add('hidden');
  $('rmLog').innerHTML='';
  Remaster.stopPreview();
  const o=Object.assign({},Remaster.o);
  try{
    Remaster.log('Preparando fuente…');
    const src=await Remaster.source();
    Remaster.log('Fuente: '+src.numberOfChannels+' ch · '+src.sampleRate+' Hz · '+fmtTime(src.duration));
    Remaster.log('Renderizando cadena (rate '+o.rate.toFixed(2)+'× · EQ '+(o.useEq?'on':'off')+' · comp '+(o.useComp?'on':'off')+')…');
    let out=await Remaster.chain(src,o);
    const peak0=Remaster.peak(out);
    Remaster.log('Pico tras cadena: '+(20*Math.log10(peak0||1e-9)).toFixed(2)+' dBFS');
    let gain=1;
    if(o.norm==='peak'){
      const target=Math.pow(10,-1/20);
      gain=peak0>0?target/peak0:1;
      Remaster.log('Normalizando a −1 dBFS · ganancia '+(20*Math.log10(gain)).toFixed(2)+' dB');
    }else if(o.norm==='loud'){
      Remaster.log('Midiendo loudness (K-weighting, bloques 400 ms con gating)…');
      const lufs=Remaster.loudness(await Remaster.kWeight(out));
      gain=Math.pow(10,(o.target-lufs)/20);
      Remaster.log('Loudness medido: '+lufs.toFixed(2)+' LUFS (aprox.) · objetivo '+o.target+' LUFS');
      if(peak0*gain>0.999){ gain=0.999/peak0; Remaster.log('Techo de pico alcanzado: ganancia limitada a '+(20*Math.log10(gain)).toFixed(2)+' dB para no clipear','warn'); }
      else Remaster.log('Ganancia aplicada '+(20*Math.log10(gain)).toFixed(2)+' dB');
    }
    Remaster.apply(out,gain,o.fadeIn,o.fadeOut);
    const peak1=Remaster.peak(out);
    const lufs1=Remaster.loudness(await Remaster.kWeight(out));
    const t=Deck.track||{title:'remaster',artist:''};
    const info=o.meta?{title:t.title,artist:t.artist,album:t.album||'',comment:(t.origin?'Fuente: '+t.origin+' · ':'')+(t.license||'')}:null;
    Remaster.log('Codificando WAV '+o.depth+'-bit…');
    const blob=Remaster.wav(out,o.depth,info);
    const name=safeName((t.artist?t.artist+' - ':'')+t.title)+' (EchoDeck Remaster).wav';
    Remaster.last={blob,name,buf:out};
    Remaster.log('Listo: '+fmtBytes(blob.size)+' · '+fmtTime(out.duration)+' · '+out.sampleRate+' Hz','ok');
    $('rmStats').innerHTML=
      stat('Formato','WAV '+o.depth+'-bit PCM')+stat('Sample rate',out.sampleRate+' Hz')+
      stat('Canales',out.numberOfChannels===1?'Mono':'Estéreo')+stat('Duración',fmtTime(out.duration))+
      stat('Pico final',(20*Math.log10(peak1||1e-9)).toFixed(2)+' dBFS')+stat('Loudness',lufs1.toFixed(2)+' LUFS')+
      stat('Tamaño',fmtBytes(blob.size))+stat('EQ',o.useEq?'aplicado':'plano');
    $('rmResult').classList.remove('hidden');
    if(o.withLrc&&LRC.lines.some(l=>l.t!=null)){
      downloadText(buildLRC(LRC.meta,LRC.lines),safeName((LRC.meta.ar?LRC.meta.ar+' - ':'')+(LRC.meta.ti||'letra'))+'.lrc');
      Remaster.log('Letra .lrc exportada junto al audio','ok');
    }
    downloadBlob(blob,name);
    UI.toast('Remaster exportado: '+fmtBytes(blob.size),'ok');
  }catch(e){
    Remaster.log('⚠️ '+e.message,'err');
    UI.toast('Remaster: '+e.message,'err');
  }
  $('rmBar').classList.add('hidden');
  btn.disabled=false; btn.textContent='🎚 Renderizar y exportar';
  Remaster.busy=false;
  function stat(k,v){ return '<div class="rm-stat"><span>'+esc(k)+'</span><b>'+esc(v)+'</b></div>'; }
};
/* ---------- PREESCUCHA ---------- */
Remaster.preview=function(){
  if(!Remaster.last){ UI.toast('Renderizá primero','warn'); return; }
  if(Remaster.prevSrc){ Remaster.stopPreview(); return; }
  const ctx=Deck.context();
  if(ctx.state==='suspended') ctx.resume();
  const s=ctx.createBufferSource(); s.buffer=Remaster.last.buf;
  const g=ctx.createGain(); g.gain.value=.9;
  s.connect(g); g.connect(ctx.destination);
  s.onended=()=>Remaster.stopPreview();
  s.start(0);
  Remaster.prevSrc=s;
  $('rmPrev').textContent='⏹ Detener';
  $('rmPrev').classList.add('on');
};
Remaster.stopPreview=function(){
  if(Remaster.prevSrc){ const s=Remaster.prevSrc; Remaster.prevSrc=null; s.onended=null; try{s.stop();}catch{} }
  const b=$('rmPrev'); if(b){ b.textContent='▶ Preescuchar'; b.classList.remove('on'); }
};