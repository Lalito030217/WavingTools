/**
 * WavingTools - Enlaces legales (privacidad, términos, reembolsos) al pie de cada página.
 * Se agrega al <footer> existente; si la página no tiene, crea uno al final del <body>.
 */
(function () {
  'use strict';
  var T = {
    en: ['Privacy', 'Terms', 'Refunds'],
    es: ['Privacidad', 'Términos', 'Reembolsos'],
    pt: ['Privacidade', 'Termos', 'Reembolsos'],
    it: ['Privacy', 'Termini', 'Rimborsi'],
    ja: ['プライバシー', '利用規約', '返金']
  };
  var FILES = ['privacy.html', 'terms.html', 'refunds.html'];

  var me = document.currentScript;
  var src = (me && me.getAttribute('src')) || 'js/wt-footer-links.js';
  var base = src.replace(/js\/wt-footer-links\.js.*$/, '') + 'legal/';

  function lang() {
    var l = (window.WavingI18N && window.WavingI18N.getLang && window.WavingI18N.getLang()) ||
      document.documentElement.lang || 'en';
    l = String(l).toLowerCase().slice(0, 2);
    return T[l] ? l : 'en';
  }

  function build() {
    var nav = document.getElementById('wt-legal-links');
    if (!nav) {
      var footer = document.querySelector('footer');
      if (!footer) {
        footer = document.createElement('footer');
        footer.className = 'wt-legal-footer';
        document.body.appendChild(footer);
      }
      nav = document.createElement('nav');
      nav.id = 'wt-legal-links';
      nav.className = 'wt-legal-links';
      nav.setAttribute('aria-label', 'Legal');
      footer.appendChild(nav);
    }
    var t = T[lang()];
    nav.innerHTML = FILES.map(function (f, i) {
      return '<a href="' + base + f + '">' + t[i] + '</a>';
    }).join('');
  }

  window.addEventListener('waving:langchange', build);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
  else build();
})();
