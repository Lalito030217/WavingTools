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
    alerts: document.getElementById('out-alerts'),
    lossTarget: document.getElementById('sel-loss-target'),
    minGauge: document.getElementById('out-min-gauge'),
    maxLen: document.getElementById('out-max-len'),
    gaugeTable: document.getElementById('out-gauge-table'),
    gaugeNote: document.getElementById('out-gauge-note')
  };

  function formatNum(val, decimals = 2) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return '';
    const str = Number(val).toFixed(decimals);
    return str.includes('.') ? str.replace(/\.?0+$/, '') : str;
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
    if (els.lossTarget) els.lossTarget.value = String([0.25, 0.5, 1].includes(Number(section.lossTargetDb)) ? Number(section.lossTargetDb) : 0.5);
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
      powerWatts: parseOptionalNumber(els.powerW),
      lossTargetDb: els.lossTarget ? Number(els.lossTarget.value) || 0.5 : 0.5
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


  // --- Comparador de calibres ---
  const CABLE = window.WavingCable;
  const decComma = () => ['es', 'pt', 'it'].includes(I18N ? I18N.getLang() : 'en');
  const decStr = (str) => (decComma() ? String(str).replace('.', ',') : String(str));
  const fx = (v, d = 2) => (Number.isFinite(v) ? decStr(v.toFixed(d)) : '—');

  function renderGaugeComparison(evaluation) {
    if (!CABLE || !els.gaugeTable) return;
    const { section } = bridge.getNormalizedSection('signalChain', LENGTH_KEYS);
    const unit = evaluation.unit;
    const lengthM = unit === 'ft' ? Number(section.cableLength) * 0.3048 : Number(section.cableLength);
    const material = section.material === 'CCA' ? 'CCA' : 'OFC';
    const loadOhm = Number(section.loadOhm) > 0 ? Number(section.loadOhm) : 8;
    const ampDf = Number(section.ampDf) > 0 ? Number(section.ampDf) : 200;
    const powerW = Number(section.powerWatts) > 0 ? Number(section.powerWatts) : null;
    const target = [0.25, 0.5, 1].includes(Number(section.lossTargetDb)) ? Number(section.lossTargetDb) : 0.5;
    const tempC = evaluation.tempC;

    if (!(lengthM > 0)) {
      els.gaugeTable.innerHTML = '';
      els.minGauge.textContent = '—';
      els.maxLen.textContent = '—';
      els.gaugeNote.textContent = tr('sc2.need');
      return;
    }

    const opts = { lengthM, material, tempC, loadOhm, ampDf, powerW, maxLossDb: target };
    const rows = CABLE.compareGauges(opts);
    const yours = evaluation.cable
      ? {
          label: tr('sc2.your_cable'),
          areaMm2: evaluation.cable.areaMm2,
          resistanceOhm: evaluation.cable.resistanceOhm,
          lossDb: evaluation.metrics ? evaluation.metrics.lossDb : null,
          effectiveDf: evaluation.metrics ? evaluation.metrics.effectiveDf : null,
          heatW: evaluation.metrics && evaluation.metrics.thermal ? evaluation.metrics.thermal.cableHeatWatts : null,
          passes: evaluation.metrics ? Math.abs(evaluation.metrics.lossDb) <= target + 1e-9 : false,
          isYours: true
        }
      : null;

    const rowHtml = (r) => `<tr class="${r.isYours ? 'is-yours' : ''}"><td>${r.label}</td><td>${fx(r.areaMm2, 2)}</td><td>${fx(r.resistanceOhm, 3)}</td><td>${fx(r.lossDb, 2)}</td><td>${fx(r.effectiveDf, 1)}</td><td>${r.heatW != null ? fx(r.heatW, 1) : '—'}</td><td class="${r.passes ? 'ok' : 'over'}">${tr(r.passes ? 'sc2.pass' : 'sc2.fail')}</td></tr>`;
    els.gaugeTable.innerHTML = (yours ? rowHtml(yours) : '') + rows.map(rowHtml).join('');

    const needArea = CABLE.minimumAreaMm2({ lengthM, material, tempC, loadOhm, maxLossDb: target });
    const std = CABLE.smallestStandardGauge(needArea);
    els.minGauge.textContent = std
      ? tr('sc2.min_val', { label: std.label, a: fx(needArea, 2) })
      : tr('sc2.none');

    if (evaluation.cable) {
      const maxLenM = CABLE.maxLengthM({ areaMm2: evaluation.cable.areaMm2, material, tempC, loadOhm, maxLossDb: target });
      const shown = unit === 'ft' ? maxLenM / 0.3048 : maxLenM;
      els.maxLen.textContent = tr('sc2.len_val', { l: fx(shown, 1), u: unit });
    } else {
      els.maxLen.textContent = '—';
    }
    els.gaugeNote.textContent = tr('sc2.note', { mat: material, t: fx(tempC, 0), z: loadOhm, df: ampDf });
  }

  function recalculateAndRender(sourceChanged = null) {
    persistInputsToBridge(sourceChanged);
    const evaluation = engine.evaluateSignalChainStation();
    renderResults(evaluation);
    renderGaugeComparison(evaluation);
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
    if (els.lossTarget) els.lossTarget.addEventListener('change', () => recalculateAndRender());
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
        powerWatts: null,
        lossTargetDb: 0.5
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
