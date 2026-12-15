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
  const LENGTH_KEYS = ['length', 'width', 'height', 'dFront', 'dSide', 'dFloorCeil', 'listenDist'];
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
    speed: document.getElementById('out-speed'),
    volume: document.getElementById('out-volume'),
    sabine: document.getElementById('out-sabine'),
    eyring: document.getElementById('out-eyring'),
    rt60Note: document.getElementById('out-rt60-note'),
    alerts: document.getElementById('out-alerts'),
    modes: document.getElementById('out-modes'),
    sbir: document.getElementById('out-sbir')
  };

  function formatNum(val, decimals = 2) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return '';
    return Number(val).toFixed(decimals).replace(/\.?0+$/, '');
  }

  function setUnitLabels(unit) {
    document.querySelectorAll('.unit-label').forEach((span) => {
      span.textContent = unit;
    });
  }

  function hydrateFromBridge() {
    const { meta, section } = bridge.getNormalizedSection('room', LENGTH_KEYS);
    const unit = meta.unit || 'm';

    els.unit.value = unit;
    els.temp.value = meta.tempC ?? 20;
    setUnitLabels(unit);

    els.length.value = formatNum(section.length, 2);
    els.width.value = formatNum(section.width, 2);
    els.height.value = formatNum(section.height, 2);
    els.alpha.value = section.meanAlpha != null ? formatNum(section.meanAlpha, 2) : '';
    els.dFront.value = formatNum(section.dFront, 2);
    els.dSide.value = formatNum(section.dSide, 2);
    els.dFloorCeil.value = formatNum(section.dFloorCeil, 2);
    els.listenDist.value = formatNum(section.listenDist, 2);
  }

  function parseOptionalNumber(inputEl) {
    if (!inputEl || inputEl.value.trim() === '') return null;
    const num = Number(inputEl.value);
    return Number.isFinite(num) ? num : null;
  }

  function persistInputsToBridge() {
    const unit = els.unit.value === 'ft' ? 'ft' : 'm';
    const tempVal = Number(els.temp.value);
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
      listenDist: parseOptionalNumber(els.listenDist)
    });
    bridge.includeInReport('room');
  }

  function renderResults(evaluation) {
    const unit = evaluation.unit;
    const speedUnit = unit === 'ft' ? 'ft/s' : 'm/s';
    const volUnit = unit === 'ft' ? 'ft³' : 'm³';

    els.speed.textContent = `${evaluation.speedOfSound} ${speedUnit}`;

    if (evaluation.rt60) {
      const volDisplay =
        unit === 'ft'
          ? (evaluation.rt60.volumeM3 / 0.028316846592).toFixed(1)
          : evaluation.rt60.volumeM3;
      els.volume.textContent = `${volDisplay} ${volUnit}`;
      els.sabine.textContent = evaluation.rt60.sabineSec != null ? `${evaluation.rt60.sabineSec} s` : '—';
      els.eyring.textContent = evaluation.rt60.eyringSec != null ? `${evaluation.rt60.eyringSec} s` : '—';
      els.rt60Note.textContent =
        evaluation.rt60.meanAlpha != null
          ? `Coeficiente medio considerado: ᾱ = ${evaluation.rt60.meanAlpha}.`
          : 'Completá ᾱ para obtener los tiempos Sabine y Eyring.';
    } else {
      els.volume.textContent = '—';
      els.sabine.textContent = '—';
      els.eyring.textContent = '—';
    }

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

    if (!evaluation.boundaries.length) {
      els.sbir.innerHTML = '<div class="muted">Ingresá distancias a fronteras para ver cancelaciones y refuerzos.</div>';
    } else {
      els.sbir.innerHTML = evaluation.boundaries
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
    els.unit.addEventListener('change', () => {
      const nextUnit = els.unit.value === 'ft' ? 'ft' : 'm';
      bridge.setActiveUnit(nextUnit);
      syncFromBridge();
    });

    [
      els.temp,
      els.length,
      els.width,
      els.height,
      els.alpha,
      els.dFront,
      els.dSide,
      els.dFloorCeil,
      els.listenDist
    ].forEach((input) => {
      input.addEventListener('input', recalculateAndRender);
    });

    els.clearBtn.addEventListener('click', () => {
      bridge.updateSection('room', {
        length: null,
        width: null,
        height: null,
        meanAlpha: null,
        dFront: null,
        dSide: null,
        dFloorCeil: null,
        listenDist: null
      });
      syncFromBridge();
    });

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
  }

  document.addEventListener('DOMContentLoaded', () => {
    hydrateFromBridge();
    bindEvents();
    renderResults(engine.evaluateRoomStation());
  });
})(window, document);
