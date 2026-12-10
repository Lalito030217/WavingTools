/**
 * WavingTools - Gancho contextual Pro para calculadoras individuales.
 * Uso en HTML: <div id="wt-pro-nudge" data-domain="room" data-station-url="../stations/room.html" data-hook="Analizá RT60, SBIR y alertas de tu sala en la Estación."></div>
 */
(function (window, document) {
  'use strict';

  const bridge = window.WavingBridge;
  const gate = window.WavingProGate;
  if (!bridge || !gate) return;

  function mountNudge(container) {
    if (!container) return;

    const domain = container.dataset.domain || 'room';
    const stationUrl = container.dataset.stationUrl || '../stations/room.html';
    const hookText =
      container.dataset.hook ||
      'Llevá este cálculo a su Estación conectada y sumalo al Informe Global.';

    const isPro = gate.hasProAccess();

    container.innerHTML = `
      <div style="margin-top:1rem;padding:0.85rem 1rem;border-radius:8px;background:#1e293b;border:1px solid #334155;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.75rem;">
        <div style="font-size:0.88rem;color:#e2e8f0;max-width:560px;">
          <strong style="color:#38bdf8;">${isPro ? 'WavingTools Pro activo:' : 'Gancho Pro (tarifa única):'}</strong>
          <span>${hookText}</span>
        </div>
        <button type="button" data-wt-nudge-btn style="background:${isPro ? '#38bdf8' : '#0f172a'};color:${isPro ? '#082f49' : '#38bdf8'};border:1px solid #38bdf8;border-radius:6px;padding:0.48rem 0.8rem;font-size:0.86rem;font-weight:600;cursor:pointer;">
          ${isPro ? 'Abrir en Estación' : 'Ver Estación / Tarifa única'}
        </button>
      </div>
    `;

    const btn = container.querySelector('[data-wt-nudge-btn]');
    btn?.addEventListener('click', () => {
      // Si la calculadora expone una función getCurrentCalcPayload(), guardamos sus datos antes de pasar
      if (typeof window.getCurrentCalcPayload === 'function') {
        const payload = window.getCurrentCalcPayload();
        if (payload && typeof payload === 'object') {
          bridge.updateSection(domain, payload);
          bridge.includeInReport(domain);
        }
      }

      gate.guardProFeature({
        reason: `${hookText} Incluido en la tarifa única de WavingTools Pro.`,
        onAllowed: () => {
          window.location.href = stationUrl;
        },
        onBlocked: () => {
          gate.openPaywallModal({
            reason: `${hookText} Activá WavingTools Pro con tarifa única para entrar a la Estación y al Informe Global.`,
            onUnlocked: () => {
              window.location.href = stationUrl;
            }
          });
        }
      });
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-wt-pro-nudge], #wt-pro-nudge').forEach(mountNudge);
  });
})(window, document);
