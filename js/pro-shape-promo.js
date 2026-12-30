/* WavingTools - Aviso Pro "forma personalizada de la sala" en las calculadoras gratuitas con dimensiones de sala */
(function (window, document) {
  'use strict';

  const COPY = {
    en: {
      title: 'Is your room not a perfect rectangle?',
      body: 'With Pro you draw the real floor plan (L-shapes, angled walls, cut corners) in the Room Station, and it computes the room modes and the boundary response (SBIR) for that shape. One-time {price}, no subscription, {days}-day refund.',
      bodyPro: 'You have Pro: draw the real floor plan of your room in the Room Station and get modes and SBIR for that shape.',
      btn: 'See the Room Station (free preview)',
      btnPro: 'Open the Room Station'
    },
    es: {
      title: '¿Tu sala no es un rectángulo perfecto?',
      body: 'Con Pro dibujás la planta real (en L, paredes en ángulo, esquinas cortadas) en la Room Station, y calcula los modos de sala y la respuesta de fronteras (SBIR) para esa forma. Pago único de {price}, sin suscripción, reembolso de {days} días.',
      bodyPro: 'Tenés Pro: dibujá la planta real de tu sala en la Room Station y obtené modos y SBIR para esa forma.',
      btn: 'Ver la Room Station (preview gratis)',
      btnPro: 'Abrir la Room Station'
    },
    pt: {
      title: 'Sua sala não é um retângulo perfeito?',
      body: 'Com o Pro você desenha a planta real (em L, paredes inclinadas, cantos cortados) na Room Station, que calcula os modos da sala e a resposta de fronteiras (SBIR) para essa forma. Pagamento único de {price}, sem assinatura, reembolso de {days} dias.',
      bodyPro: 'Você tem Pro: desenhe a planta real da sua sala na Room Station e obtenha modos e SBIR para essa forma.',
      btn: 'Ver a Room Station (preview grátis)',
      btnPro: 'Abrir a Room Station'
    },
    it: {
      title: 'La tua stanza non è un rettangolo perfetto?',
      body: 'Con Pro disegni la pianta reale (a L, pareti oblique, angoli tagliati) nella Room Station, che calcola i modi della stanza e la risposta dei confini (SBIR) per quella forma. Pagamento unico di {price}, senza abbonamento, rimborso entro {days} giorni.',
      bodyPro: 'Hai Pro: disegna la pianta reale della tua stanza nella Room Station e ottieni modi e SBIR per quella forma.',
      btn: 'Vedi la Room Station (anteprima gratuita)',
      btnPro: 'Apri la Room Station'
    },
    ja: {
      title: 'お部屋は完全な長方形ではありませんか？',
      body: 'Proなら、ルームステーションで実際の間取り（L字、斜めの壁、角の切り欠き）を描くと、その形状でのルームモードと境界応答（SBIR）を計算します。買い切り{price}、サブスクなし、{days}日間返金可。',
      bodyPro: 'Proが有効です。ルームステーションで実際の間取りを描くと、その形状でのモードとSBIRが得られます。',
      btn: 'ルームステーションを見る（無料プレビュー）',
      btnPro: 'ルームステーションを開く'
    }
  };

  function lang() {
    if (window.WavingI18N && typeof window.WavingI18N.getLang === 'function') {
      const l = window.WavingI18N.getLang();
      if (COPY[l]) return l;
    }
    const h = (document.documentElement.lang || 'en').toLowerCase().slice(0, 2);
    return COPY[h] ? h : 'en';
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function render(box) {
    const cfg = window.WAVING_CONFIG || {};
    const gate = window.WavingProGate;
    const isPro = gate && typeof gate.hasProAccess === 'function' ? Boolean(gate.hasProAccess()) : false;
    const c = COPY[lang()];
    const body = (isPro ? c.bodyPro : c.body)
      .replace('{price}', esc(cfg.priceLabel || 'USD 15'))
      .replace('{days}', esc(cfg.refundDays || 7));
    box.innerHTML =
      '<div class="wt-shape-promo__text"><strong>' + esc(c.title) + '</strong><p>' + body + '</p></div>' +
      '<a class="wt-shape-promo__btn" href="/stations/room.html">' + esc(isPro ? c.btnPro : c.btn) + '</a>';
  }

  function mount() {
    if (document.getElementById('wt-shape-promo')) return;
    const anchor = document.getElementById('lenInput');
    const card = anchor && anchor.closest('.card');
    if (!card) return;

    if (!document.getElementById('wt-shape-promo-style')) {
      const st = document.createElement('style');
      st.id = 'wt-shape-promo-style';
      st.textContent =
        '.wt-shape-promo{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:.75rem 1rem;margin:.9rem 0;padding:.85rem 1rem;border-radius:10px;border:1px solid rgba(56,189,248,.45);background:rgba(8,47,73,.45)}' +
        '.wt-shape-promo__text{flex:1 1 320px;font-size:.9rem;color:#e2e8f0}' +
        '.wt-shape-promo__text strong{color:#38bdf8}' +
        '.wt-shape-promo__text p{margin:.25rem 0 0;line-height:1.45;color:#cbd5e1}' +
        '.wt-shape-promo__btn{flex:0 0 auto;padding:.5rem .85rem;border-radius:6px;border:1px solid #38bdf8;color:#38bdf8;background:#082f49;font-weight:600;font-size:.86rem;text-decoration:none;white-space:nowrap}' +
        '.wt-shape-promo__btn:hover{background:#0c4a6e}';
      document.head.appendChild(st);
    }
    const box = document.createElement('aside');
    box.id = 'wt-shape-promo';
    box.className = 'wt-shape-promo';
    card.insertAdjacentElement('afterend', box);
    render(box);
  }

  function refresh() {
    const box = document.getElementById('wt-shape-promo');
    if (box) render(box);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
  window.addEventListener('waving:langchange', refresh);
  window.addEventListener('wavingtools:langchange', refresh);
})(window, document);
