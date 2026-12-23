/**
 * WavingTools - Modo preview (usuarios sin licencia Pro).
 *
 * Las Estaciones abren para todos con lo básico. Lo avanzado se marca en el HTML con:
 *   data-pro-lock="blur"    -> el bloque se ve borroso con un candado y un botón para desbloquear
 *   data-pro-lock="action"  -> botón/chip: el clic abre el aviso de compra y su valor se ve borroso
 * Con licencia Pro validada no se modifica nada.
 *
 * También carga datos de ejemplo (sala demo) en la primera visita, o siempre con ?demo=1,
 * para que quien llega desde un anuncio vea la estación completa enseguida.
 *
 * Es una protección del lado del cliente: disuade, no es un DRM.
 */
(function (window, document) {
  'use strict';

  const DICT = {
    en: {
      "pv.ribbon": "Preview mode: you can try the basics. Advanced results are locked.",
      "pv.unlock": "Unlock Pro — {price}",
      "pv.lock_title": "Pro feature",
      "pv.lock_desc": "Unlock the full analysis with a one-time payment.",
      "pv.demo_note": "Example data loaded. Change any value to try your own.",
      "pv.hub": "All stations",
    },
    es: {
      "pv.ribbon": "Modo preview: podés probar lo básico. Los resultados avanzados están bloqueados.",
      "pv.unlock": "Activar Pro — {price}",
      "pv.lock_title": "Función Pro",
      "pv.lock_desc": "Desbloqueá el análisis completo con un pago único.",
      "pv.demo_note": "Se cargaron datos de ejemplo. Cambiá cualquier valor para probar los tuyos.",
      "pv.hub": "Todas las estaciones",
    },
    pt: {
      "pv.ribbon": "Modo preview: você pode testar o básico. Os resultados avançados estão bloqueados.",
      "pv.unlock": "Desbloquear Pro — {price}",
      "pv.lock_title": "Recurso Pro",
      "pv.lock_desc": "Libere a análise completa com um pagamento único.",
      "pv.demo_note": "Dados de exemplo carregados. Altere qualquer valor para testar os seus.",
      "pv.hub": "Todas as estações",
    },
    it: {
      "pv.ribbon": "Modalità anteprima: puoi provare le funzioni di base. I risultati avanzati sono bloccati.",
      "pv.unlock": "Sblocca Pro — {price}",
      "pv.lock_title": "Funzione Pro",
      "pv.lock_desc": "Sblocca l'analisi completa con un pagamento unico.",
      "pv.demo_note": "Dati di esempio caricati. Modifica qualsiasi valore per provare i tuoi.",
      "pv.hub": "Tutte le stazioni",
    },
    ja: {
      "pv.ribbon": "プレビューモード：基本機能をお試しいただけます。高度な結果はロックされています。",
      "pv.unlock": "Proを解除 — {price}",
      "pv.lock_title": "Pro機能",
      "pv.lock_desc": "1回のお支払いで、すべての分析を利用できます。",
      "pv.demo_note": "サンプルデータを読み込みました。値を変更して、ご自身のデータをお試しください。",
      "pv.hub": "すべてのステーション",
    },
  };
  const I18N = window.WavingI18N;
  if (I18N && I18N.extend) I18N.extend(DICT);
  const cfg = window.WAVING_CONFIG || {};
  const gt = (key) => (I18N ? I18N.tr(key, { price: cfg.priceLabel || '' }) : (DICT.en[key] || key));
  const gate = window.WavingProGate;
  const bridge = window.WavingBridge;

  // ---------- Datos de ejemplo por estación ----------
  const DEMO = {
    room: {
      section: 'room',
      data: {
        length: 5.5, width: 4.2, height: 2.8,
        roomType: 'studio', targetRt: 0.35,
        wallsMat: 'drywall', ceilMat: 'act_ceil', floorMat: 'wood',
        spkX: 1.0, spkY: 1.5, spkZ: 1.1,
        lisX: 2.8, lisY: 2.1, lisZ: 1.2,
        deskHeight: 0.75,
        subMode: 'on', xoFreq: 80, subX: 0.4, subY: 0.6
      },
      emptyIf: (s) => !s.length && !s.width && !s.height
    },
    timeWave: {
      section: 'timeWave',
      data: { bpm: 120, subdivision: '1/4', freqHz: 500, deltaDist: 1.2, extraDelayMs: 0, d1SourceMic: 0.3, d2MicSpacing: 1.0 },
      emptyIf: (s) => !s.freqHz && !s.deltaDist && !s.d1SourceMic
    },
    signalChain: {
      section: 'signalChain',
      data: { cableLength: 15, gaugeAwg: 14, material: 'OFC', loadOhm: 8, ampDf: 200, powerWatts: 400, speakerCount: 4, wiring: 'parallel', ampMinOhm: 4, speakerRatingW: 150 },
      emptyIf: (s) => !s.cableLength && !s.gaugeAwg && !s.powerWatts
    }
  };

  function isPreview() {
    return !(gate && gate.hasProAccess());
  }

  let demoLoaded = false;

  /** Carga el ejemplo de una sección si está vacía y todavía no se cargó (o siempre con ?demo=1). */
  function seedSection(demo, forced) {
    const state = bridge.loadState();
    const meta = state.meta || {};
    const seededKey = 'demoSeeded_' + demo.section;
    const section = state[demo.section] || {};
    if (!forced && (meta[seededKey] || !demo.emptyIf(section))) return false;
    bridge.updateSection(demo.section, demo.data);
    bridge.updateSection('meta', { [seededKey]: true });
    if (typeof bridge.includeInReport === 'function') bridge.includeInReport(demo.section);
    return true;
  }

  /** Carga el ejemplo ANTES de que la estación lea sus datos (este script va antes que el de la estación). */
  function seedDemo() {
    const name = document.documentElement.getAttribute('data-wt-station');
    if (!bridge || !isPreview()) return;
    const forced = /[?&]demo=1\b/.test(window.location.search);
    if (name === 'report') {
      // El informe de ejemplo muestra las tres estaciones con datos de ejemplo
      Object.keys(DEMO).forEach((k) => { if (seedSection(DEMO[k], false)) demoLoaded = true; });
    } else if (DEMO[name]) {
      if (seedSection(DEMO[name], forced)) demoLoaded = true;
    }
  }

  // ---------- Estilos ----------
  function injectStyles() {
    if (document.getElementById('wt-preview-styles')) return;
    const style = document.createElement('style');
    style.id = 'wt-preview-styles';
    style.textContent = `
      .wt-preview-ribbon { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0.5rem 1rem; padding: 0.55rem 1rem; background: #0c4a6e; color: #e0f2fe; font: 0.85rem system-ui, -apple-system, sans-serif; border-bottom: 1px solid #0369a1; }
      .wt-preview-ribbon a, .wt-preview-ribbon button { font: inherit; }
      .wt-preview-ribbon .wt-rb-btn { background: #38bdf8; color: #082f49; border: 0; border-radius: 6px; padding: 0.3rem 0.8rem; font-weight: 700; cursor: pointer; }
      .wt-preview-ribbon .wt-rb-link { color: #bae6fd; text-decoration: underline; }
      .wt-preview-note { padding: 0.4rem 1rem; text-align: center; font: 0.8rem system-ui, sans-serif; color: #94a3b8; background: rgba(15, 23, 42, 0.6); }
      html.wt-preview [data-pro-lock="blur"] { position: relative; overflow: hidden; min-height: 160px; }
      html.wt-preview [data-pro-lock="blur"] > *:not(.wt-lock-overlay) { filter: blur(7px); pointer-events: none; user-select: none; }
      .wt-lock-overlay { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.45rem; padding: 1rem; text-align: center; background: rgba(2, 6, 23, 0.45); z-index: 5; font-family: system-ui, -apple-system, sans-serif; }
      .wt-lock-overlay .wt-lock-icon { font-size: 1.6rem; line-height: 1; }
      .wt-lock-overlay strong { color: #f8fafc; font-size: 1rem; }
      .wt-lock-overlay span.wt-lock-desc { color: #cbd5e1; font-size: 0.85rem; max-width: 34ch; }
      .wt-lock-overlay button { margin-top: 0.3rem; background: #38bdf8; color: #082f49; border: 0; border-radius: 6px; padding: 0.55rem 1rem; font-weight: 700; cursor: pointer; }
      html.wt-preview [data-pro-lock="action"] { position: relative; cursor: pointer; }
      html.wt-preview [data-pro-lock="action"] strong, html.wt-preview [data-pro-lock="action"] .badge { filter: blur(5px); user-select: none; }
      html.wt-preview [data-pro-lock="action"]::after { content: "\\1F512"; font-size: 0.8em; margin-left: 0.35rem; }
    `;
    document.head.appendChild(style);
  }

  // ---------- Bloques con vista borrosa ----------
  function ensureOverlay(el) {
    let ov = el.querySelector(':scope > .wt-lock-overlay');
    if (!ov) {
      ov = document.createElement('div');
      ov.className = 'wt-lock-overlay';
      ov.innerHTML = `
        <span class="wt-lock-icon" aria-hidden="true">&#128274;</span>
        <strong data-pv="pv.lock_title"></strong>
        <span class="wt-lock-desc" data-pv="pv.lock_desc"></span>
        <button type="button" data-pv="pv.unlock"></button>`;
      ov.querySelector('button').addEventListener('click', () => openGate());
      el.appendChild(ov);
    }
    el.querySelectorAll(':scope > *:not(.wt-lock-overlay)').forEach((child) => child.setAttribute('inert', ''));
  }

  function removeOverlay(el) {
    el.querySelector(':scope > .wt-lock-overlay')?.remove();
    el.querySelectorAll(':scope > [inert]').forEach((child) => child.removeAttribute('inert'));
  }

  function openGate() {
    if (gate) gate.openPaywallModal({ reason: '' });
  }

  // ---------- Ribbon ----------
  function ensureRibbon(preview) {
    let rb = document.getElementById('wt-preview-ribbon');
    if (!preview) { rb?.remove(); document.getElementById('wt-preview-note')?.remove(); return; }
    if (!rb) {
      rb = document.createElement('div');
      rb.id = 'wt-preview-ribbon';
      rb.className = 'wt-preview-ribbon';
      rb.innerHTML = `<span data-pv="pv.ribbon"></span>
        <button type="button" class="wt-rb-btn" data-pv="pv.unlock"></button>
        <a class="wt-rb-link" href="./index.html" data-pv="pv.hub"></a>`;
      rb.querySelector('button').addEventListener('click', () => openGate());
      document.body.insertBefore(rb, document.body.firstChild);
    }
    if (demoLoaded && !document.getElementById('wt-preview-note')) {
      const note = document.createElement('div');
      note.id = 'wt-preview-note';
      note.className = 'wt-preview-note';
      note.setAttribute('data-pv', 'pv.demo_note');
      rb.insertAdjacentElement('afterend', note);
    }
  }

  function translateInjected() {
    document.querySelectorAll('[data-pv]').forEach((el) => { el.textContent = gt(el.getAttribute('data-pv')); });
  }

  /** Aplica o quita el modo preview según la licencia. Se puede llamar varias veces. */
  function apply() {
    const preview = isPreview();
    injectStyles();
    document.documentElement.classList.toggle('wt-preview', preview);
    document.querySelectorAll('[data-pro-lock="blur"]').forEach((el) => (preview ? ensureOverlay(el) : removeOverlay(el)));
    ensureRibbon(preview);
    translateInjected();
  }

  // Clic en elementos bloqueados de tipo "action": se abre el aviso en vez de la función
  document.addEventListener('click', (ev) => {
    if (!isPreview()) return;
    const target = ev.target instanceof Element ? ev.target.closest('[data-pro-lock="action"]') : null;
    if (!target) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    openGate();
  }, true);

  seedDemo();

  function init() {
    apply();
    if (gate && !isPreview()) gate.revalidateIfStale();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  window.addEventListener('waving:langchange', translateInjected);
  window.addEventListener('waving:license-granted', apply);
  window.addEventListener('waving:license-revoked', () => {
    apply();
    if (gate && I18N) gate.openPaywallModal({ reason: I18N.t('gate.expired_notice') });
  });

  window.WavingPreview = { isPreview, apply, seedDemo };
})(window, document);
