'use strict';
/* ---------- DOM / TEXTO ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clamp = (v,a,b) => Math.min(b, Math.max(a, v));
const uid = () => Math.random().toString(36).slice(2,10);
const hexA = (hex,a) => { const n=parseInt(hex.slice(1),16); return 'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+a+')'; };
const safeName = s => (s||'echodeck').replace(/[^\w\- ]/g,'').trim().replace(/\s+/g,'_').slice(0,60)||'echodeck';
function fmtTime(s){ s=Math.max(0,Math.floor(s||0)); return Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); }
function fmtLrcTime(s){ const m=Math.floor(s/60), sec=s-m*60; return '['+String(m).padStart(2,'0')+':'+sec.toFixed(2).padStart(5,'0')+']'; }
function fmtBytes(b){ return b>1048576?(b/1048576).toFixed(1)+' MB':Math.round((b||0)/1024)+' KB'; }
/* ---------- LRC ---------- */
function parseLRC(text){
  const lines=[]; const meta={};
  String(text||'').split(/\r?\n/).forEach(ln=>{
    const mm=ln.match(/^\[(ti|ar|al|by|re):(.*)\]$/i);
    if(mm){ meta[mm[1].toLowerCase()]=mm[2].trim(); return; }
    const stamps=[...ln.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    if(!stamps.length) return;
    const txt=ln.replace(/\[\d+:\d+(?:\.\d+)?\]/g,'').trim();
    stamps.forEach(st=>lines.push({ t:+st[1]*60+parseFloat(st[2]), text:txt }));
  });
  lines.sort((a,b)=>a.t-b.t);
  return { meta, lines };
}
function buildLRC(meta, lines){
  const head=['ti','ar','al'].filter(k=>meta[k]).map(k=>'['+k+':'+meta[k]+']');
  head.push('[by:EchoDeck]','[re:EchoDeck]');
  const body=lines.filter(l=>l.t!=null).sort((a,b)=>a.t-b.t).map(l=>fmtLrcTime(l.t)+l.text);
  return head.concat(body).join('\n')+'\n';
}
/* ---------- ARCHIVOS ---------- */
function downloadBlob(blob, name){
  const u=URL.createObjectURL(blob); const a=document.createElement('a');
  a.href=u; a.download=name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(u),15000);
}
const downloadText=(t,n,m='text/plain')=>downloadBlob(new Blob([t],{type:m+';charset=utf-8'}),n);
async function copyText(t){
  try{ await navigator.clipboard.writeText(t); return true; }
  catch{ const ta=document.createElement('textarea'); ta.value=t; document.body.appendChild(ta); ta.select();
    let ok=false; try{ok=document.execCommand('copy');}catch{} ta.remove(); return ok; }
}
/* ---------- STORAGE ---------- */
function loadState(){ try{ return JSON.parse(localStorage.getItem(CFG.STORE))||{}; }catch{ return {}; } }
function saveState(patch){ const s=Object.assign(loadState(),patch); try{ localStorage.setItem(CFG.STORE,JSON.stringify(s)); }catch{} return s; }
/* ---------- IDB (audio, carátulas, fondo) ---------- */
const IDB=(()=>{ let db=null;
  function open(){ return new Promise((res,rej)=>{ if(db) return res(db);
    const r=indexedDB.open('echodeck',1);
    r.onupgradeneeded=()=>r.result.createObjectStore('audio');
    r.onsuccess=()=>{db=r.result;res(db);}; r.onerror=()=>rej(r.error); }); }
  return {
    async put(k,b){ const d=await open(); return new Promise((res,rej)=>{ const tx=d.transaction('audio','readwrite'); tx.objectStore('audio').put(b,k); tx.oncomplete=res; tx.onerror=()=>rej(tx.error); }); },
    async get(k){ const d=await open(); return new Promise((res,rej)=>{ const q=d.transaction('audio').objectStore('audio').get(k); q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.error); }); },
    async del(k){ const d=await open(); return new Promise((res,rej)=>{ const tx=d.transaction('audio','readwrite'); tx.objectStore('audio').delete(k); tx.oncomplete=res; tx.onerror=()=>rej(tx.error); }); }
  };
})();
/* ---------- RED CON FALLBACK ---------- */
async function fetchJSON(url, ms=8000){
  const ctl=new AbortController(); const t=setTimeout(()=>ctl.abort(),ms);
  try{ const r=await fetch(url,{signal:ctl.signal}); if(!r.ok) throw new Error('HTTP '+r.status); return await r.json(); }
  finally{ clearTimeout(t); }
}
async function fetchJSONProxy(url){
  try{ return await fetchJSON(url); }catch{}
  for(const p of CFG.PROXIES){ try{ return await fetchJSON(p(url)); }catch{} }
  throw new Error('sin conexión');
}
/* ---------- ID3 ---------- */
async function id3(blob){
  try{
    const head=new Uint8Array(await blob.slice(0,10).arrayBuffer());
    if(head[0]===0x49&&head[1]===0x44&&head[2]===0x33){
      const major=head[3];
      const size=(head[6]<<21)|(head[7]<<14)|(head[8]<<7)|head[9];
      const buf=new Uint8Array(await blob.slice(10,10+size).arrayBuffer());
      const out={}; let p=0;
      const dec=(enc,bytes)=>{ try{ return new TextDecoder(enc===1?'utf-16':enc===2?'utf-16be':enc===3?'utf-8':'latin1').decode(bytes).replace(/\0+$/,''); }catch{ return ''; } };
      while(p+10<=buf.length){
        const fid=String.fromCharCode(buf[p],buf[p+1],buf[p+2],buf[p+3]);
        if(!/^[A-Z0-9]{4}$/.test(fid)) break;
        let fs;
        if(major===4) fs=(buf[p+4]<<21)|(buf[p+5]<<14)|(buf[p+6]<<7)|buf[p+7];
        else fs=(buf[p+4]<<24)|(buf[p+5]<<16)|(buf[p+6]<<8)|buf[p+7];
        const body=buf.subarray(p+10,p+10+fs);
        if(fid==='TIT2'||fid==='TPE1'||fid==='TALB') out[fid]=dec(body[0],body.subarray(1));
        if(fid==='APIC'&&!out.cover){
          const enc=body[0]; let i=1;
          while(i<body.length&&body[i]!==0) i++;
          const mime=new TextDecoder('latin1').decode(body.subarray(1,i))||'image/jpeg';
          i+=2;
          if(enc===1||enc===2){ while(i+1<body.length&&!(body[i]===0&&body[i+1]===0)) i+=2; i+=2; }
          else{ while(i<body.length&&body[i]!==0) i++; i++; }
          if(i<body.length) out.cover=new Blob([body.subarray(i)],{type:mime});
        }
        p+=10+fs; if(fs<=0) break;
      }
      return { title:out.TIT2, artist:out.TPE1, album:out.TALB, cover:out.cover };
    }
    const tail=new Uint8Array(await blob.slice(-128).arrayBuffer());
    if(tail[0]===0x54&&tail[1]===0x41&&tail[2]===0x47){
      const d=new TextDecoder('latin1');
      const cut=(a,b)=>d.decode(tail.subarray(a,b)).replace(/\0/g,'').trim();
      return { title:cut(3,33), artist:cut(33,63), album:cut(63,93) };
    }
  }catch{}
  return {};
}
function fileMeta(name){
  const base=name.replace(/\.[^.]+$/,'').replace(/_/g,' ').trim();
  const m=base.split(/\s+-\s+/);
  return m.length>=2?{artist:m[0],title:m.slice(1).join(' - ')}:{title:base,artist:'Local'};
}