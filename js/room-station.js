/**
 * WavingTools - Conexión DOM para la Estación de Acústica de Sala.
 * Sincroniza inputs <-> WavingBridge <-> RoomStationEngine.
 */
(function (window, document) {
  'use strict';

  const bridge = window.WavingBridge;
  const engine = window.RoomStationEngine;

  if (!bridge || !engine) return;

  const STORAGE_KEY = 'wavingtools_session_v1';

  const SBIR_FIELD_MAP = {
    spkX: 'inp-spk-x',
    spkY: 'inp-spk-y',
    spkZ: 'inp-spk-z',
    lisX: 'inp-lis-x',
    lisY: 'inp-lis-y',
    lisZ: 'inp-lis-z',
    deskHeight: 'inp-desk-height',
    subMode: 'inp-sub-mode',
    xoFreq: 'inp-xo-freq',
    subX: 'inp-sub-x',
    subY: 'inp-sub-y',
    subDist: 'inp-sub-dist'
  };

  const SBIR_LENGTH_KEYS = [
    'spkX',
    'spkY',
    'spkZ',
    'lisX',
    'lisY',
    'lisZ',
    'deskHeight',
    'subX',
    'subY',
    'subDist'
  ];

  const LENGTH_KEYS = [
    'length',
    'width',
    'height',
    'dFront',
    'dSide',
    'dFloorCeil',
    'listenDist',
    ...SBIR_LENGTH_KEYS
  ];

  let isSyncing = false;

  const els = {
    unit: document.getElementById('station-unit'),
    temp: document.getElementById('station-temp'),
    clearBtn: document.getElementById('btn-clear-room'),
    length: document.getElementById('inp-length'),
    width: document.getElementById('inp-width'),
    height: document.getElementById('inp-height'),
    alpha: document.getElementById('inp-alpha'),
    dFront: document.getElementById('inp-d-front'),
    dSide: document.getElementById('inp-d-side'),
    dFloorCeil: document.getElementById('inp-d-floor-ceil'),
    listenDist: document.getElementById('inp-listen-dist'),
    sbir: Object.fromEntries(
      Object.entries(SBIR_FIELD_MAP).map(([key, id]) => [key, document.getElementById(id)])
    ),
    planCanvas: document.getElementById('room-plan-canvas'),
    planMetrics: document.getElementById('out-plan-metrics'),
    speed: document.getElementById('out-speed'),
    volume: document.getElementById('out-volume'),
    sabine: document.getElementById('out-sabine'),
    eyring: document.getElementById('out-eyring'),
    rt60Note: document.getElementById('out-rt60-note'),
    alerts: document.getElementById('out-alerts'),
    modes: document.getElementById('out-modes'),
    sbirOut: document.getElementById('out-sbir')
  };

  function formatNum(val, decimals = 2) {
    if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) return '';
    return Number(val).toFixed(decimals).replace(/\.?0+$/, '');
  }

  function setUnitLabels(unit) {
    document.querySelectorAll('.unit-label').forEach((span) => {
      span.textContent = unit;
    });
  }

  function hydrateSbirFields(section = {}) {
    Object.keys(SBIR_FIELD_MAP).forEach((key) => {
      const inputEl = els.sbir[key];
      if (!inputEl) return;
      const val = section[key];

      if (key === 'subMode') {
        inputEl.value = val === null || val === undefined ? '' : String(val);
      } else {
        inputEl.value = formatNum(val, 2);
      }
    });
  }

  function hydrateFromBridge() {
    const { meta, section } = bridge.getNormalizedSection('room', LENGTH_KEYS);
    const unit = meta.unit || 'm';

    if (els.unit) els.unit.value = unit;
    if (els.temp) els.temp.value = meta.tempC ?? 20;
    setUnitLabels(unit);

    if (els.length) els.length.value = formatNum(section.length, 2);
    if (els.width) els.width.value = formatNum(section.width, 2);
    if (els.height) els.height.value = formatNum(section.height, 2);
    if (els.alpha) els.alpha.value = section.meanAlpha != null ? formatNum(section.meanAlpha, 2) : '';
    if (els.dFront) els.dFront.value = formatNum(section.dFront, 2);
    if (els.dSide) els.dSide.value = formatNum(section.dSide, 2);
    if (els.dFloorCeil) els.dFloorCeil.value = formatNum(section.dFloorCeil, 2);
    if (els.listenDist) els.listenDist.value = formatNum(section.listenDist, 2);

    hydrateSbirFields(section);
  }

  function parseOptionalNumber(inputEl) {
    if (!inputEl) return null;
    const raw = String(inputEl.value ?? '').trim().replace(',', '.');
    if (raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  }

  function collectSbirPatch() {
    const patch = {};
    Object.keys(SBIR_FIELD_MAP).forEach((key) => {
      const inputEl = els.sbir[key];
      if (!inputEl) return;

      if (key === 'subMode') {
        patch[key] = inputEl.value === '' ? null : inputEl.value;
      } else {
        patch[key] = parseOptionalNumber(inputEl);
      }
    });
    return patch;
  }

  function persistInputsToBridge() {
    const unit = els.unit && els.unit.value === 'ft' ? 'ft' : 'm';
    const tempVal = els.temp ? Number(els.temp.value) : 20;
    const tempC = Number.isFinite(tempVal) ? tempVal : 20;

    bridge.updateSection('meta', { unit, tempC });
    bridge.updateSection('room', {
      length: parseOptionalNumber(els.length),
      width: parseOptionalNumber(els.width),
      height: parseOptionalNumber(els.height),
      meanAlpha: parseOptionalNumber(els.alpha),
      dFront: parseOptionalNumber(els.dFront),
      dSide: parseOptionalNumber(els.dSide),
      dFloorCeil: parseOptionalNumber(els.dFloorCeil),
      listenDist: parseOptionalNumber(els.listenDist),
      ...collectSbirPatch()
    });
    bridge.includeInReport('room');
  }

  function renderPlanMetrics(data, unit) {
    if (!els.planMetrics) return;
    const {
      hasRoom,
      width,
      spkX,
      spkY,
      lisX,
      lisY,
      subActive,
      subX,
      subY
    } = data;

    if (!hasRoom || !Number.isFinite(width) || width <= 0) {
      els.planMetrics.innerHTML = `
        <div class="plan-metric-box"><span class="muted">Simetría monitores (L/R)</span><strong>Completá Lx y Ly</strong></div>
        <div class="plan-metric-box"><span class="muted">Simetría escucha (eje central)</span><strong>—</strong></div>
        <div class="plan-metric-box"><span class="muted">Distancia a paredes (L / R)</span><strong>—</strong></div>
        <div class="plan-metric-box"><span class="muted">Triángulo estéreo</span><strong>—</strong></div>
      `;
      return;
    }

    const centerY = width / 2;

    let spkSymText = 'Sin datos de monitor';
    if (Number.isFinite(spkY)) {
      const rightY = width - spkY;
      const diffLR = Math.abs(rightY - spkY);
      const offsetCenter = Math.abs(spkY - centerY);
      spkSymText =
        diffLR < 0.02
          ? `Simétrico (Δ ${formatNum(diffLR, 2)} ${unit})`
          : `Asimetría L/R: ${formatNum(diffLR, 2)} ${unit} (eje: ${formatNum(offsetCenter, 2)} ${unit})`;
    }

    let lisSymText = 'Sin datos de escucha';
    if (Number.isFinite(lisY)) {
      const devCenter = lisY - centerY;
      const sideLabel = Math.abs(devCenter) < 0.02 ? 'Centrado' : devCenter < 0 ? 'Cargado a Izq.' : 'Cargado a Der.';
      lisSymText = `${sideLabel} (${formatNum(Math.abs(devCenter), 2)} ${unit} del eje)`;
    }

    const wallParts = [];
    if (Number.isFinite(spkX)) wallParts.push(`Frontal: ${formatNum(spkX, 2)} ${unit}`);
    if (Number.isFinite(spkY)) {
      const rWall = Math.max(0, width - spkY);
      wallParts.push(`Lat. I/D: ${formatNum(spkY, 2)} / ${formatNum(rWall, 2)} ${unit}`);
    }
    if (subActive && Number.isFinite(subX) && Number.isFinite(subY)) {
      wallParts.push(`Sub: (${formatNum(subX, 2)}, ${formatNum(subY, 2)}) ${unit}`);
    }
    const wallsText = wallParts.length ? wallParts.join(' · ') : 'Sin coordenadas';

    let triText = '—';
    if (Number.isFinite(spkX) && Number.isFinite(spkY) && Number.isFinite(lisX) && Number.isFinite(lisY)) {
      const rightY = width - spkY;
      const dL = Math.hypot(lisX - spkX, lisY - spkY);
      const dR = Math.hypot(lisX - spkX, lisY - rightY);
      const baseLR = Math.abs(rightY - spkY);
      triText = `L: ${formatNum(dL, 2)} · R: ${formatNum(dR, 2)} · Base: ${formatNum(baseLR, 2)} ${unit}`;
    }

    els.planMetrics.innerHTML = `
      <div class="plan-metric-box"><span class="muted">Simetría monitores (L/R)</span><strong>${spkSymText}</strong></div>
      <div class="plan-metric-box"><span class="muted">Simetría escucha (eje central)</span><strong>${lisSymText}</strong></div>
      <div class="plan-metric-box"><span class="muted">Distancias de referencia</span><strong>${wallsText}</strong></div>
      <div class="plan-metric-box"><span class="muted">Triángulo estéreo</span><strong>${triText}</strong></div>
    `;
  }

  function renderRoomPlan() {
    const canvas = els.planCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { meta, section } = bridge.getNormalizedSection('room', LENGTH_KEYS);
    const unit = meta.unit || 'm';

    const length = Number(section.length);
    const width = Number(section.width);
    const spkX = Number.isFinite(Number(section.spkX)) ? Number(section.spkX) : Number(section.dFront);
    const spkY = Number.isFinite(Number(section.spkY)) ? Number(section.spkY) : Number(section.dSide);
    const lisX = Number.isFinite(Number(section.lisX)) ? Number(section.lisX) : null;
    const lisY = Number.isFinite(Number(section.lisY)) ? Number(section.lisY) : null;
    const subActive = section.subMode === 'on';
    const subX = Number.isFinite(Number(section.subX)) ? Number(section.subX) : null;
    const subY = Number.isFinite(Number(section.subY)) ? Number(section.subY) : null;

    console.log('renderRoomPlan:', {
      length,
      width,
      spkX,
      spkY,
      lisX,
      lisY,
      subActive,
      subX,
      subY
    });

    const hasRoom = Number.isFinite(length) && length > 0 && Number.isFinite(width) && width > 0;
    const w = canvas.width;
    const h = canvas.height;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, w, h);

    if (!hasRoom) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Ingresá Largo (Lx) y Ancho (Ly) en la sala o desde SBIR para ver la planta 2D.', w / 2, h / 2);
      renderPlanMetrics({ hasRoom: false }, unit);
      return;
    }

    const padX = 76;
    const padY = 64;
    const availW = w - padX * 2;
    const availH = h - padY * 2;
    const scale = Math.min(availW / length, availH / width);

    const roomPxW = length * scale;
    const roomPxH = width * scale;
    const originX = (w - roomPxW) / 2;
    const originY = (h - roomPxH) / 2;

    const toPx = (xMeters, yMeters) => ({
      px: originX + xMeters * scale,
      py: originY + yMeters * scale
    });

    const step = unit === 'ft' ? 2 : 0.5;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (let gx = step; gx < length; gx += step) {
      const p = toPx(gx, 0);
      ctx.beginPath();
      ctx.moveTo(p.px, originY);
      ctx.lineTo(p.px, originY + roomPxH);
      ctx.stroke();
    }
    for (let gy = step; gy < width; gy += step) {
      const p = toPx(0, gy);
      ctx.beginPath();
      ctx.moveTo(originX, p.py);
      ctx.lineTo(originX + roomPxW, p.py);
      ctx.stroke();
    }

    const centerLineY = originY + (width / 2) * scale;
    ctx.save();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
    ctx.beginPath();
    ctx.moveTo(originX - 16, centerLineY);
    ctx.lineTo(originX + roomPxW + 16, centerLineY);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.strokeRect(originX, originY, roomPxW, roomPxH);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`FRENTE (x = 0) · Lx = ${formatNum(length, 2)} ${unit}`, originX + roomPxW / 2, originY - 14);
    ctx.fillText(`FONDO (x = ${formatNum(length, 2)} ${unit})`, originX + roomPxW / 2, originY + roomPxH + 22);

    ctx.save();
    ctx.translate(originX - 20, originY + roomPxH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(`IZQUIERDA (y = 0) · Ly = ${formatNum(width, 2)} ${unit}`, 0, 0);
    ctx.restore();

    ctx.save();
    ctx.translate(originX + roomPxW + 22, originY + roomPxH / 2);
    ctx.rotate(Math.PI / 2);
    ctx.fillText(`DERECHA (y = ${formatNum(width, 2)} ${unit})`, 0, 0);
    ctx.restore();

    const hasSpk = Number.isFinite(spkX) && Number.isFinite(spkY);
    const hasLis = Number.isFinite(lisX) && Number.isFinite(lisY);

    let ptL = null;
    let ptR = null;
    if (hasSpk) {
      const rightY = width - spkY;
      ptL = toPx(spkX, spkY);
      ptR = toPx(spkX, rightY);

      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.beginPath();
      ctx.moveTo(originX, ptL.py);
      ctx.lineTo(ptL.px, ptL.py);
      ctx.moveTo(ptL.px, originY);
      ctx.lineTo(ptL.px, ptL.py);
      ctx.stroke();
      ctx.restore();
    }

    const ptLis = hasLis ? toPx(lisX, lisY) : null;

    if (ptL && ptR && ptLis) {
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ptL.px, ptL.py);
      ctx.lineTo(ptR.px, ptR.py);
      ctx.lineTo(ptLis.px, ptLis.py);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (subActive && Number.isFinite(subX) && Number.isFinite(subY)) {
      const ptSub = toPx(subX, subY);
      ctx.fillStyle = 'rgba(245, 158, 11, 0.2)';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2;
      ctx.fillRect(ptSub.px - 9, ptSub.py - 9, 18, 18);
      ctx.strokeRect(ptSub.px - 9, ptSub.py - 9, 18, 18);
      ctx.fillStyle = '#fbbf24';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('SUB', ptSub.px + 13, ptSub.py + 4);
    }

    if (ptL && ptR) {
      [
        { pt: ptL, tag: 'L' },
        { pt: ptR, tag: 'R' }
      ].forEach(({ pt, tag }) => {
        ctx.beginPath();
        ctx.arc(pt.px, pt.py, 8, 0, Math.PI * 2);
        ctx.fillStyle = '#38bdf8';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#082f49';
        ctx.stroke();

        ctx.fillStyle = '#e0f2fe';
        ctx.font = '700 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`MON ${tag}`, pt.px, pt.py - 13);
      });
    }

    if (ptLis) {
      ctx.beginPath();
      ctx.arc(ptLis.px, ptLis.py, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#22c55e';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#052e16';
      ctx.stroke();

      ctx.fillStyle = '#bbf7d0';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ESCUCHA', ptLis.px, ptLis.py + 21);
    }

    renderPlanMetrics(
      { hasRoom: true, width, spkX, spkY, lisX, lisY, subActive, subX, subY },
      unit
    );
  }
  function renderResults(evaluation) {
    const unit = evaluation.unit;
    const speedUnit = unit === 'ft' ? 'ft/s' : 'm/s';
    const volUnit = unit === 'ft' ? 'ft³' : 'm³';

    if (els.speed) els.speed.textContent = `${evaluation.speedOfSound} ${speedUnit}`;

    if (evaluation.rt60) {
      const volDisplay =
        unit === 'ft'
          ? (evaluation.rt60.volumeM3 / 0.028316846592).toFixed(1)
          : evaluation.rt60.volumeM3;
      if (els.volume) els.volume.textContent = `${volDisplay} ${volUnit}`;
      if (els.sabine) els.sabine.textContent = evaluation.rt60.sabineSec != null ? `${evaluation.rt60.sabineSec} s` : '—';
      if (els.eyring) els.eyring.textContent = evaluation.rt60.eyringSec != null ? `${evaluation.rt60.eyringSec} s` : '—';
      if (els.rt60Note) {
        els.rt60Note.textContent =
          evaluation.rt60.meanAlpha != null
            ? `Coeficiente medio considerado: ᾱ = ${evaluation.rt60.meanAlpha}.`
            : 'Completá ᾱ para obtener los tiempos Sabine y Eyring.';
      }
    } else {
      if (els.volume) els.volume.textContent = '—';
      if (els.sabine) els.sabine.textContent = '—';
      if (els.eyring) els.eyring.textContent = '—';
    }

    if (els.modes) {
      if (!evaluation.modes.length) {
        els.modes.innerHTML = '<div class="muted">Completá largo, ancho y alto para listar modos.</div>';
      } else {
        els.modes.innerHTML = evaluation.modes
          .slice(0, 15)
          .map(
            (m) => `
            <div class="mode-item">
              <strong>${m.freqHz} Hz</strong> — Modo ${m.label} <span class="muted">(${m.type})</span>
            </div>
          `
          )
          .join('');
      }
    }

    if (els.sbirOut) {
      if (!evaluation.boundaries.length) {
        els.sbirOut.innerHTML = '<div class="muted">Ingresá distancias a fronteras para ver cancelaciones y refuerzos.</div>';
      } else {
        els.sbirOut.innerHTML = evaluation.boundaries
          .map((b) => {
            const nullsText = b.nulls.length ? b.nulls.slice(0, 4).join(' Hz, ') + ' Hz' : '—';
            const peaksText = b.peaks.length ? b.peaks.slice(0, 4).join(' Hz, ') + ' Hz' : '—';
            return `
              <div class="sbir-item">
                <div><strong>${b.boundary}</strong> (retardo ${b.delayMs} ms)</div>
                <div class="muted">Valles (cancelación): ${nullsText}</div>
                <div class="muted">Picos (refuerzo): ${peaksText}</div>
              </div>
            `;
          })
          .join('');
      }
    }

    if (els.alerts) {
      if (!evaluation.alerts.length) {
        els.alerts.innerHTML = '<div class="muted">Sin alertas activas con los datos actuales.</div>';
      } else {
        els.alerts.innerHTML = evaluation.alerts
          .map(
            (a) => `
            <div class="alert-item ${a.severity}">
              <div><strong>${a.title}</strong></div>
              <div class="muted">${a.detail}</div>
            </div>
          `
          )
          .join('');
      }
    }

    renderRoomPlan();
  }

  function recalculateAndRender() {
    if (isSyncing) return;
    persistInputsToBridge();
    const evaluation = engine.evaluateRoomStation();
    renderResults(evaluation);
  }

  function syncFromBridge() {
    if (isSyncing) return;
    isSyncing = true;
    try {
      hydrateFromBridge();
      renderResults(engine.evaluateRoomStation());
    } finally {
      isSyncing = false;
    }
  }

  function bindEvents() {
    if (els.unit) {
      els.unit.addEventListener('change', () => {
        const nextUnit = els.unit.value === 'ft' ? 'ft' : 'm';
        bridge.setActiveUnit(nextUnit);
        syncFromBridge();
      });
    }

    const allInputs = [
      els.temp,
      els.length,
      els.width,
      els.height,
      els.alpha,
      els.dFront,
      els.dSide,
      els.dFloorCeil,
      els.listenDist,
      ...Object.values(els.sbir)
    ].filter(Boolean);

    allInputs.forEach((input) => {
      input.addEventListener('input', recalculateAndRender);
      input.addEventListener('change', recalculateAndRender);
    });

    if (els.clearBtn) {
      els.clearBtn.addEventListener('click', () => {
        const clearedSbir = Object.fromEntries(
          Object.keys(SBIR_FIELD_MAP).map((key) => [key, null])
        );

        bridge.updateSection('room', {
          length: null,
          width: null,
          height: null,
          meanAlpha: null,
          dFront: null,
          dSide: null,
          dFloorCeil: null,
          listenDist: null,
          ...clearedSbir
        });
        syncFromBridge();
      });
    }

    window.addEventListener('storage', (event) => {
      if (event.key === STORAGE_KEY) {
        syncFromBridge();
      }
    });

    window.addEventListener('focus', syncFromBridge);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        syncFromBridge();
      }
    });

    window.addEventListener('resize', renderRoomPlan);
  }

  document.addEventListener('DOMContentLoaded', () => {
    hydrateFromBridge();
    bindEvents();
    renderResults(engine.evaluateRoomStation());
  });
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    hydrateFromBridge();
    bindEvents();
    renderResults(engine.evaluateRoomStation());
  }
})(window, document);
