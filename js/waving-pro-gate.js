/**
 * WavingTools - Gate Pro (pago único) para Estaciones e Informe Global.
 *
 * - El acceso Pro se concede SOLO si la función /api/validate-license confirma la clave de licencia (Polar).
 * - Se guarda la clave y la fecha de la última verificación en WavingBridge (meta); cada cierto tiempo se
 *   revalida para detectar reembolsos. Si Polar no responde, se mantiene el acceso (no se castiga al cliente).
 * - Es una protección del lado del cliente (sitio estático): disuade el uso sin pagar, no es un DRM.
 */
(function (window, document) {
  'use strict';

  // Textos del aviso Pro (5 idiomas)
  const GATE_DICT = {
    en: {
      "gate.title": "WavingTools Pro — One-time payment",
      "gate.reason": "The Stations and the Global Report are unlocked with a one-time payment.",
      "gate.perk1": "3 connected Stations: Room Acoustics, Time/Wave/Phase and Signal Chain.",
      "gate.perk2": "Cross-checked technical alerts: automatic detection of problems and critical margins.",
      "gate.perk3": "Printable Global Report: consolidates your session into a view ready for PDF or print.",
      "gate.buy": "Buy WavingTools Pro — {price} (one-time)",
      "gate.buy_hint": "After paying, your license key arrives by email. Paste it below to unlock.",
      "gate.key_label": "License key",
      "gate.key_ph": "Paste your license key",
      "gate.cancel": "Keep using the calculators",
      "gate.cancel_locked": "Back to the calculators",
      "gate.submit": "Activate Pro",
      "gate.checking": "Checking your key…",
      "gate.ok": "Pro unlocked. Thank you!",
      "gate.err_empty": "Enter your license key.",
      "gate.err_invalid": "That key is not valid. Check it for typos or contact support.",
      "gate.err_revoked": "This license is no longer active (refunded or revoked).",
      "gate.err_expired": "This license has expired.",
      "gate.err_wrong_product": "This key belongs to another product.",
      "gate.err_network": "Could not verify the key right now. Check your connection and try again.",
      "gate.err_config": "Payments are not configured yet. Please try again later.",
      "gate.default_reason": "This feature is part of WavingTools Pro (one-time payment).",
      "gate.locked_reason": "This Station is part of WavingTools Pro. Unlock it with a one-time payment.",
      "gate.expired_notice": "Your Pro license is no longer active.",
    },
    es: {
      "gate.title": "WavingTools Pro — Pago único",
      "gate.reason": "Las Estaciones y el Informe Global se habilitan con un pago único.",
      "gate.perk1": "3 Estaciones conectadas: Acústica de Sala, Tiempo/Onda/Fase y Cadena de Señal.",
      "gate.perk2": "Alertas técnicas cruzadas: detección automática de problemas y márgenes críticos.",
      "gate.perk3": "Informe Global imprimible: consolida tu sesión en una vista lista para PDF o impresión.",
      "gate.buy": "Comprar WavingTools Pro — {price} (pago único)",
      "gate.buy_hint": "Después de pagar, la clave de licencia llega por email. Pegala abajo para desbloquear.",
      "gate.key_label": "Clave de licencia",
      "gate.key_ph": "Pegá tu clave de licencia",
      "gate.cancel": "Seguir en calculadoras",
      "gate.cancel_locked": "Volver a las calculadoras",
      "gate.submit": "Activar Pro",
      "gate.checking": "Verificando tu clave…",
      "gate.ok": "¡Pro desbloqueado! Gracias.",
      "gate.err_empty": "Ingresá tu clave de licencia.",
      "gate.err_invalid": "Esa clave no es válida. Revisá que no tenga errores de tipeo o contactá a soporte.",
      "gate.err_revoked": "Esta licencia ya no está activa (reembolsada o revocada).",
      "gate.err_expired": "Esta licencia venció.",
      "gate.err_wrong_product": "Esta clave pertenece a otro producto.",
      "gate.err_network": "No se pudo verificar la clave ahora. Revisá tu conexión y probá de nuevo.",
      "gate.err_config": "El cobro todavía no está configurado. Probá de nuevo más tarde.",
      "gate.default_reason": "Esta función es parte de WavingTools Pro (pago único).",
      "gate.locked_reason": "Esta Estación es parte de WavingTools Pro. Desbloqueala con un pago único.",
      "gate.expired_notice": "Tu licencia Pro ya no está activa.",
    },
    pt: {
      "gate.title": "WavingTools Pro — Pagamento único",
      "gate.reason": "As Estações e o Relatório Global são liberados com um pagamento único.",
      "gate.perk1": "3 Estações conectadas: Acústica de Sala, Tempo/Onda/Fase e Cadeia de Sinal.",
      "gate.perk2": "Alertas técnicos cruzados: detecção automática de problemas e margens críticas.",
      "gate.perk3": "Relatório Global imprimível: consolida sua sessão em uma visão pronta para PDF ou impressão.",
      "gate.buy": "Comprar WavingTools Pro — {price} (pagamento único)",
      "gate.buy_hint": "Depois de pagar, a chave de licença chega por e-mail. Cole-a abaixo para liberar.",
      "gate.key_label": "Chave de licença",
      "gate.key_ph": "Cole sua chave de licença",
      "gate.cancel": "Continuar nas calculadoras",
      "gate.cancel_locked": "Voltar às calculadoras",
      "gate.submit": "Ativar Pro",
      "gate.checking": "Verificando sua chave…",
      "gate.ok": "Pro liberado! Obrigado.",
      "gate.err_empty": "Informe sua chave de licença.",
      "gate.err_invalid": "Essa chave não é válida. Verifique se há erros de digitação ou fale com o suporte.",
      "gate.err_revoked": "Esta licença não está mais ativa (reembolsada ou revogada).",
      "gate.err_expired": "Esta licença expirou.",
      "gate.err_wrong_product": "Esta chave pertence a outro produto.",
      "gate.err_network": "Não foi possível verificar a chave agora. Verifique sua conexão e tente novamente.",
      "gate.err_config": "O pagamento ainda não está configurado. Tente novamente mais tarde.",
      "gate.default_reason": "Este recurso faz parte do WavingTools Pro (pagamento único).",
      "gate.locked_reason": "Esta Estação faz parte do WavingTools Pro. Libere-a com um pagamento único.",
      "gate.expired_notice": "Sua licença Pro não está mais ativa.",
    },
    it: {
      "gate.title": "WavingTools Pro — Pagamento unico",
      "gate.reason": "Le Stazioni e il Report Globale si sbloccano con un pagamento unico.",
      "gate.perk1": "3 Stazioni collegate: Acustica della sala, Tempo/Onda/Fase e Catena del segnale.",
      "gate.perk2": "Avvisi tecnici incrociati: rilevamento automatico di problemi e margini critici.",
      "gate.perk3": "Report Globale stampabile: riunisce la tua sessione in una vista pronta per PDF o stampa.",
      "gate.buy": "Acquista WavingTools Pro — {price} (pagamento unico)",
      "gate.buy_hint": "Dopo il pagamento, la chiave di licenza arriva via email. Incollala qui sotto per sbloccare.",
      "gate.key_label": "Chiave di licenza",
      "gate.key_ph": "Incolla la tua chiave di licenza",
      "gate.cancel": "Continua con i calcolatori",
      "gate.cancel_locked": "Torna ai calcolatori",
      "gate.submit": "Attiva Pro",
      "gate.checking": "Verifica della chiave in corso…",
      "gate.ok": "Pro sbloccato! Grazie.",
      "gate.err_empty": "Inserisci la tua chiave di licenza.",
      "gate.err_invalid": "Questa chiave non è valida. Controlla che non ci siano errori di battitura o contatta il supporto.",
      "gate.err_revoked": "Questa licenza non è più attiva (rimborsata o revocata).",
      "gate.err_expired": "Questa licenza è scaduta.",
      "gate.err_wrong_product": "Questa chiave appartiene a un altro prodotto.",
      "gate.err_network": "Impossibile verificare la chiave ora. Controlla la connessione e riprova.",
      "gate.err_config": "I pagamenti non sono ancora configurati. Riprova più tardi.",
      "gate.default_reason": "Questa funzione fa parte di WavingTools Pro (pagamento unico).",
      "gate.locked_reason": "Questa Stazione fa parte di WavingTools Pro. Sbloccala con un pagamento unico.",
      "gate.expired_notice": "La tua licenza Pro non è più attiva.",
    },
    ja: {
      "gate.title": "WavingTools Pro — 買い切りプラン",
      "gate.reason": "ステーションとグローバルレポートは、1回の支払いで利用できます。",
      "gate.perk1": "連携する3つのステーション: ルームアコースティック、時間・波・位相、シグナルチェーン。",
      "gate.perk2": "相互チェックされる技術アラート: 問題や危険な余裕度を自動で検出します。",
      "gate.perk3": "印刷できるグローバルレポート: セッションをPDFや印刷に適した1つのビューにまとめます。",
      "gate.buy": "WavingTools Pro を購入 — {price} (買い切り)",
      "gate.buy_hint": "お支払い後、ライセンスキーがメールで届きます。下に貼り付けてロックを解除してください。",
      "gate.key_label": "ライセンスキー",
      "gate.key_ph": "ライセンスキーを貼り付け",
      "gate.cancel": "計算ツールに戻る",
      "gate.cancel_locked": "計算ツールに戻る",
      "gate.submit": "Proを有効にする",
      "gate.checking": "キーを確認しています…",
      "gate.ok": "Proが有効になりました。ありがとうございます！",
      "gate.err_empty": "ライセンスキーを入力してください。",
      "gate.err_invalid": "このキーは無効です。入力ミスがないか確認するか、サポートにお問い合わせください。",
      "gate.err_revoked": "このライセンスは無効になっています (返金または取り消し)。",
      "gate.err_expired": "このライセンスは有効期限が切れています。",
      "gate.err_wrong_product": "このキーは別の製品のものです。",
      "gate.err_network": "現在キーを確認できません。接続を確認してもう一度お試しください。",
      "gate.err_config": "決済はまだ設定されていません。後でもう一度お試しください。",
      "gate.default_reason": "この機能は WavingTools Pro (買い切りプラン) に含まれます。",
      "gate.locked_reason": "このステーションは WavingTools Pro に含まれます。1回のお支払いでロックを解除できます。",
      "gate.expired_notice": "Proライセンスは無効になっています。",
    },
  };
  const I18N = window.WavingI18N;
  if (I18N && I18N.extend) I18N.extend(GATE_DICT);
  const cfg = window.WAVING_CONFIG || {};
  const gt = (key, vars) => {
    const v = Object.assign({ price: cfg.priceLabel || '' }, vars || {});
    return I18N ? I18N.tr(key, v) : (GATE_DICT.en[key] || key);
  };

  const bridge = window.WavingBridge;
  if (!bridge) return;

  const API_URL = (cfg.apiUrl || '/api/validate-license');
  let currentContext = null;

  // ---------- Estado de licencia ----------
  function meta() {
    const state = bridge.loadState();
    return (state && state.meta) || {};
  }

  /** Pro = hay una clave que ya fue validada por el servidor. Un isPro viejo sin clave no vale. */
  function hasProAccess() {
    const m = meta();
    return Boolean(m.isPro && m.proLicenseKey);
  }

  function grantProAccess(licenseKey, extra = {}) {
    const now = new Date().toISOString();
    return bridge.updateSection('meta', Object.assign({
      isPro: true,
      proLicenseKey: String(licenseKey).trim(),
      proActivatedAt: meta().proActivatedAt || now,
      proLastCheckedAt: now
    }, extra));
  }

  function revokeProAccess() {
    return bridge.updateSection('meta', { isPro: false, proLicenseKey: '', proLastCheckedAt: null });
  }

  /**
   * Consulta al servidor. Devuelve { valid: true } | { valid: false, reason } | { error: 'network'|'config' }.
   */
  async function validateKey(key) {
    let response;
    try {
      response = await fetch(API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key })
      });
    } catch (_) {
      return { error: 'network' };
    }
    let data = null;
    try { data = await response.json(); } catch (_) { /* ignorado */ }
    if (response.status === 500 && data && data.reason === 'not_configured') return { error: 'config' };
    if (!data || response.status === 502 || response.status >= 500) return { error: 'network' };
    if (data.valid === true) return { valid: true, expiresAt: data.expiresAt || null };
    return { valid: false, reason: data.reason || 'invalid' };
  }

  /** Revalida en segundo plano si pasó el tiempo configurado. Solo revoca ante un "no válida" definitivo. */
  async function revalidateIfStale() {
    if (!hasProAccess()) return;
    const m = meta();
    const maxAgeMs = (cfg.revalidateAfterHours || 24) * 3600 * 1000;
    const last = m.proLastCheckedAt ? Date.parse(m.proLastCheckedAt) : 0;
    if (Date.now() - last < maxAgeMs) return;
    const result = await validateKey(m.proLicenseKey);
    if (result.valid) {
      bridge.updateSection('meta', { proLastCheckedAt: new Date().toISOString() });
    } else if (result.valid === false) {
      revokeProAccess();
      window.dispatchEvent(new CustomEvent('waving:license-revoked', { detail: { reason: result.reason } }));
    }
  }

  // ---------- Aviso / formulario ----------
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
      #wt-pro-modal-card .wt-pro-buy { display: block; text-align: center; margin: 0 0 0.9rem; padding: 0.7rem 1rem; border-radius: 8px; background: #38bdf8; color: #082f49; font-weight: 700; text-decoration: none; }
      #wt-pro-modal-card .wt-pro-buy:hover { background: #7dd3fc; }
      #wt-pro-modal-card .wt-pro-hint { margin: 0.35rem 0 0.9rem; font-size: 0.82rem; color: #94a3b8; }
      #wt-pro-modal-card .wt-pro-msg { min-height: 1.2rem; margin: 0.4rem 0 0; font-size: 0.85rem; color: #fca5a5; }
      #wt-pro-modal-card .wt-pro-msg.is-ok { color: #86efac; }
      html.wt-locked body { visibility: hidden; }
      html.wt-locked #wt-pro-modal-backdrop { visibility: visible; }
`;
    document.head.appendChild(style);

    const buyUrl = cfg.checkoutUrl || '';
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
        ${buyUrl ? `<a id="wt-pro-buy" class="wt-pro-buy" href="${buyUrl}" target="_blank" rel="noopener">${gt('gate.buy')}</a>
        <p class="wt-pro-hint" data-i18n="gate.buy_hint">${gt('gate.buy_hint')}</p>` : ''}
        <form id="wt-pro-checkout-form" class="wt-pro-form" novalidate>
          <label>
            <span data-i18n="gate.key_label">${gt('gate.key_label')}</span>
            <input id="wt-pro-key" type="text" autocomplete="off" spellcheck="false" placeholder="${gt('gate.key_ph')}" data-i18n-attr="placeholder:gate.key_ph" />
          </label>
          <p id="wt-pro-msg" class="wt-pro-msg" role="status" aria-live="polite"></p>
          <div class="wt-pro-actions">
            <button id="wt-pro-cancel" type="button" class="wt-btn-secondary" data-i18n="gate.cancel">${gt('gate.cancel')}</button>
            <button id="wt-pro-submit" type="submit" class="wt-btn-primary" data-i18n="gate.submit">${gt('gate.submit')}</button>
          </div>
        </form>
      </div>
    `;
    document.body.appendChild(backdrop);

    backdrop.addEventListener('click', (ev) => {
      if (ev.target === backdrop && !(currentContext && currentContext.locked)) closePaywallModal();
    });

    document.getElementById('wt-pro-cancel')?.addEventListener('click', () => {
      if (currentContext && currentContext.locked) {
        window.location.href = currentContext.backUrl || '../index.html';
      } else {
        closePaywallModal();
      }
    });

    document.getElementById('wt-pro-checkout-form')?.addEventListener('submit', onSubmitKey);
  }

  function setMessage(text, ok) {
    const el = document.getElementById('wt-pro-msg');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('is-ok', Boolean(ok));
  }

  async function onSubmitKey(ev) {
    ev.preventDefault();
    const input = document.getElementById('wt-pro-key');
    const submit = document.getElementById('wt-pro-submit');
    const key = (input?.value || '').trim();
    if (!key) { setMessage(gt('gate.err_empty')); return; }

    submit.disabled = true;
    setMessage(gt('gate.checking'));
    const result = await validateKey(key);
    submit.disabled = false;

    if (result.valid) {
      grantProAccess(key);
      setMessage(gt('gate.ok'), true);
      const pendingFn = currentContext?.onUnlocked;
      const wasLocked = Boolean(currentContext?.locked);
      setTimeout(() => {
        closePaywallModal();
        if (wasLocked) {
          document.documentElement.classList.remove('wt-locked');
        }
        if (typeof pendingFn === 'function') pendingFn();
        window.dispatchEvent(new CustomEvent('waving:license-granted'));
      }, 600);
      return;
    }
    if (result.error === 'config') return setMessage(gt('gate.err_config'));
    if (result.error) return setMessage(gt('gate.err_network'));
    const known = ['revoked', 'expired', 'wrong_product'];
    setMessage(gt('gate.err_' + (known.includes(result.reason) ? result.reason : 'invalid')));
  }

  function openPaywallModal({ reason = '', onUnlocked = null, locked = false, backUrl = '' } = {}) {
    ensureModalDom();
    currentContext = { onUnlocked, locked, backUrl };

    const reasonEl = document.getElementById('wt-pro-modal-reason');
    if (reasonEl) {
      // Texto por defecto traducible; si llega un motivo concreto se muestra tal cual
      if (reason) {
        reasonEl.removeAttribute('data-i18n');
        reasonEl.textContent = reason;
      } else {
        reasonEl.setAttribute('data-i18n', locked ? 'gate.locked_reason' : 'gate.reason');
        reasonEl.textContent = gt(locked ? 'gate.locked_reason' : 'gate.reason');
      }
    }
    const cancel = document.getElementById('wt-pro-cancel');
    if (cancel) {
      const k = locked ? 'gate.cancel_locked' : 'gate.cancel';
      cancel.setAttribute('data-i18n', k);
      cancel.textContent = gt(k);
    }
    setMessage('');
    if (I18N && I18N.apply) I18N.apply();

    document.getElementById('wt-pro-modal-backdrop')?.classList.add('is-open');
    setTimeout(() => document.getElementById('wt-pro-key')?.focus(), 50);
  }

  function closePaywallModal() {
    currentContext = null;
    document.getElementById('wt-pro-modal-backdrop')?.classList.remove('is-open');
  }

  /**
   * Ejecuta `onAllowed` si el usuario tiene Pro; de lo contrario abre el aviso de pago único.
   */
  function guardProFeature({ reason = '', onAllowed = null, onBlocked = null } = {}) {
    if (hasProAccess()) {
      if (typeof onAllowed === 'function') onAllowed();
      return true;
    }
    if (typeof onBlocked === 'function') {
      onBlocked();
    } else {
      openPaywallModal({ reason: reason || gt('gate.default_reason'), onUnlocked: onAllowed });
    }
    return false;
  }

  /**
   * Candado de página completa para las Estaciones: sin Pro, el contenido queda oculto
   * y solo se ve el aviso (que no se puede cerrar). Con Pro, revalida en segundo plano.
   */
  function lockPageUnlessPro({ backUrl = '../index.html', reason = '' } = {}) {
    if (hasProAccess()) {
      document.documentElement.classList.remove('wt-locked');
      revalidateIfStale();
      return true;
    }
    ensureModalDom();
    document.documentElement.classList.add('wt-locked');
    openPaywallModal({ locked: true, backUrl, reason });
    return false;
  }

  // Si una revalidación detecta una licencia revocada, se vuelve a bloquear la página abierta
  window.addEventListener('waving:license-revoked', () => {
    if (document.documentElement.hasAttribute('data-wt-station')) lockPageUnlessPro({ reason: gt('gate.expired_notice') });
  });
  window.addEventListener('waving:langchange', () => {
    const buy = document.getElementById('wt-pro-buy');
    if (buy) buy.textContent = gt('gate.buy');
  });

  window.WavingProGate = {
    hasProAccess,
    grantProAccess,
    revokeProAccess,
    validateKey,
    revalidateIfStale,
    openPaywallModal,
    closePaywallModal,
    guardProFeature,
    lockPageUnlessPro
  };
})(window, document);
