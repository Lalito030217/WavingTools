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
  }

  document.addEventListener('DOMContentLoaded', () => {
    hydrateFromBridge();
    bindEvents();
    renderResults(engine.evaluateRoomStation());
  });
})(window, document);
