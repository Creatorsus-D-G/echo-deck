'use strict';

/* ---------- CONFIG ---------- */
const VER = 'v1.0';
window.APP_VER = VER;

const CSS = ['css/base.css', 'css/components.css'];
const JS = [
  'js/config.js',
  'js/utils.js',
  'js/core.js',
  'js/lrc-editor.js',
  'js/search.js',
  'js/ui.js',
  'js/features.js'
];

/* ---------- LOADER ---------- */
const base = ((document.currentScript && document.currentScript.src) || '')
  .replace(/[^/]*$/, '');

let failed = false;

function showError(file) {
  if (failed) return;
  failed = true;
  const app = document.getElementById('app');
  if (app) {
    app.innerHTML = '<div style="color:red;padding:20px;">⚠️ No se pudo cargar ' + file + '. Verifica la carpeta.</div>';
  }
  console.error('[loader] Falló:', file);
}

/* ---------- CSS ---------- */
CSS.forEach(f => {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = base + f + '?v=' + VER;
  link.onerror = () => showError(f);
  document.head.appendChild(link);
});

/* ---------- JS ---------- */
JS.forEach(f => {
  const s = document.createElement('script');
  s.src = base + f + '?v=' + VER;
  s.async = false;
  s.onerror = () => showError(f);
  document.head.appendChild(s);
});
