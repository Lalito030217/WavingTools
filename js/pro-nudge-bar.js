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

  const HOOKS = {
    "rm": {
      "en": "Analyze RT60, SBIR and alerts for your room in the Station.",
      "es": "Analizá RT60, SBIR y alertas de tu sala en la Estación.",
      "pt": "Analise RT60, SBIR e alertas da sua sala na Estação.",
      "it": "Analizza RT60, SBIR e avvisi della tua stanza nella Stazione.",
      "ja": "ステーションで、お部屋のRT60、SBIR、アラートを分析します。"
    },
    "rt60": {
      "en": "Combine RT60 with room modes and SBIR in the Room Station and add it to the Global Report.",
      "es": "Combiná el RT60 con modos de sala y SBIR en la Estación de Sala y sumalo al Informe Global.",
      "pt": "Combine o RT60 com modos da sala e SBIR na Estação de Sala e inclua no Relatório Global.",
      "it": "Combina l'RT60 con i modi della stanza e l'SBIR nella Stazione Stanza e aggiungilo al Report Globale.",
      "ja": "ルームステーションでRT60をルームモードやSBIRと組み合わせ、総合レポートに追加します。"
    },
    "sbir": {
      "en": "Take the SBIR and monitor placement analysis to the Room Station and add it to the Global Report.",
      "es": "Llevá el análisis SBIR y de ubicación de monitores a la Estación de Sala y sumalo al Informe Global.",
      "pt": "Leve a análise de SBIR e de posicionamento dos monitores para a Estação de Sala e inclua no Relatório Global.",
      "it": "Porta l'analisi SBIR e della posizione dei monitor nella Stazione Stanza e aggiungila al Report Globale.",
      "ja": "SBIRとモニター配置の分析をルームステーションへ送り、総合レポートに追加します。"
    },
    "bpm": {
      "en": "Take these timings to the Time/Wave/Phase Station and add them to the Global Report.",
      "es": "Llevá estos tiempos a la Estación de Tiempo/Onda/Fase y sumalos al Informe Global.",
      "pt": "Leve estes tempos para a Estação de Tempo/Onda/Fase e inclua no Relatório Global.",
      "it": "Porta questi tempi nella Stazione Tempo/Onda/Fase e aggiungili al Report Globale.",
      "ja": "これらのタイミングを時間・波・位相ステーションへ送り、総合レポートに追加します。"
    },
    "wl": {
      "en": "Bring wavelength, phase and timing into the Time/Wave/Phase Station and add them to the Global Report.",
      "es": "Integrá longitud de onda, fase y tiempos en la Estación de Tiempo/Onda/Fase y sumalos al Informe Global.",
      "pt": "Integre comprimento de onda, fase e tempos na Estação de Tempo/Onda/Fase e inclua no Relatório Global.",
      "it": "Integra lunghezza d'onda, fase e tempi nella Stazione Tempo/Onda/Fase e aggiungili al Report Globale.",
      "ja": "波長・位相・タイミングを時間・波・位相ステーションに取り込み、総合レポートに追加します。"
    },
    "cable": {
      "en": "Take signal loss, power and damping factor to the Signal Chain Station and add them to the Global Report.",
      "es": "Llevá la caída de señal, potencia y damping factor a la Estación de Cadena de Señal y sumalo al Informe Global.",
      "pt": "Leve a perda de sinal, a potência e o fator de amortecimento para a Estação de Cadeia de Sinal e inclua no Relatório Global.",
      "it": "Porta perdita di segnale, potenza e fattore di smorzamento nella Stazione Catena del Segnale e aggiungili al Report Globale.",
      "ja": "信号損失、電力、ダンピングファクターをシグナルチェーンステーションへ送り、総合レポートに追加します。"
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
    const copy = I18N_NUDGE[lang] || I18N_NUDGE.en;

    const domain = container.dataset.domain || 'room';
    const stationUrl = container.dataset.stationUrl || '../stations/room.html';
    const hookSet = HOOKS[container.dataset.hookKey];
    const hookText = (hookSet && (hookSet[lang] || hookSet.en)) || container.dataset.hook || copy.fallbackHook;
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
