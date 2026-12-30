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
    gaugeNote: document.getElementById('out-gauge-note'),
    spkCount: document.getElementById('inp-spk-count'),
    wiring: document.getElementById('sel-wiring'),
    ampMin: document.getElementById('inp-amp-min'),
    spkRating: document.getElementById('inp-spk-rating'),
    loadTotal: document.getElementById('out-load-total'),
    powerEach: document.getElementById('out-power-each'),
    wiringNote: document.getElementById('out-wiring-note'),
    spkRe: document.getElementById('inp-spk-re'),
    spkLe: document.getElementById('inp-spk-le'),
    spkFs: document.getElementById('inp-spk-fs'),
    cabInd: document.getElementById('inp-cab-ind'),
    respCanvas: document.getElementById('respCanvas'),
    rFs: document.getElementById('out-r-fs'),
    r1k: document.getElementById('out-r-1k'),
    r20k: document.getElementById('out-r-20k'),
    rSpread: document.getElementById('out-r-spread'),
    rZ: document.getElementById('out-r-z'),
    rNote: document.getElementById('out-r-note')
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
    els.spkCount.value = section.speakerCount != null ? formatNum(section.speakerCount, 0) : '1';
    els.wiring.value = ['parallel', 'series', 'seriesParallel'].includes(section.wiring) ? section.wiring : 'parallel';
    els.ampMin.value = section.ampMinOhm != null ? formatNum(section.ampMinOhm, 1) : '';
    els.spkRating.value = section.speakerRatingW != null ? formatNum(section.speakerRatingW, 0) : '';
    els.spkRe.value = section.spkRe != null ? formatNum(section.spkRe, 2) : '';
    els.spkLe.value = section.spkLeMh != null ? formatNum(section.spkLeMh, 2) : '';
    els.spkFs.value = section.spkFs != null ? formatNum(section.spkFs, 0) : '';
    els.cabInd.value = section.cableInductanceUhPerM != null ? formatNum(section.cableInductanceUhPerM, 2) : '0.7';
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
      lossTargetDb: els.lossTarget ? Number(els.lossTarget.value) || 0.5 : 0.5,
      speakerCount: Math.max(1, Math.min(16, Math.floor(Number(els.spkCount.value) || 1))),
      wiring: els.wiring.value,
      ampMinOhm: parseOptionalNumber(els.ampMin),
      speakerRatingW: parseOptionalNumber(els.spkRating),
      spkRe: parseOptionalNumber(els.spkRe),
      spkLeMh: parseOptionalNumber(els.spkLe),
      spkFs: parseOptionalNumber(els.spkFs),
      cableInductanceUhPerM: parseOptionalNumber(els.cabInd)
    }, { lengthUnit: unit, lengthKeys: LENGTH_KEYS });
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
    const loadOhm = evaluation.loadOhm > 0 ? evaluation.loadOhm : 8;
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

  // --- Conexión de parlantes y respuesta a través del cable ---
  let lastResponse = null;
  const modeLabel = (mode) => tr(mode === 'series' ? 'sc2.w_series' : mode === 'seriesParallel' ? 'sc2.w_sp' : 'sc2.w_parallel').toLowerCase();

  function renderWiring(evaluation) {
    const { load, perSpeakerW } = evaluation;
    els.loadTotal.textContent = `${decStr(formatNum(load.totalOhm, 2))} Ω`;
    const { section } = bridge.getNormalizedSection('signalChain', LENGTH_KEYS);
    const ampMin = Number(section.ampMinOhm);
    els.loadTotal.classList.toggle('below-min', ampMin > 0 && load.totalOhm < ampMin - 1e-9);
    els.powerEach.textContent = perSpeakerW ? `${fx(perSpeakerW, 1)} W` : '—';
    els.wiringNote.textContent = tr('sc2.w_note', { n: load.count, each: fx(load.zEach, 0), mode: modeLabel(load.wiring), z: decStr(formatNum(load.totalOhm, 2)) });
  }

  function drawResponse(resp) {
    const canvas = els.respCanvas;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width || 440));
    const h = Math.max(160, Math.round(rect.height || 250));
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, w, h);

    const padL = 42, padR = 12, padT = 12, padB = 28;
    const plotW = w - padL - padR, plotH = h - padT - padB;
    const fMin = 20, fMax = 20000;
    const yMax = 1;
    const lowest = resp ? Math.min(resp.minDb, resp.dbAmpOnly.reduce((a, b) => Math.min(a, b), 0)) : -6;
    const yMin = Math.min(-6, Math.floor((lowest - 0.5) / 3) * 3);
    const xOf = (f) => padL + (Math.log(f / fMin) / Math.log(fMax / fMin)) * plotW;
    const yOf = (db) => padT + plotH - ((Math.min(yMax, Math.max(yMin, db)) - yMin) / (yMax - yMin)) * plotH;

    ctx.font = '11px system-ui, sans-serif';
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    const stepDb = (yMax - yMin) > 18 ? 6 : 3;
    for (let db = Math.ceil(yMin / stepDb) * stepDb; db <= yMax; db += stepDb) {
      const y = Math.round(yOf(db)) + 0.5;
      ctx.strokeStyle = db === 0 ? 'rgba(148,163,184,0.45)' : 'rgba(148,163,184,0.18)';
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(String(db), padL - 6, y + 4);
    }
    ctx.textAlign = 'center';
    [[20, '20'], [50, '50'], [100, '100'], [200, '200'], [500, '500'], [1000, '1k'], [2000, '2k'], [5000, '5k'], [10000, '10k'], [20000, '20k']].forEach(([f, label]) => {
      const x = Math.round(xOf(f)) + 0.5;
      ctx.strokeStyle = 'rgba(148,163,184,0.18)';
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + plotH); ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(label, x, h - padB + 15);
    });
    ctx.save();
    ctx.translate(11, padT + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText(tr('sc2.r_axis'), 0, 0);
    ctx.restore();
    if (!resp) return;

    const line = (arr, color, dash) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash(dash);
      ctx.beginPath();
      arr.forEach((v, i) => {
        const x = xOf(resp.freqs[i]), y = yOf(v);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    };
    line(resp.dbAmpOnly, '#94a3b8', [5, 4]);
    line(resp.db, '#38bdf8', []);
  }

  function renderResponse(evaluation) {
    const resp = evaluation.response;
    lastResponse = resp;
    drawResponse(resp);
    if (!resp) {
      [els.rFs, els.r1k, els.r20k, els.rSpread, els.rZ].forEach((e) => { e.textContent = '—'; });
      els.rNote.textContent = tr('sc2.r_need');
      return;
    }
    const sgn = (v) => fx(Math.abs(v) < 0.005 ? 0 : v, 2);
    els.rFs.textContent = tr('sc2.r_k_val', { v: sgn(resp.cableAtFsDb) });
    els.r1k.textContent = tr('sc2.r_k_val', { v: sgn(resp.cableAt1kDb) });
    els.r20k.textContent = tr('sc2.r_k_val', { v: sgn(resp.cableAt20kDb) });
    els.rSpread.textContent = tr('sc2.r_k_val', { v: fx(resp.cableSpreadDb, 2) });
    els.rZ.textContent = tr('sc2.r_z_val', { min: fx(resp.zMinOhm, 1), fmin: fx(resp.fZMin, 0), max: fx(resp.zMaxOhm, 1), fmax: fx(resp.fZMax, 0) });
    els.rNote.textContent = tr('sc2.r_note');
    // los valores por defecto del modelo se muestran como placeholder
    els.spkRe.placeholder = fx(resp.model.re, 2);
    els.spkLe.placeholder = fx(resp.model.leH * 1000, 2);
    els.spkFs.placeholder = fx(resp.model.fs, 0);
  }

  function recalculateAndRender(sourceChanged = null) {
    persistInputsToBridge(sourceChanged);
    const evaluation = engine.evaluateSignalChainStation();
    renderResults(evaluation);
    renderGaugeComparison(evaluation);
    renderWiring(evaluation);
    renderResponse(evaluation);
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
    els.wiring.addEventListener('change', () => recalculateAndRender());
    [els.spkCount, els.ampMin, els.spkRating, els.spkRe, els.spkLe, els.spkFs, els.cabInd].forEach((input) => {
      input.addEventListener('input', () => recalculateAndRender());
    });
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => drawResponse(lastResponse), 120);
    });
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
        lossTargetDb: 0.5,
        speakerCount: 1,
        wiring: 'parallel',
        ampMinOhm: null,
        speakerRatingW: null,
        spkRe: null,
        spkLeMh: null,
        spkFs: null,
        cableInductanceUhPerM: 0.7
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
