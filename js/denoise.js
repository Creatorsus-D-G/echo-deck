'use strict';
/* ---------- REDUCCIÓN DE RUIDO ---------- */
const Denoise={
  o:{mode:'off',amount:50,threshold:-52,range:24,hp:90,lp:16000,hum:0,attack:5,release:140,method:'gate',over:2.2,floor:8},
  gr:0,env:0,on:false,profile:null,_g:1,testing:false
};
Denoise.PRESETS={
  off:{threshold:-90,range:0,hp:10,lp:20000,hum:0,attack:5,release:140,over:1.2,floor:20},
  light:{threshold:-62,range:12,hp:40,lp:18000,hum:0,attack:6,release:180,over:1.3,floor:15},
  medium:{threshold:-52,range:24,hp:70,lp:15000,hum:50,attack:5,release:140,over:2.2,floor:8},
  strong:{threshold:-44,range:40,hp:100,lp:12000,hum:50,attack:3,release:110,over:3.4,floor:4}
};
/* ---------- INIT ---------- */
Denoise.init=function(){
  const st=loadState();
  if(st.denoise) Object.assign(Denoise.o,st.denoise);
  const bind=(id,key,num)=>{ const el=$(id); if(!el) return;
    el.oninput=el.onchange=()=>{
      Denoise.o[key]=num?+el.value:el.value;
      if(['amount','threshold','range','hp','lp','hum'].includes(key)) Denoise.o.mode='manual';
      Denoise.apply(); Denoise.push(); Denoise.persist();
    }; };
  bind('dnAmount','amount',true); bind('dnThresh','threshold',true); bind('dnRange','range',true);
  bind('dnHp','hp',true); bind('dnLp','lp',true); bind('dnAttack','attack',true); bind('dnRelease','release',true);
  bind('dnOver','over',true); bind('dnFloor','floor',true);
  $('dnHum').onchange=e=>{ Denoise.o.hum=+e.target.value; Denoise.o.mode='manual'; Denoise.apply(); Denoise.push(); Denoise.persist(); };
  $('dnMethod').onchange=e=>{ Denoise.o.method=e.target.value; Denoise.push(); Denoise.persist(); };
  $('dnMode').onchange=e=>Denoise.preset(e.target.value);
  $('dnModeQuick').onchange=e=>Denoise.preset(e.target.value);
  $('dnAmountQuick').oninput=e=>{ Denoise.o.amount=+e.target.value; Denoise.preset('manual',true); };
  $('dnReset').onclick=()=>Denoise.preset('off');
  $('dnBypass').onclick=()=>Denoise.preset(Denoise.o.mode==='off'?'medium':'off');
  Denoise.testUI();
  Denoise.preset(Denoise.o.mode,true);
};
Denoise.persist=function(){ saveState({denoise:Denoise.o}); };
Denoise.settings=function(){ return Object.assign({},Denoise.o); };
/* ---------- PRESET ---------- */
Denoise.preset=function(mode,silent){
  const o=Denoise.o; o.mode=mode;
  if(mode==='manual'){
    const k=clamp(o.amount,0,100)/100;
    o.range=Math.round(6+k*54);
    o.threshold=Math.round(-72+k*34);
    o.hp=Math.round(20+k*160);
    o.lp=Math.round(20000-k*9000);
    o.over=+(1+k*3).toFixed(1);
    o.floor=Math.round(22-k*19);
  }else Object.assign(o,Denoise.PRESETS[mode]||Denoise.PRESETS.off);
  Denoise.apply(); Denoise.push(); Denoise.persist();
  if(!silent) UI.toast('Ruido: '+({off:'sin reducción (como está)',light:'suave',medium:'medio',strong:'fuerte',manual:'manual '+o.amount+'%'}[mode]||mode),'ok');
};
/* ---------- EN VIVO ---------- */
Denoise.gate=function(g){
  if(Math.abs(g-Denoise._g)<0.002) return;
  Denoise._g=g; Deck.setGate(g);
};
Denoise.apply=function(){
  const o=Denoise.o;
  Denoise.on=o.mode!=='off';
  Deck.setCleanup(Denoise.on?o.hp:10,Denoise.on?o.lp:20000,Denoise.on?o.hum:0);
  if(!Denoise.on){ Denoise.gr=0; Denoise.gate(1); }
};
Denoise.tick=function(dt){
  if(!Denoise.on){ Denoise.gr=0; Denoise.env=0; return; }
  if(!Deck.playing||!Deck.analyzable){ Denoise.gr=0; Denoise.env=0; Denoise.gate(1); return; }
  const o=Denoise.o, rms=Deck.envelope();
  Denoise.env=rms;
  const db=rms>1e-7?20*Math.log10(rms):-120;
  const below=db<o.threshold;
  const target=below?-o.range:0;
  const k=1-Math.exp(-Math.max(1,dt)/Math.max(1,below?o.release:o.attack));
  Denoise.gr+=(target-Denoise.gr)*k;
  Denoise.gate(Math.pow(10,Denoise.gr/20));
};
/* ---------- FILTROS OFFLINE ---------- */
Denoise.filters=function(ctx,o){
  const nyq=Math.min(20000,ctx.sampleRate/2);
  const hp=ctx.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=clamp(o.hp,10,2000); hp.Q.value=.7;
  const lp=ctx.createBiquadFilter(); lp.type='lowpass'; lp.frequency.value=clamp(o.lp,2000,nyq); lp.Q.value=.7;
  const list=[hp,lp];
  if(o.hum>0){ const n=ctx.createBiquadFilter(); n.type='notch'; n.frequency.value=clamp(o.hum,20,200); n.Q.value=12; list.push(n); }
  return list;
};
/* ---------- PUERTA OFFLINE ---------- */
Denoise.gateOffline=function(buf,o){
  if(o.mode==='off'||o.range<=0) return 0;
  const sr=buf.sampleRate,ch=buf.numberOfChannels,n=buf.length;
  const atk=Math.exp(-1/(Math.max(1,o.attack)/1000*sr));
  const rel=Math.exp(-1/(Math.max(1,o.release)/1000*sr));
  const thr=Math.pow(10,o.threshold/20),floor=Math.pow(10,-o.range/20);
  const data=[]; for(let c=0;c<ch;c++) data.push(buf.getChannelData(c));
  let env=0,g=1,hit=0;
  for(let i=0;i<n;i++){
    let peak=0; for(let c=0;c<ch;c++){ const a=Math.abs(data[c][i]); if(a>peak) peak=a; }
    env=peak>env?atk*env+(1-atk)*peak:rel*env+(1-rel)*peak;
    const target=env<thr?floor:1;
    g=target<g?rel*g+(1-rel)*target:atk*g+(1-atk)*target;
    if(g<0.999) hit++;
    for(let c=0;c<ch;c++) data[c][i]*=g;
  }
  return hit/n;
};
/* ---------- FFT ---------- */
function fft(re,im,inv){
  const n=re.length;
  for(let i=1,j=0;i<n;i++){
    let bit=n>>1;
    for(;j&bit;bit>>=1) j^=bit;
    j^=bit;
    if(i<j){ const tr=re[i]; re[i]=re[j]; re[j]=tr; const ti=im[i]; im[i]=im[j]; im[j]=ti; }
  }
  for(let len=2;len<=n;len<<=1){
    const ang=2*Math.PI/len*(inv?-1:1),wr=Math.cos(ang),wi=Math.sin(ang),half=len>>1;
    for(let i=0;i<n;i+=len){
      let cr=1,ci=0;
      for(let k=0;k<half;k++){
        const ar=re[i+k],ai=im[i+k];
        const br=re[i+k+half]*cr-im[i+k+half]*ci,bi=re[i+k+half]*ci+im[i+k+half]*cr;
        re[i+k]=ar+br; im[i+k]=ai+bi;
        re[i+k+half]=ar-br; im[i+k+half]=ai-bi;
        const ncr=cr*wr-ci*wi; ci=cr*wi+ci*wr; cr=ncr;
      }
    }
  }
  if(inv) for(let i=0;i<n;i++){ re[i]/=n; im[i]/=n; }
}
/* ---------- SUSTRACCIÓN ESPECTRAL ---------- */
Denoise.spectral=async function(buf,o,onProgress){
  const n=buf.length,ch=buf.numberOfChannels,sr=buf.sampleRate;
  if(n>40e6) throw new Error('Pista demasiado larga para el método espectral en este dispositivo: usá Puerta');
  const N=1024,HOP=256,HALF=N/2+1,SUM=1.5;
  const win=new Float32Array(N);
  for(let i=0;i<N;i++) win[i]=Math.sqrt(.5-.5*Math.cos(2*Math.PI*i/N));
  const out=Deck.newBuffer(ch,n,sr);
  const re=new Float32Array(N),im=new Float32Array(N);
  const noise=new Float32Array(HALF),gain=new Float32Array(HALF),sm=new Float32Array(HALF);
  const starts=[];
  for(let s=0;s+N<=n;s+=HOP) starts.push(s);
  if(!starts.length) starts.push(0);
  if(starts[starts.length-1]!==n-N&&n>N) starts.push(n-N);
  const over=clamp(o.over,1,5),floor=clamp(o.floor,1,40)/100;
  let quietCount=0;
  for(let c=0;c<ch;c++){
    const d=buf.getChannelData(c),od=out.getChannelData(c);
    const energy=new Float32Array(starts.length);
    for(let f=0;f<starts.length;f++){
      let e=0; const s=starts[f];
      for(let i=0;i<N;i+=4){ const v=d[s+i]||0; e+=v*v; }
      energy[f]=e;
    }
    const order=Array.from(energy,(e,i)=>[e,i]).sort((a,b)=>a[0]-b[0]);
    quietCount=Math.max(3,Math.floor(starts.length*.1));
    const quiet=order.slice(0,quietCount).map(x=>x[1]);
    noise.fill(0);
    for(const q of quiet){
      re.fill(0); im.fill(0);
      const s=starts[q];
      for(let i=0;i<N;i++) re[i]=(d[s+i]||0)*win[i];
      fft(re,im,false);
      for(let k=0;k<HALF;k++) noise[k]+=Math.hypot(re[k],im[k]);
    }
    for(let k=0;k<HALF;k++) noise[k]/=quiet.length;
    for(let f=0;f<starts.length;f++){
      const s=starts[f];
      re.fill(0); im.fill(0);
      for(let i=0;i<N;i++) re[i]=(d[s+i]||0)*win[i];
      fft(re,im,false);
      for(let k=0;k<HALF;k++){
        const mag=Math.hypot(re[k],im[k]);
        const nm=Math.max(mag-over*noise[k],mag*floor);
        gain[k]=mag>1e-9?nm/mag:0;
      }
      sm[0]=gain[0]; sm[HALF-1]=gain[HALF-1];
      for(let k=1;k<HALF-1;k++) sm[k]=(gain[k-1]+2*gain[k]+gain[k+1])*.25;
      for(let k=0;k<HALF;k++){
        re[k]*=sm[k]; im[k]*=sm[k];
        if(k>0&&k<N-k){ re[N-k]=re[k]; im[N-k]=-im[k]; }
      }
      re[0]=Math.abs(re[0]); im[0]=0;
      re[HALF-1]=Math.abs(re[HALF-1]); im[HALF-1]=0;
      fft(re,im,true);
      for(let i=0;i<N;i++){ const idx=s+i; if(idx<n) od[idx]+=re[i]*win[i]; }
      if((f&127)===0){ if(onProgress) onProgress((c*starts.length+f)/(ch*starts.length)); await new Promise(r=>setTimeout(r,0)); }
    }
    for(let i=0;i<n;i++) od[i]/=SUM;
    const edge=(from,to)=>{
      for(let i=from;i<to;i++){
        let w=0;
        for(let s=Math.max(0,Math.floor((i-N+1)/HOP)*HOP);s<=i&&s+N<=n;s+=HOP){ const j=i-s; if(j>=0&&j<N) w+=win[j]*win[j]; }
        if(w>0.05) od[i]=od[i]*SUM/w; else od[i]=d[i];
      }
    };
    edge(0,Math.min(N,n));
    if(n>N) edge(n-N,n);
  }
  Denoise.profile={frames:starts.length,quiet:quietCount,over,floor};
  if(onProgress) onProgress(1);
  return out;
};
/* ---------- TEST DE SEÑAL ---------- */
Denoise.testUI=function(){
  const view=$('view-denoise');
  if(!view||$('dnTestRow')) return;
  const row=document.createElement('div');
  row.id='dnTestRow'; row.className='dn-test';
  row.innerHTML='<button class="btn small" id="dnTest">🔊 Probar señal</button>'+
    '<span class="dn-test-out" id="dnTestOut">Manda un tono de 440 Hz por toda la cadena y mide el nivel real antes del EQ y en la salida. Si estás reproduciendo algo, el tono se suma un segundo.</span>';
  view.appendChild(row);
  $('dnTest').onclick=Denoise.runTest;
};
Denoise.runTest=async function(){
  if(Denoise.testing) return;
  Denoise.testing=true;
  const btn=$('dnTest'),out=$('dnTestOut');
  btn.disabled=true; btn.textContent='⏳ Midiendo…';
  out.className='dn-test-out';
  out.textContent='Reproduciendo tono de prueba…';
  try{
    const r=await Deck.selfTest();
    const fmt=v=>(v<-119?'−∞':v.toFixed(1))+' dBFS';
    const loss=r.pre-r.post;
    let ok=true,why='',hint='';
    if(r.muted){ ok=false; why='MUTE ACTIVO'; hint='Apagá el mute arriba a la derecha.'; }
    else if(r.master<0.002){ ok=false; why='volumen en 0'; hint='Subí el volumen del deck.'; }
    else if(r.state!=='running'){ ok=false; why='motor '+r.state; hint='Tocá la pantalla una vez para desbloquear el audio y repetí.'; }
    else if(r.post<-70){ ok=false; why='no llega señal a la salida'; hint='Revisá notch y puerta; poné el ruido en "Como está" y repetí.'; }
    else if(loss>30){ ok=false; why='atenuación severa ('+loss.toFixed(0)+' dB)'; hint= r.gate<0.2?'La puerta está cerrada: bajá el umbral o la atenuación.':(r.notchType==='notch'&&r.notchQ<1?'El notch tiene Q demasiado baja y se come la banda.':'Revisá el EQ: alguna banda está recortando de más.'); }
    out.className='dn-test-out '+(ok?'ok':'err');
    out.innerHTML=(ok?'✅ Cadena sana':'⛔ '+why)+
      ' · motor <b>'+r.state+'</b> · antes del EQ <b>'+fmt(r.pre)+'</b> · salida <b>'+fmt(r.post)+'</b> · pérdida <b>'+loss.toFixed(1)+' dB</b>'+
      '<br>HP '+r.hp+' Hz · LP '+r.lp+' Hz · notch '+r.notchType+' '+r.notchHz+' Hz Q'+r.notchQ+
      ' · puerta '+r.gate+' · master '+r.master+(r.muted?' · <b>MUTE</b>':'')+' · '+r.sr+' Hz'+
      (hint?'<br>'+esc(hint):'');
    UI.toast(ok?'Señal OK: '+fmt(r.post)+' en la salida':'Cadena: '+why,ok?'ok':'err');
  }catch(e){
    out.className='dn-test-out err';
    out.textContent='⛔ No se pudo ejecutar el test: '+e.message;
    UI.toast('Test de señal: '+e.message,'err');
  }
  btn.disabled=false; btn.textContent='🔊 Probar señal';
  Denoise.testing=false;
};
/* ---------- UI ---------- */
Denoise.push=function(){
  if(!$('dnMode')) return;
  const o=Denoise.o;
  $('dnMode').value=o.mode; $('dnModeQuick').value=o.mode;
  $('dnAmount').value=o.amount; $('dnAmountQuick').value=o.amount;
  $('dnThresh').value=o.threshold; $('dnRange').value=o.range;
  $('dnHp').value=o.hp; $('dnLp').value=o.lp; $('dnHum').value=o.hum;
  $('dnAttack').value=o.attack; $('dnRelease').value=o.release;
  $('dnMethod').value=o.method; $('dnOver').value=o.over; $('dnFloor').value=o.floor;
  $('dnAmountVal').textContent=o.amount+'%'; $('dnAmountQuickVal').textContent=o.amount+'%';
  $('dnThreshVal').textContent=o.threshold+' dB';
  $('dnRangeVal').textContent='−'+o.range+' dB';
  $('dnHpVal').textContent=o.hp+' Hz';
  $('dnLpVal').textContent=(o.lp/1000).toFixed(1)+' kHz';
  $('dnAttackVal').textContent=o.attack+' ms';
  $('dnReleaseVal').textContent=o.release+' ms';
  $('dnOverVal').textContent=o.over.toFixed(1)+'×';
  $('dnFloorVal').textContent=o.floor+'%';
  $('dnState').textContent=o.mode==='off'?'INACTIVA':'ACTIVA · '+o.mode.toUpperCase();
  $('dnState').classList.toggle('on',o.mode!=='off');
  $('dnBypass').textContent=o.mode==='off'?'Activar':'Bypass';
  const manual=o.mode==='manual';
  ['dnThresh','dnRange','dnHp','dnLp'].forEach(id=>{ $(id).disabled=!manual; });
  $('dnSpecWrap').classList.toggle('hidden',o.method!=='spectral');
};
Denoise.meter=function(){
  const bar=$('dnGr'); if(!bar) return;
  bar.style.width=(clamp(-Denoise.gr/60,0,1)*100).toFixed(1)+'%';
  $('dnGrVal').textContent=Denoise.gr.toFixed(1)+' dB';
  const db=Denoise.env>1e-7?20*Math.log10(Denoise.env):-120;
  $('dnInVal').textContent=(db<-119?'−∞':db.toFixed(1))+' dBFS';
  const ib=$('dnInBar'); if(ib) ib.style.width=(clamp((db+80)/80,0,1)*100).toFixed(1)+'%';
};