/**
 * WavingTools - Conexión DOM para la Estación de Cadena de Señal y Potencia.
 * Sincroniza inputs <-> WavingBridge <-> SignalChainStationEngine.
 */
(function (window, document) {
  'use strict';

  const I18N = window.WavingI18N;
  const tr = (key, vars) => (I18N ? I18N.tr(key, vars) : key);

  const bridge = window.WavingBridge;
  const engine = window.SignalChainStationEngine;

  if (!bridge || !engine) return;

  const LENGTH_KEYS = ['cableLength'];

  const els = {
    unit: document.getElementById('station-unit'),
    temp: document.getElementById('station-temp'),
    clearBtn: document.getElementById('btn-clear-sc'),
    cableLen: document.getElementById('inp-cable-len'),
    material: document.getElementById('sel-material'),
    awg: document.getElementById('inp-awg'),
    mm2: document.getElementById('inp-mm2'),
    loadOhm: document.getElementById('sel-load-ohm'),
    ampDf: document.getElementById('inp-amp-df'),
    powerW: document.getElementById('inp-power-w'),
    gaugeEquiv: document.getElementById('out-gauge-equiv'),
    resOhm: document.getElementById('out-res-ohm'),
    lossDb: document.getElementById('out-loss-db'),
    lossPct: document.getElementById('out-loss-pct'),
    effDf: document.getElementById('out-eff-df'),
    thermal: document.getElementById('out-thermal'),
    scNote: document.getElementById('out-sc-note'),
    alerts: document.getElementById('out-alerts')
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
    const { meta, section } = bridge.getNormalizedSection('signalChain', LENGTH_KEYS);
    const unit = meta.unit || 'm';

    els.unit.value = unit;
    els.temp.value = meta.tempC ?? 20;
    setUnitLabels(unit);

    els.cableLen.value = section.cableLength != null ? formatNum(section.cableLength, 2) : '';
    els.material.value = section.material || 'OFC';
    els.awg.value = section.gaugeAwg != null ? formatNum(section.gaugeAwg, 1) : '';
    els.mm2.value = section.areaMm2 != null ? formatNum(section.areaMm2, 2) : '';
    els.loadOhm.value = String(section.loadOhm || 8);
    els.ampDf.value = section.ampDf != null ? formatNum(section.ampDf, 0) : '200';
    els.powerW.value = section.powerWatts != null ? formatNum(section.powerWatts, 1) : '';
  }

  function parseOptionalNumber(inputEl) {
    if (!inputEl || inputEl.value.trim() === '') return null;
    const num = Number(inputEl.value);
    return Number.isFinite(num) ? num : null;
  }

  function persistInputsToBridge(sourceChanged = null) {
    const unit = els.unit.value === 'ft' ? 'ft' : 'm';
    const tempVal = Number(els.temp.value);
    const tempC = Number.isFinite(tempVal) ? tempVal : 20;

    let awgVal = parseOptionalNumber(els.awg);
    let mm2Val = parseOptionalNumber(els.mm2);

    // Si el usuario edita AWG, actualizamos mm2 de referencia; si edita mm2, calculamos AWG aprox
    if (sourceChanged === 'awg' && awgVal !== null) {
      mm2Val = Number(engine.awgToMm2(awgVal).toFixed(2));
      els.mm2.value = formatNum(mm2Val, 2);
    } else if (sourceChanged === 'mm2' && mm2Val !== null) {
      awgVal = engine.mm2ToAwgApprox(mm2Val);
      els.awg.value = formatNum(awgVal, 1);
    }

    bridge.updateSection('meta', { unit, tempC });
    bridge.updateSection('signalChain', {
      cableLength: parseOptionalNumber(els.cableLen),
      material: els.material.value === 'CCA' ? 'CCA' : 'OFC',
      gaugeAwg: awgVal,
      areaMm2: mm2Val,
      loadOhm: Number(els.loadOhm.value) || 8,
      ampDf: parseOptionalNumber(els.ampDf) ?? 200,
      powerWatts: parseOptionalNumber(els.powerW)
    });
    bridge.includeInReport('signalChain');
  }

  function renderResults(evaluation) {
    const { cable, metrics, alerts } = evaluation;

    if (cable) {
      els.gaugeEquiv.value = `AWG ~${cable.awgApprox} / ${cable.areaMm2} mm²`;
      els.resOhm.textContent = `${cable.resistanceOhm} ohm`;
      els.scNote.textContent = tr('sc.round_trip', { l: cable.roundTripLengthM, mat: cable.material, t: evaluation.tempC });
    } else {
      els.gaugeEquiv.value = '—';
      els.resOhm.textContent = '—';
      els.scNote.textContent = tr('sc.need');
    }

    if (metrics) {
      els.lossDb.textContent = `${metrics.lossDb} dB`;
      els.lossPct.textContent = `${metrics.loadPowerLossPct}%`;
      els.effDf.textContent = `${metrics.effectiveDf}`;
      els.thermal.textContent = metrics.thermal
        ? `${metrics.thermal.currentArms} A / ${metrics.thermal.cableHeatWatts} W`
        : '—';
    } else {
      els.lossDb.textContent = '—';
      els.lossPct.textContent = '—';
      els.effDf.textContent = '—';
      els.thermal.textContent = '—';
    }

    if (!alerts.length) {
      els.alerts.innerHTML = `<div class="muted">${tr('common.no_alerts')}</div>`;
    } else {
      els.alerts.innerHTML = alerts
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

  function recalculateAndRender(sourceChanged = null) {
    persistInputsToBridge(sourceChanged);
    const evaluation = engine.evaluateSignalChainStation();
    renderResults(evaluation);
  }

  function bindEvents() {
    els.unit.addEventListener('change', () => {
      const nextUnit = els.unit.value === 'ft' ? 'ft' : 'm';
      bridge.setActiveUnit(nextUnit);
      hydrateFromBridge();
      recalculateAndRender();
    });

    els.material.addEventListener('change', () => recalculateAndRender('material'));
    els.loadOhm.addEventListener('change', () => recalculateAndRender('loadOhm'));
    els.awg.addEventListener('input', () => recalculateAndRender('awg'));
    els.mm2.addEventListener('input', () => recalculateAndRender('mm2'));

    [els.temp, els.cableLen, els.ampDf, els.powerW].forEach((input) => {
      input.addEventListener('input', () => recalculateAndRender());
    });

    els.clearBtn.addEventListener('click', () => {
      bridge.updateSection('signalChain', {
        cableLength: null,
        gaugeAwg: null,
        areaMm2: null,
        material: 'OFC',
        loadOhm: 8,
        ampDf: 200,
        powerWatts: null
      });
      hydrateFromBridge();
      recalculateAndRender();
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    hydrateFromBridge();
    bindEvents();
    recalculateAndRender();
  });

  // Al cambiar de idioma se vuelven a generar los textos calculados
  window.addEventListener('waving:langchange', recalculateAndRender);
})(window, document);
