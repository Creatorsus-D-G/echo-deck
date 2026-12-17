'use strict';
/* ---------- CONSTANTES ---------- */
const CFG = {
  STORE: 'echodeck.v1',
  EQ_FREQS: [31,62,125,250,500,1000,2000,4000,8000,16000],
  EQ_MIN: -12, EQ_MAX: 12,
  VIZ_MODES: [['bars','Barras'],['wave','Onda'],['mirror','Espejo'],['echo','Eco']],
  PALETTE: ['#00ff00','#00e5ff','#ff2ea6','#ffb300','#7c4dff','#39ff14'],
  PROXIES: [
    u => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
    u => 'https://corsproxy.io/?url=' + encodeURIComponent(u),
    u => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u)
  ],
  PIPED: ['https://pipedapi.kavin.rocks','https://pipedapi.adminforge.de','https://api.piped.private.coffee','https://pipedapi.leptons.xyz','https://pipedapi.drgns.space'],
  LRCLIB: 'https://lrclib.net/api',
  STREAM_TIMEOUT: 9000,
  ARCHIVE: {
    search: 'https://archive.org/advancedsearch.php',
    meta: 'https://archive.org/metadata/',
    dl: 'https://archive.org/download/',
    collections: [
      ['etree','Live Music'],
      ['netlabels','Netlabels'],
      ['78rpm','Discos 78rpm'],
      ['audio_music','Música'],
      ['librivoxaudio','Audiolibros']
    ],
    audioFormats: ['VBR MP3','MP3','128Kbps MP3','64Kbps MP3','Ogg Vorbis','MP3 Sample','Flac','FLAC','24bit Flac']
  },
  JAMENDO: {
    api: 'https://api.jamendo.com/v3.0',
    portal: 'https://devportal.jamendo.com/',
    orders: [['popularity_total','Más populares'],['releasedate_desc','Recientes'],['name','Nombre']]
  },
  RADIO: {
    hosts: ['https://de1.api.radio-browser.info','https://nl1.api.radio-browser.info','https://at1.api.radio-browser.info'],
    fallbackTags: ['electronic','rock','pop','jazz','classical','hip hop','ambient','lofi','salsa','reggae','metal','folk']
  }
};
const EQ_PRESETS = {
  'Flat': [0,0,0,0,0,0,0,0,0,0],
  'Bass Boost': [8,7,6,3,0,0,0,0,0,0],
  'Vocal': [-2,-1,0,3,5,5,4,2,0,-1],
  'Treble': [0,0,0,0,0,2,4,6,7,8],
  'Lo-Fi': [6,4,2,0,-2,-4,-6,-8,-10,-12],
  'Night': [4,3,1,0,-1,-1,0,1,2,3]
};
/* ---------- SEMILLA DEMO ---------- */
const DEMO_LRC = [
  { t: 0.4,  text: 'La señal despierta en la oscuridad' },
  { t: 1.8,  text: 'Un pulso de neón empieza a caminar' },
  { t: 3.2,  text: 'Sube la frecuencia, déjate llevar' },
  { t: 4.6,  text: 'Silencio un instante… vuelve a respirar' },
  { t: 6.0,  text: 'El eco responde, la ciudad se enciende' },
  { t: 7.4,  text: 'Graves abajo, la noche se extiende' },
  { t: 8.8,  text: 'Cada latido es un puente de luz' },
  { t: 10.4, text: 'La señal se apaga… pero quedas tú' }
];
const DEMO_TRACKS = [
  { id:'demo-1', type:'demo', title:'Neon Pulse (demo)', artist:'EchoDeck Synth', duration:12 },
  { id:'demo-2', type:'demo', title:'Aurora Loop (demo)', artist:'EchoDeck Synth', duration:12, variant:1 },
  { id:'demo-3', type:'demo', title:'Deep Drift (demo)', artist:'EchoDeck Synth', duration:12, variant:2 }
];