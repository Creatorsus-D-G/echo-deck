'use strict';
/* ---------- MOTOR WEB AUDIO ---------- */
window.Deck=(function(){
  let ctx=null,master=null,eqIn=null,filters=[],comp=null,analyser=null;
  let hp=null,lp=null,notch=null,gate=null,envAna=null,envBuf=null,testBuf=null;
  let src=null,buffer=null,playing=false,offset=0,startedAt=0,wallStart=0;
  let rate=1,volume=.8,muted=false,loopAB=null,track=null,levels=null,wave=null;
  let onChange=null,onEnded=null,onError=null;
  let streamMode=false,activeEl=null,analyzable=true;
  let elW=null,elP=null,elWsrc=null;

  function init(){
    if(ctx) return;
    ctx=new (window.AudioContext||window.webkitAudioContext)();
    eqIn=ctx.createGain();
    hp=ctx.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=10; hp.Q.value=.7;
    lp=ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=Math.min(20000,ctx.sampleRate/2); lp.Q.value=.7;
    notch=ctx.createBiquadFilter(); notch.type='peaking'; notch.frequency.value=1000; notch.Q.value=1; notch.gain.value=0;
    gate=ctx.createGain(); gate.gain.value=1;
    envAna=ctx.createAnalyser(); envAna.fftSize=1024; envAna.smoothingTimeConstant=0;
    envBuf=new Float32Array(envAna.fftSize);
    filters=CFG.EQ_FREQS.map((f,i)=>{
      const b=ctx.createBiquadFilter();
      b.type=i===0?'lowshelf':(i===CFG.EQ_FREQS.length-1?'highshelf':'peaking');
      b.frequency.value=f; b.Q.value=1.1; b.gain.value=0; return b;
    });
    comp=ctx.createDynamicsCompressor();
    comp.threshold.value=-6; comp.ratio.value=8; comp.attack.value=.003; comp.release.value=.2;
    analyser=ctx.createAnalyser(); analyser.fftSize=512; analyser.smoothingTimeConstant=.8;
    master=ctx.createGain(); master.gain.value=muted?0:volume;
    testBuf=new Float32Array(analyser.fftSize);
    eqIn.connect(hp); hp.connect(lp); lp.connect(notch);
    notch.connect(envAna); notch.connect(gate);
    let n=gate;
    filters.forEach(b=>{ n.connect(b); n=b; });
    n.connect(comp);
    comp.connect(analyser); analyser.connect(master); master.connect(ctx.destination);
    levels=new Uint8Array(analyser.frequencyBinCount);
    wave=new Uint8Array(analyser.fftSize);
    ctx.onstatechange=()=>{ if(ctx.state==='running'&&playing&&!streamMode){ offset=position(); startedAt=ctx.currentTime; wallStart=performance.now(); } emit(); };
    elW=new Audio(); elW.crossOrigin='anonymous'; elW.preload='auto';
    elP=new Audio(); elP.preload='auto'; elP.volume=muted?0:volume;
    elWsrc=ctx.createMediaElementSource(elW); elWsrc.connect(eqIn);
    const ended=el=>()=>{ if(activeEl===el){ playing=false; emit(); if(onEnded) onEnded(); } };
    const errored=el=>()=>{ if(activeEl===el&&playing){ playing=false; emit(); if(onError) onError('El stream se cortó'); } };
    const meta=el=>()=>{ if(activeEl===el) emit(); };
    [elW,elP].forEach(el=>{
      el.addEventListener('ended',ended(el));
      el.addEventListener('error',errored(el));
      ['loadedmetadata','durationchange','canplay','playing','waiting'].forEach(ev=>el.addEventListener(ev,meta(el)));
    });
  }
  function emit(){ if(onChange) onChange(); }
  function stopSrc(){ if(src){ src.onended=null; try{src.stop();}catch{} try{src.disconnect();}catch{} src=null; } }
  function haltStreams(){ [elW,elP].forEach(e=>{ if(e){ try{e.pause();}catch{} } }); }
  function startSrc(){
    stopSrc(); haltStreams();
    src=ctx.createBufferSource(); src.buffer=buffer; src.playbackRate.value=rate;
    src.connect(eqIn);
    src.onended=()=>{ playing=false; offset=0; emit(); if(onEnded) onEnded(); };
    offset=clamp(offset,0,Math.max(0,buffer.duration-.02));
    src.start(0,offset);
    startedAt=ctx.currentTime; wallStart=performance.now(); playing=true; emit();
  }
  function tryEl(el,url,ms){
    return new Promise(res=>{
      let done=false;
      const clean=()=>{ el.removeEventListener('loadeddata',ok); el.removeEventListener('canplay',ok); el.removeEventListener('error',bad); clearTimeout(t); };
      const ok=()=>{ if(done) return; done=true; clean(); res(true); };
      const bad=()=>{ if(done) return; done=true; clean(); res(false); };
      const t=setTimeout(bad,ms);
      el.addEventListener('loadeddata',ok); el.addEventListener('canplay',ok); el.addEventListener('error',bad);
      try{ el.src=url; el.load(); }catch{ bad(); }
    });
  }
  function position(){
    if(streamMode) return activeEl?(activeEl.currentTime||0):0;
    if(!buffer) return 0;
    if(!playing) return clamp(offset,0,buffer.duration);
    const el=ctx.state==='running'?(ctx.currentTime-startedAt):((performance.now()-wallStart)/1000);
    return clamp(offset+el*rate,0,buffer.duration);
  }
  function duration(){
    if(streamMode){ const d=activeEl?activeEl.duration:0; return isFinite(d)&&d>0?d:0; }
    return buffer?buffer.duration:0;
  }
  function isLive(){ return streamMode&&(!activeEl||!isFinite(activeEl.duration)||activeEl.duration===0); }
  function rmsOf(ana,arr){
    ana.getFloatTimeDomainData(arr);
    let s=0; for(let i=0;i<arr.length;i++) s+=arr[i]*arr[i];
    return Math.sqrt(s/arr.length);
  }
  function dbOf(v){ return v>1e-7?20*Math.log10(v):-120; }
  function makeDemo(variant){
    const sr=ctx.sampleRate,dur=12,n=sr*dur,buf=ctx.createBuffer(1,n,sr),d=buf.getChannelData(0);
    const chords=[[220,277.18,329.63],[196,246.94,293.66],[110,164.81,220]][variant]||[220,277.18,329.63];
    const arps=[[440,554.37,659.25,880],[392,493.88,587.33,784],[220,329.63,440,523.25]][variant]||[440,554.37,659.25,880];
    const beat=variant===2?.75:.5,step=variant===2?.375:.25;
    for(let i=0;i<n;i++){
      const t=i/sr; let v=0;
      const padEnv=(variant===2?.2:.14)*(0.6+0.4*Math.sin(t*0.5));
      chords.forEach(f=>{ v+=padEnv*Math.sin(2*Math.PI*f*t); if(variant===2) v+=.05*Math.sin(2*Math.PI*f*2.003*t); });
      if(variant!==2||t>4){ const st=Math.floor(t/step)%arps.length,at=(t%step)/step; v+=0.2*Math.exp(-3*at)*Math.sin(2*Math.PI*arps[st]*t); }
      if(variant!==2){
        const kt=t%beat; v+=0.5*Math.exp(-18*kt)*Math.sin(2*Math.PI*(60+40*Math.exp(-30*kt))*kt);
        const ht=(t+beat/2)%beat; if(ht<0.05) v+=0.08*(Math.random()*2-1)*Math.exp(-60*ht);
      }
      d[i]=clamp(v,-1,1)*0.9;
    }
    return buf;
  }
  return {
    init,
    set onChange(f){onChange=f;}, set onEnded(f){onEnded=f;}, set onError(f){onError=f;},
    get track(){return track;}, get playing(){return playing;}, get muted(){return muted;},
    get volume(){return volume;}, get rate(){return rate;}, get loopAB(){return loopAB;},
    get streamMode(){return streamMode;}, get analyzable(){return !streamMode||analyzable;},
    get state(){return ctx?ctx.state:'sin contexto';},
    duration, position, isLive,
    getBuffer(){ return buffer; },
    context(){ init(); return ctx; },
    newBuffer(ch,len,sr){ init(); return ctx.createBuffer(ch,Math.max(1,len),sr); },
    setCleanup(hz,lz,hum,q){
      init();
      const t=ctx.currentTime, nyq=Math.min(20000,ctx.sampleRate/2);
      hp.frequency.setTargetAtTime(clamp(hz||10,10,2000),t,.05);
      lp.frequency.setTargetAtTime(clamp(lz||nyq,2000,nyq),t,.05);
      if(hum>0){
        if(notch.type!=='notch'){ notch.type='notch'; notch.gain.value=0; }
        notch.frequency.setTargetAtTime(clamp(hum,20,200),t,.03);
        notch.Q.setTargetAtTime(clamp(q||12,1,30),t,.03);
      }else if(notch.type!=='peaking'){
        notch.type='peaking'; notch.frequency.value=1000; notch.Q.value=1; notch.gain.value=0;
      }
    },
    setGate(g){ init(); gate.gain.setTargetAtTime(clamp(g,0,1),ctx.currentTime,.012); },
    envelope(){ init(); return rmsOf(envAna,envBuf); },
    async decodeBlob(blob){ init(); return await ctx.decodeAudioData(await blob.arrayBuffer()); },
    loadDemo(t){ init(); stopSrc(); haltStreams(); streamMode=false; activeEl=null; playing=false; track=t; buffer=makeDemo(t.variant||0); offset=0; emit(); },
    async loadBlob(blob,t){
      init(); stopSrc(); haltStreams(); streamMode=false; activeEl=null; playing=false;
      buffer=await ctx.decodeAudioData(await blob.arrayBuffer());
      track=t; offset=0; emit();
    },
    async loadStream(url,t){
      init(); stopSrc(); haltStreams(); playing=false;
      streamMode=true; track=t; buffer=null; offset=0; activeEl=null; analyzable=false;
      if(await tryEl(elW,url,CFG.STREAM_TIMEOUT)){ activeEl=elW; analyzable=true; }
      else if(await tryEl(elP,url,CFG.STREAM_TIMEOUT)){ activeEl=elP; analyzable=false; elP.volume=muted?0:volume; }
      else { streamMode=false; track=null; emit(); throw new Error('No se pudo abrir el stream (CORS o formato)'); }
      activeEl.playbackRate=rate; emit();
    },
    async probe(blob){ init(); const b=await ctx.decodeAudioData(await blob.arrayBuffer()); return b.duration; },
    async play(){
      init();
      try{ if(ctx.state!=='running') await ctx.resume(); }catch(e){}
      if(streamMode){ if(!activeEl) return; const p=activeEl.play(); if(p&&p.catch) p.catch(()=>{ if(onError) onError('El navegador bloqueó la reproducción'); }); playing=true; emit(); return; }
      if(buffer&&!playing) startSrc();
    },
    pause(){
      if(!playing) return;
      if(streamMode){ if(activeEl) activeEl.pause(); playing=false; emit(); return; }
      offset=position(); stopSrc(); playing=false; emit();
    },
    toggle(){ playing?this.pause():this.play(); },
    seek(t){
      if(streamMode){ if(!activeEl||isLive()) return; activeEl.currentTime=clamp(t,0,duration()); emit(); return; }
      if(!buffer) return; offset=clamp(t,0,buffer.duration); if(playing) startSrc(); else emit();
    },
    setRate(r){
      if(playing&&!streamMode){ offset=position(); startedAt=ctx.currentTime; wallStart=performance.now(); }
      rate=r;
      if(streamMode){ if(activeEl) activeEl.playbackRate=r; }
      else if(src) src.playbackRate.value=r;
      emit();
    },
    setVolume(v){ volume=v; if(master&&!muted) master.gain.setTargetAtTime(v,ctx.currentTime,.05); if(elP) elP.volume=muted?0:v; emit(); },
    setMuted(m){ muted=m; if(master) master.gain.setTargetAtTime(m?0:volume,ctx.currentTime,.05); if(elP) elP.volume=m?0:volume; emit(); },
    setEQ(gains){ init(); gains.forEach((g,i)=>{ if(filters[i]) filters[i].gain.setTargetAtTime(clamp(g,CFG.EQ_MIN,CFG.EQ_MAX),ctx.currentTime,.05); }); },
    setLoop(a,b){ loopAB=(a==null||b==null||b<=a)?null:{a,b}; emit(); },
    checkLoop(){ if(loopAB&&playing&&!isLive()&&position()>=loopAB.b) this.seek(loopAB.a); },
    setFFT(size){ init(); analyser.fftSize=size; levels=new Uint8Array(analyser.frequencyBinCount); wave=new Uint8Array(analyser.fftSize); testBuf=new Float32Array(analyser.fftSize); },
    setSmooth(v){ init(); analyser.smoothingTimeConstant=v; },
    levels(){ if(!analyser||!this.analyzable) return null; analyser.getByteFrequencyData(levels); return levels; },
    waveform(){ if(!analyser||!this.analyzable) return null; analyser.getByteTimeDomainData(wave); return wave; },
    /* ---------- TEST DE SEÑAL ---------- */
    async selfTest(){
      init();
      try{ if(ctx.state!=='running') await ctx.resume(); }catch(e){}
      if(!testBuf||testBuf.length!==analyser.fftSize) testBuf=new Float32Array(analyser.fftSize);
      const osc=ctx.createOscillator(),g=ctx.createGain();
      osc.type='sine'; osc.frequency.value=440;
      osc.connect(g); g.connect(eqIn);
      const t=ctx.currentTime+.03;
      g.gain.setValueAtTime(0,t);
      g.gain.linearRampToValueAtTime(.25,t+.03);
      g.gain.setValueAtTime(.25,t+1.05);
      g.gain.linearRampToValueAtTime(0,t+1.15);
      osc.start(t); osc.stop(t+1.2);
      let pre=-120,post=-120;
      const waits=[200,150,150,150];
      for(const ms of waits){
        await new Promise(r=>setTimeout(r,ms));
        pre=Math.max(pre,dbOf(rmsOf(envAna,envBuf)));
        post=Math.max(post,dbOf(rmsOf(analyser,testBuf)));
      }
      await new Promise(r=>setTimeout(r,620));
      try{ osc.disconnect(); g.disconnect(); }catch(e){}
      return {
        state:ctx.state, pre, post,
        hp:Math.round(hp.frequency.value), lp:Math.round(lp.frequency.value),
        notchType:notch.type, notchHz:Math.round(notch.frequency.value), notchQ:+notch.Q.value.toFixed(2),
        gate:+gate.gain.value.toFixed(3), master:+master.gain.value.toFixed(3), muted,
        sr:ctx.sampleRate
      };
    }
  };
})();