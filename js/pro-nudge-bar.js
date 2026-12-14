/* WavingTools - Gancho contextual Pro para calculadoras individuales */
(function (window, document) {
  'use strict';

  const I18N_NUDGE = {
    en: {
      badgePro: 'WavingTools Pro active:',
      badgeFree: 'Pro Hook (One-Time):',
      btnPro: 'Open in Station',
      btnFree: 'View Station / One-Time',
      fallbackHook: 'Take this calculation to its connected Station and add it to the Global Report.',
      reasonSuffix: 'Included in the WavingTools Pro one-time pass.',
      paywallSuffix: 'Unlock WavingTools Pro with a one-time payment to access the Station and Global Report.'
    },
    es: {
      badgePro: 'WavingTools Pro activo:',
      badgeFree: 'Gancho Pro (tarifa única):',
      btnPro: 'Abrir en Estación',
      btnFree: 'Ver Estación / Tarifa única',
      fallbackHook: 'Llevá este cálculo a su Estación conectada y sumalo al Informe Global.',
      reasonSuffix: 'Incluido en la tarifa única de WavingTools Pro.',
      paywallSuffix: 'Activá WavingTools Pro con tarifa única para entrar a la Estación y al Informe Global.'
    },
    pt: {
      badgePro: 'WavingTools Pro ativo:',
      badgeFree: 'Recurso Pro (pagamento único):',
      btnPro: 'Abrir na Estação',
      btnFree: 'Ver Estação / Pagamento único',
      fallbackHook: 'Leve este cálculo para a Estação conectada e inclua no Relatório Global.',
      reasonSuffix: 'Incluído no pagamento único do WavingTools Pro.',
      paywallSuffix: 'Ative o WavingTools Pro com pagamento único para acessar a Estação e o Relatório Global.'
    },
    it: {
      badgePro: 'WavingTools Pro attivo:',
      badgeFree: 'Funzione Pro (pagamento unico):',
      btnPro: 'Apri nella Stazione',
      btnFree: 'Vedi Stazione / Pagamento unico',
      fallbackHook: 'Porta questo calcolo nella Stazione collegata e aggiungilo al Report Globale.',
      reasonSuffix: 'Incluso nel pagamento unico di WavingTools Pro.',
      paywallSuffix: 'Sblocca WavingTools Pro con pagamento unico per accedere a Stazione e Report Globale.'
    },
    ja: {
      badgePro: 'WavingTools Pro 有効:',
      badgeFree: 'Pro案内（買い切り）:',
      btnPro: 'ステーションで開く',
      btnFree: 'ステーション / 買い切りを見る',
      fallbackHook: 'この計算結果を連携ステーションへ送り、総合レポートに追加します。',
      reasonSuffix: 'WavingTools Pro 買い切りプランに含まれます。',
      paywallSuffix: '買い切りプランでWavingTools Proを解除すると、ステーションと総合レポートを利用できます。'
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

      if (typeof gate.guardProFeature === 'function') {
        gate.guardProFeature({
          reason: `${hookText} ${copy.reasonSuffix}`,
          onAllowed: () => {
            window.location.href = stationUrl;
          },
          onBlocked: () => {
            if (typeof gate.openPaywallModal === 'function') {
              gate.openPaywallModal({
                reason: `${hookText} ${copy.paywallSuffix}`,
                onUnlocked: () => {
                  window.location.href = stationUrl;
                }
              });
            }
          }
        });
      }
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
