/**
 * WavingTools - Gate de tarifa única (Pro) para Estaciones e Informe Global.
 * Maneja el estado isPro en WavingBridge y el aviso/formulario de activación.
 */
(function (window, document) {
  'use strict';

  // Textos del aviso Pro (5 idiomas). Se registran en WavingI18N si la página lo carga.
  const GATE_DICT = {
    en: {
      "gate.title": "WavingTools Pro — One-time payment",
      "gate.reason": "The Stations and the Global Report are unlocked with a one-time payment.",
      "gate.perk1": "<strong>3 connected Stations:</strong> Room Acoustics, Time/Wave/Phase and Signal Chain.",
      "gate.perk2": "<strong>Cross-checked technical alerts:</strong> automatic detection of problems and critical margins.",
      "gate.perk3": "<strong>Printable Global Report:</strong> consolidates your session into a view ready for PDF or print.",
      "gate.email_label": "Email for receipt / Pro license",
      "gate.email_ph": "you@email.com",
      "gate.ref_label": "Payment reference / activation code",
      "gate.ref_ph": "E.g. MP-104928 or code",
      "gate.cancel": "Keep using the calculators",
      "gate.submit": "Activate Pro access",
      "gate.default_reason": "This feature is part of WavingTools Pro (one-time payment).",
    },
    es: {
      "gate.title": "WavingTools Pro — Tarifa única",
      "gate.reason": "Las Estaciones y el Informe Global se habilitan con un pago único.",
      "gate.perk1": "<strong>3 Estaciones conectadas:</strong> Acústica de Sala, Tiempo/Onda/Fase y Cadena de Señal.",
      "gate.perk2": "<strong>Alertas técnicas cruzadas:</strong> detección automática de problemas y márgenes críticos.",
      "gate.perk3": "<strong>Informe Global imprimible:</strong> consolida tu sesión en una vista lista para PDF o impresión.",
      "gate.email_label": "Correo para comprobante / licencia Pro",
      "gate.email_ph": "tu@correo.com",
      "gate.ref_label": "Referencia de pago / código de activación",
      "gate.ref_ph": "Ej. MP-104928 o código",
      "gate.cancel": "Seguir en calculadoras",
      "gate.submit": "Activar acceso Pro",
      "gate.default_reason": "Esta función pertenece a WavingTools Pro (tarifa única).",
    },
    pt: {
      "gate.title": "WavingTools Pro — Pagamento único",
      "gate.reason": "As Estações e o Relatório Global são liberados com um pagamento único.",
      "gate.perk1": "<strong>3 Estações conectadas:</strong> Acústica de Sala, Tempo/Onda/Fase e Cadeia de Sinal.",
      "gate.perk2": "<strong>Alertas técnicos cruzados:</strong> detecção automática de problemas e margens críticas.",
      "gate.perk3": "<strong>Relatório Global imprimível:</strong> consolida sua sessão em uma visão pronta para PDF ou impressão.",
      "gate.email_label": "E-mail para comprovante / licença Pro",
      "gate.email_ph": "voce@email.com",
      "gate.ref_label": "Referência de pagamento / código de ativação",
      "gate.ref_ph": "Ex.: MP-104928 ou código",
      "gate.cancel": "Continuar nas calculadoras",
      "gate.submit": "Ativar acesso Pro",
      "gate.default_reason": "Este recurso faz parte do WavingTools Pro (pagamento único).",
    },
    it: {
      "gate.title": "WavingTools Pro — Pagamento unico",
      "gate.reason": "Le Stazioni e il Report Globale si sbloccano con un pagamento unico.",
      "gate.perk1": "<strong>3 Stazioni collegate:</strong> Acustica della sala, Tempo/Onda/Fase e Catena del segnale.",
      "gate.perk2": "<strong>Avvisi tecnici incrociati:</strong> rilevamento automatico di problemi e margini critici.",
      "gate.perk3": "<strong>Report Globale stampabile:</strong> riunisce la tua sessione in una vista pronta per PDF o stampa.",
      "gate.email_label": "Email per ricevuta / licenza Pro",
      "gate.email_ph": "tu@email.com",
      "gate.ref_label": "Riferimento di pagamento / codice di attivazione",
      "gate.ref_ph": "Es. MP-104928 o codice",
      "gate.cancel": "Continua con i calcolatori",
      "gate.submit": "Attiva l'accesso Pro",
      "gate.default_reason": "Questa funzione fa parte di WavingTools Pro (pagamento unico).",
    },
    ja: {
      "gate.title": "WavingTools Pro — 買い切りプラン",
      "gate.reason": "ステーションとグローバルレポートは、1回の支払いで利用できます。",
      "gate.perk1": "<strong>連携する3つのステーション:</strong> ルームアコースティック、時間・波・位相、シグナルチェーン。",
      "gate.perk2": "<strong>相互チェックされる技術アラート:</strong> 問題や危険な余裕度を自動で検出します。",
      "gate.perk3": "<strong>印刷できるグローバルレポート:</strong> セッションをPDFや印刷に適した1つのビューにまとめます。",
      "gate.email_label": "領収書 / Proライセンス用のメールアドレス",
      "gate.email_ph": "you@email.com",
      "gate.ref_label": "支払い参照番号 / アクティベーションコード",
      "gate.ref_ph": "例: MP-104928 またはコード",
      "gate.cancel": "計算ツールに戻る",
      "gate.submit": "Proアクセスを有効にする",
      "gate.default_reason": "この機能は WavingTools Pro (買い切りプラン) に含まれます。",
    },
  };
  const I18N = window.WavingI18N;
  if (I18N && I18N.extend) I18N.extend(GATE_DICT);
  const gt = (key) => (I18N ? I18N.t(key) : GATE_DICT.en[key] || key);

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
        <h2 id="wt-pro-modal-title" data-i18n="gate.title">${gt('gate.title')}</h2>
        <p id="wt-pro-modal-reason" data-i18n="gate.reason">${gt('gate.reason')}</p>
        <ul class="wt-pro-perks">
          <li data-i18n="gate.perk1">${gt('gate.perk1')}</li>
          <li data-i18n="gate.perk2">${gt('gate.perk2')}</li>
          <li data-i18n="gate.perk3">${gt('gate.perk3')}</li>
        </ul>
        <form id="wt-pro-checkout-form" class="wt-pro-form">
          <label>
            <span data-i18n="gate.email_label">${gt('gate.email_label')}</span>
            <input id="wt-pro-email" type="email" required placeholder="${gt('gate.email_ph')}" data-i18n-attr="placeholder:gate.email_ph" />
          </label>
          <label>
            <span data-i18n="gate.ref_label">${gt('gate.ref_label')}</span>
            <input id="wt-pro-ref" type="text" required placeholder="${gt('gate.ref_ph')}" data-i18n-attr="placeholder:gate.ref_ph" />
          </label>
          <div class="wt-pro-actions">
            <button id="wt-pro-cancel" type="button" class="wt-btn-secondary" data-i18n="gate.cancel">${gt('gate.cancel')}</button>
            <button id="wt-pro-submit" type="submit" class="wt-btn-primary" data-i18n="gate.submit">${gt('gate.submit')}</button>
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
    if (reasonEl) {
      // Texto por defecto traducible; si llega un motivo concreto se muestra tal cual
      if (reason) {
        reasonEl.removeAttribute('data-i18n');
        reasonEl.textContent = reason;
      } else {
        reasonEl.setAttribute('data-i18n', 'gate.reason');
        reasonEl.textContent = gt('gate.reason');
      }
    }
    if (I18N && I18N.apply) I18N.apply();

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
        reason: reason || gt('gate.default_reason'),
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
