/**
 * WavingTools - Gate de tarifa única (Pro) para Estaciones e Informe Global.
 * Maneja el estado isPro en WavingBridge y el aviso/formulario de activación.
 */
(function (window, document) {
  'use strict';

  const bridge = window.WavingBridge;
  if (!bridge) return;

  let currentContext = null;

  function hasProAccess() {
    const state = bridge.loadState();
    return Boolean(state?.meta?.isPro);
  }

  function grantProAccess(customerEmail = '') {
    const patch = { isPro: true };
    if (customerEmail) {
      patch.proCustomerEmail = customerEmail.trim();
      patch.proActivatedAt = new Date().toISOString();
    }
    return bridge.updateSection('meta', patch);
  }

  function revokeProAccess() {
    return bridge.updateSection('meta', { isPro: false });
  }

  function ensureModalDom() {
    if (document.getElementById('wt-pro-modal-backdrop')) return;

    const style = document.createElement('style');
    style.id = 'wt-pro-modal-styles';
    style.textContent = `
      #wt-pro-modal-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(2, 6, 23, 0.78);
        display: none;
        align-items: center;
        justify-content: center;
        padding: 1rem;
        z-index: 9999;
      }
      #wt-pro-modal-backdrop.is-open {
        display: flex;
      }
      #wt-pro-modal-card {
        width: 100%;
        max-width: 480px;
        background: #1e293b;
        color: #f8fafc;
        border: 1px solid #334155;
        border-radius: 12px;
        padding: 1.35rem;
        box-shadow: 0 20px 50px rgba(0, 0, 0, 0.5);
        font-family: system-ui, -apple-system, sans-serif;
      }
      #wt-pro-modal-card h2 {
        margin: 0 0 0.4rem;
        font-size: 1.25rem;
      }
      #wt-pro-modal-reason {
        margin: 0 0 0.9rem;
        color: #94a3b8;
        font-size: 0.92rem;
      }
      .wt-pro-perks {
        margin: 0 0 1rem;
        padding-left: 1.15rem;
        font-size: 0.88rem;
        color: #e2e8f0;
      }
      .wt-pro-perks li {
        margin-bottom: 0.3rem;
      }
      .wt-pro-form {
        display: flex;
        flex-direction: column;
        gap: 0.65rem;
      }
      .wt-pro-form label {
        display: flex;
        flex-direction: column;
        gap: 0.25rem;
        font-size: 0.82rem;
        color: #94a3b8;
      }
      .wt-pro-form input {
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid #334155;
        border-radius: 6px;
        padding: 0.55rem 0.7rem;
        font-size: 0.92rem;
      }
      .wt-pro-actions {
        display: flex;
        justify-content: flex-end;
        gap: 0.5rem;
        margin-top: 0.4rem;
      }
      .wt-btn-secondary, .wt-btn-primary {
        border-radius: 6px;
        padding: 0.55rem 0.85rem;
        font-size: 0.9rem;
        cursor: pointer;
        border: 1px solid #334155;
      }
      .wt-btn-secondary {
        background: #0f172a;
        color: #cbd5e1;
      }
      .wt-btn-primary {
        background: #38bdf8;
        color: #082f49;
        border-color: #38bdf8;
        font-weight: 600;
      }
    `;
    document.head.appendChild(style);

    const backdrop = document.createElement('div');
    backdrop.id = 'wt-pro-modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'wt-pro-modal-title');
    backdrop.innerHTML = `
      <div id="wt-pro-modal-card">
        <h2 id="wt-pro-modal-title">WavingTools Pro — Tarifa única</h2>
        <p id="wt-pro-modal-reason">Las Estaciones y el Informe Global se habilitan con un pago único.</p>
        <ul class="wt-pro-perks">
          <li><strong>3 Estaciones conectadas:</strong> Acústica de Sala, Tiempo/Onda/Fase y Cadena de Señal.</li>
          <li><strong>Alertas técnicas cruzadas:</strong> detección automática de problemas y márgenes críticos.</li>
          <li><strong>Informe Global imprimible:</strong> consolida tu sesión en una vista lista para PDF o impresión.</li>
        </ul>
        <form id="wt-pro-checkout-form" class="wt-pro-form">
          <label>
            Correo para comprobante / licencia Pro
            <input id="wt-pro-email" type="email" required placeholder="tu@correo.com" />
          </label>
          <label>
            Referencia de pago / código de activación
            <input id="wt-pro-ref" type="text" required placeholder="Ej. MP-104928 o código" />
          </label>
          <div class="wt-pro-actions">
            <button id="wt-pro-cancel" type="button" class="wt-btn-secondary">Seguir en calculadoras</button>
            <button id="wt-pro-submit" type="submit" class="wt-btn-primary">Activar acceso Pro</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(backdrop);

    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop) closePaywallModal();
    });

    document.getElementById('wt-pro-cancel')?.addEventListener('click', closePaywallModal);

    document.getElementById('wt-pro-checkout-form')?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const emailVal = document.getElementById('wt-pro-email')?.value || '';
      grantProAccess(emailVal);
      const pendingFn = currentContext?.onUnlocked;
      closePaywallModal();
      if (typeof pendingFn === 'function') {
        pendingFn();
      }
    });
  }

  function openPaywallModal({ reason = '', onUnlocked = null } = {}) {
    ensureModalDom();
    currentContext = { onUnlocked };

    const reasonEl = document.getElementById('wt-pro-modal-reason');
    if (reasonEl && reason) {
      reasonEl.textContent = reason;
    }

    const backdrop = document.getElementById('wt-pro-modal-backdrop');
    backdrop?.classList.add('is-open');
  }

  function closePaywallModal() {
    currentContext = null;
    const backdrop = document.getElementById('wt-pro-modal-backdrop');
    backdrop?.classList.remove('is-open');
  }

  /**
   * Ejecuta `onAllowed` si el usuario tiene Pro; de lo contrario abre el aviso de tarifa única.
   */
  function guardProFeature({ reason = '', onAllowed = null, onBlocked = null } = {}) {
    if (hasProAccess()) {
      if (typeof onAllowed === 'function') onAllowed();
      return true;
    }

    if (typeof onBlocked === 'function') {
      onBlocked();
    } else {
      openPaywallModal({
        reason: reason || 'Esta función pertenece a WavingTools Pro (tarifa única).',
        onUnlocked: onAllowed
      });
    }
    return false;
  }

  window.WavingProGate = {
    hasProAccess,
    grantProAccess,
    revokeProAccess,
    openPaywallModal,
    closePaywallModal,
    guardProFeature
  };
})(window, document);
