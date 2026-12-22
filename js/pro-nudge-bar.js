/* WavingTools - Gancho contextual Pro para calculadoras individuales */
(function (window, document) {
  'use strict';

  const I18N_NUDGE = {
    en: {
      badgePro: 'WavingTools Pro active:',
      badgeFree: 'Go further:',
      btnPro: 'Open in Station',
      btnFree: 'Open in Station (free preview)',
      fallbackHook: 'Take this calculation to its connected Station and add it to the Global Report.',
    },
    es: {
      badgePro: 'WavingTools Pro activo:',
      badgeFree: 'Llevalo más lejos:',
      btnPro: 'Abrir en Estación',
      btnFree: 'Abrir en Estación (preview gratis)',
      fallbackHook: 'Llevá este cálculo a su Estación conectada y sumalo al Informe Global.',
    },
    pt: {
      badgePro: 'WavingTools Pro ativo:',
      badgeFree: 'Vá além:',
      btnPro: 'Abrir na Estação',
      btnFree: 'Abrir na Estação (preview grátis)',
      fallbackHook: 'Leve este cálculo para a Estação conectada e inclua no Relatório Global.',
    },
    it: {
      badgePro: 'WavingTools Pro attivo:',
      badgeFree: 'Vai oltre:',
      btnPro: 'Apri nella Stazione',
      btnFree: 'Apri nella Stazione (anteprima gratuita)',
      fallbackHook: 'Porta questo calcolo nella Stazione collegata e aggiungilo al Report Globale.',
    },
    ja: {
      badgePro: 'WavingTools Pro 有効:',
      badgeFree: 'さらに詳しく:',
      btnPro: 'ステーションで開く',
      btnFree: 'ステーションで開く（無料プレビュー）',
      fallbackHook: 'この計算結果を連携ステーションへ送り、総合レポートに追加します。',
    }
  };

  function getLang() {
    if (window.WavingI18N && typeof window.WavingI18N.getLang === 'function') {
      return window.WavingI18N.getLang();
    }
    const htmlLang = (document.documentElement.lang || 'en').toLowerCase().slice(0, 2);
    return I18N_NUDGE[htmlLang] ? htmlLang : 'en';
  }

  function renderNudge(container) {
    const bridge = window.WavingBridge;
    const gate = window.WavingProGate;
    if (!container || !bridge || !gate) return;

    const lang = getLang();
    const copy = I18N_NUDGE[lang] || I18N_NUDGE.es;

    const domain = container.dataset.domain || 'room';
    const stationUrl = container.dataset.stationUrl || '../stations/room.html';
    const hookText = container.dataset.hook || copy.fallbackHook;
    const isPro = typeof gate.hasProAccess === 'function' ? Boolean(gate.hasProAccess()) : false;

   container.style.position = 'sticky';
    container.style.bottom = '1rem';
    container.style.zIndex = '40';

    container.innerHTML = `
      <div style="margin-top:1rem;padding:0.85rem 1rem;border-radius:10px;background:rgba(15, 23, 42, 0.94);backdrop-filter:blur(8px);border:1px solid #38bdf8;box-shadow:0 10px 25px rgba(0, 0, 0, 0.45);display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.75rem;">
        <div style="font-size:0.88rem;color:#e2e8f0;max-width:560px;">
          <strong style="color:#38bdf8;">${isPro ? copy.badgePro : copy.badgeFree}</strong>
          <span>${hookText}</span>
        </div>
        <button type="button" data-wt-nudge-btn style="background:${isPro ? '#38bdf8' : '#082f49'};color:${isPro ? '#082f49' : '#38bdf8'};border:1px solid #38bdf8;border-radius:6px;padding:0.5rem 0.85rem;font-size:0.86rem;font-weight:600;cursor:pointer;white-space:nowrap;">
          ${isPro ? copy.btnPro : copy.btnFree}
        </button>
      </div>
    
    `;

    const btn = container.querySelector('[data-wt-nudge-btn]');
    btn?.addEventListener('click', () => {
      if (typeof window.getCurrentCalcPayload === 'function') {
        const payload = window.getCurrentCalcPayload();
        if (payload && typeof payload === 'object') {
          if (typeof bridge.updateSection === 'function') bridge.updateSection(domain, payload);
          if (typeof bridge.includeInReport === 'function') bridge.includeInReport(domain);
        }
      }

      // Sin Pro, la Estación abre en modo preview (lo avanzado queda bloqueado dentro de la propia Estación)
      window.location.href = stationUrl;
    });
  }

  function mountAll() {
    document.querySelectorAll('[data-wt-pro-nudge], #wt-pro-nudge').forEach(renderNudge);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountAll);
  } else {
    mountAll();
  }

  window.addEventListener('waving:langchange', mountAll);
  window.addEventListener('wavingtools:langchange', mountAll);
})(window, document);
