/* js/station-nav.js — barra de navegación (Estaciones / Inicio) para las páginas de estaciones */
(function () {
  'use strict';
  var DICT = {
    en: { "nav.stations": "All stations", "nav.home": "Home", "nav.aria": "Station navigation" },
    es: { "nav.stations": "Todas las estaciones", "nav.home": "Inicio", "nav.aria": "Navegación de estaciones" },
    pt: { "nav.stations": "Todas as estações", "nav.home": "Início", "nav.aria": "Navegação das estações" },
    it: { "nav.stations": "Tutte le stazioni", "nav.home": "Home", "nav.aria": "Navigazione delle stazioni" },
    ja: { "nav.stations": "ステーション一覧", "nav.home": "ホーム", "nav.aria": "ステーションのナビゲーション" }
  };
  function t(k) {
    var I = window.WavingI18N, v = I && I.tr ? I.tr(k) : k;
    return v && v !== k ? v : DICT.en[k];
  }
  if (window.WavingI18N && window.WavingI18N.extend) window.WavingI18N.extend(DICT);
  var css = document.createElement('style');
  css.textContent = '.wt-stnav{display:flex;flex-wrap:wrap;gap:.5rem;margin:0 0 1rem}' +
    '.wt-stnav a{display:inline-flex;align-items:center;gap:.35rem;padding:.4rem .8rem;border:1px solid var(--border,#334155);border-radius:999px;color:var(--muted,#94a3b8);text-decoration:none;font-size:.9rem;background:rgba(30,41,59,.5)}' +
    '.wt-stnav a:hover,.wt-stnav a:focus-visible{color:var(--text,#f8fafc);border-color:var(--accent,#38bdf8)}' +
    '@media print{.wt-stnav{display:none}}';
  document.head.appendChild(css);
  var bar = document.querySelector('.wt-brandbar');
  if (!bar) return;
  var nav = document.createElement('nav');
  nav.className = 'wt-stnav';
  nav.innerHTML = '<a href="/stations/" id="wt-nav-st"></a><a href="/" id="wt-nav-home"></a>';
  bar.insertAdjacentElement('afterend', nav);
  function render() {
    nav.setAttribute('aria-label', t('nav.aria'));
    nav.querySelector('#wt-nav-st').textContent = '← ' + t('nav.stations');
    nav.querySelector('#wt-nav-home').textContent = t('nav.home');
  }
  render();
  window.addEventListener('waving:langchange', render);
})();
