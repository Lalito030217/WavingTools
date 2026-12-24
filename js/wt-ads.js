/**
 * WavingTools - Bloque de anuncios (AdSense) al pie de las calculadoras.
 * - Solo se dibuja si WAVING_CONFIG.adsense.client y .slot están cargados (vacío = no hay anuncios, no queda ningún hueco).
 * - Los usuarios Pro no ven anuncios.
 * - El script de Google se carga recién cuando hay un bloque que mostrar.
 * Nada secreto: el ID de editor (ca-pub-...) y el slot son públicos.
 */
(function () {
  'use strict';

  var LABEL = {
    en: 'Advertisement', es: 'Publicidad', pt: 'Publicidade', it: 'Pubblicità', ja: '広告'
  };

  var cfg = (window.WAVING_CONFIG && window.WAVING_CONFIG.adsense) || {};
  var client = String(cfg.client || '').trim();
  var slot = String(cfg.slot || '').trim();
  if (!/^ca-pub-\d{10,}$/.test(client) || !/^\d{6,}$/.test(slot)) return; // sin configurar: nada

  var scriptLoaded = false;
  var rendered = false;

  function isPro() {
    var g = window.WavingProGate;
    return Boolean(g && g.hasProAccess && g.hasProAccess());
  }

  function lang() {
    var l = (window.WavingI18N && window.WavingI18N.getLang && window.WavingI18N.getLang()) ||
      (document.documentElement.lang || 'en');
    l = String(l).toLowerCase().slice(0, 2);
    return LABEL[l] ? l : 'en';
  }

  function container() {
    var el = document.querySelector('[data-wt-ad]');
    if (el) return el;
    var footer = document.querySelector('footer');
    if (!footer || !footer.parentNode) return null;
    el = document.createElement('div');
    el.setAttribute('data-wt-ad', '');
    footer.parentNode.insertBefore(el, footer);
    return el;
  }

  function render() {
    var host = document.getElementById('wt-ad-slot');
    if (isPro()) { if (host) host.remove(); rendered = false; return; }
    if (rendered) { host.querySelector('.ad-label').textContent = LABEL[lang()]; return; }
    var c = container();
    if (!c) return;
    c.innerHTML = '<aside id="wt-ad-slot" class="ad-slot ad-slot-bottom" aria-label="' + LABEL[lang()] + '">' +
      '<div class="ad-label">' + LABEL[lang()] + '</div>' +
      '<ins class="adsbygoogle" style="display:block;width:100%;min-height:90px" data-ad-client="' + client +
      '" data-ad-slot="' + slot + '" data-ad-format="auto" data-full-width-responsive="true"></ins></aside>';
    rendered = true;
    if (!scriptLoaded) {
      scriptLoaded = true;
      var s = document.createElement('script');
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(client);
      document.head.appendChild(s);
    }
    try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (_) {}
  }

  window.addEventListener('waving:langchange', render);
  window.addEventListener('waving:license-granted', render);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render);
  else render();
})();
