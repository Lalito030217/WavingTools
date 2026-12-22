/**
 * WavingTools - Conexión DOM para la Estación de Tiempo, Onda y Fase.
 * Sincroniza inputs <-> WavingBridge <-> TimeWaveStationEngine.
 */
(function (window, document) {
  'use strict';

  const I18N = window.WavingI18N;
  const tr = (key, vars) => (I18N ? I18N.tr(key, vars) : key);

  const bridge = window.WavingBridge;
  const engine = window.TimeWaveStationEngine;

  if (!bridge || !engine) return;

  const METERS_PER_FOOT = 0.3048;
  const LENGTH_KEYS = ['deltaDist', 'd1SourceMic', 'd2MicSpacing'];

  const els = {
    unit: document.getElementById('station-unit'),
    temp: document.getElementById('station-temp'),
    sampleRate: document.getElementById('station-sr'),
    clearBtn: document.getElementById('btn-clear-tw'),
    bpm: document.getElementById('inp-bpm'),
    subdivision: document.getElementById('sel-subdivision'),
    extraDelay: document.getElementById('inp-extra-delay'),
    speedReadonly: document.getElementById('out-speed-readonly'),
    freq: document.getElementById('inp-freq'),
    deltaDist: document.getElementById('inp-delta-dist'),
    d1Mic: document.getElementById('inp-d1-mic'),
    d2Mic: document.getElementById('inp-d2-mic'),
    delayMs: document.getElementById('out-delay-ms'),
    samples: document.getElementById('out-samples'),
    tempoHz: document.getElementById('out-tempo-hz'),
    tempoNote: document.getElementById('out-tempo-note'),
    lambda: document.getElementById('out-lambda'),
    halfLambda: document.getElementById('out-half-lambda'),
    quarterLambda: document.getElementById('out-quarter-lambda'),
    phaseDeg: document.getElementById('out-phase-deg'),
    totalDelay: document.getElementById('out-total-delay'),
    micRule: document.getElementById('out-mic-rule'),
    levelDiff: document.getElementById('inp-level-diff'),
    invert: document.getElementById('chk-invert'),
    combCanvas: document.getElementById('combCanvas'),
    combNote: document.getElementById('out-comb-note'),
    micCombCanvas: document.getElementById('micCombCanvas'),
    micCombNote: document.getElementById('out-mic-comb-note'),
    tempoTable: document.getElementById('out-tempo-table'),
    tableNote: document.getElementById('out-table-note'),
    latencyTable: document.getElementById('out-latency-table'),
    latencyNote: document.getElementById('out-latency-note'),
    alerts: document.getElementById('out-alerts')
  };

  function formatNum(val, decimals = 2) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return '';
    return Number(val).toFixed(decimals).replace(/\.?0+$/, '');
  }

  function fromMetersDisplay(meters, unit, decimals = 2) {
    if (meters === null || meters === undefined || !Number.isFinite(Number(meters))) return '—';
    const val = unit === 'ft' ? Number(meters) / METERS_PER_FOOT : Number(meters);
    return `${val.toFixed(decimals)} ${unit}`;
  }

  function setUnitLabels(unit) {
    document.querySelectorAll('.unit-label').forEach((span) => {
      span.textContent = unit;
    });
  }

  function hydrateFromBridge() {
    const { meta, section } = bridge.getNormalizedSection('timeWave', LENGTH_KEYS);
    const unit = meta.unit || 'm';

    els.unit.value = unit;
    els.temp.value = meta.tempC ?? 20;
    els.sampleRate.value = String(meta.sampleRate || 48000);
    setUnitLabels(unit);

    els.bpm.value = section.bpm != null ? formatNum(section.bpm, 2) : '';
    els.subdivision.value = section.subdivision || '1/4';
    els.extraDelay.value =
      section.extraDelayMs != null && Number(section.extraDelayMs) !== 0
        ? formatNum(section.extraDelayMs, 2)
        : '';
    els.freq.value = section.freqHz != null ? formatNum(section.freqHz, 2) : '';
    els.deltaDist.value = section.deltaDist != null ? formatNum(section.deltaDist, 2) : '';
    els.d1Mic.value = section.d1SourceMic != null ? formatNum(section.d1SourceMic, 2) : '';
    els.d2Mic.value = section.d2MicSpacing != null ? formatNum(section.d2MicSpacing, 2) : '';
    if (els.levelDiff) els.levelDiff.value = section.levelDiffDb != null && Number(section.levelDiffDb) !== 0 ? formatNum(section.levelDiffDb, 1) : '';
    if (els.invert) els.invert.checked = !!section.invertPolarity;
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
    const sampleRate = Number(els.sampleRate.value) || 48000;
    const extraDelayNum = parseOptionalNumber(els.extraDelay);

    bridge.updateSection('meta', { unit, tempC, sampleRate });
    bridge.updateSection('timeWave', {
      bpm: parseOptionalNumber(els.bpm),
      subdivision: els.subdivision.value || '1/4',
      extraDelayMs: extraDelayNum !== null ? extraDelayNum : 0,
      freqHz: parseOptionalNumber(els.freq),
      deltaDist: parseOptionalNumber(els.deltaDist),
      d1SourceMic: parseOptionalNumber(els.d1Mic),
      d2MicSpacing: parseOptionalNumber(els.d2Mic),
      levelDiffDb: els.levelDiff ? (parseOptionalNumber(els.levelDiff) ?? 0) : 0,
      invertPolarity: els.invert ? !!els.invert.checked : false
    });
    bridge.includeInReport('timeWave');
  }

  function renderResults(evaluation) {
    const unit = evaluation.unit;
    const speedUnit = unit === 'ft' ? 'ft/s' : 'm/s';
    els.speedReadonly.value = `${evaluation.speedOfSoundDisplay} ${speedUnit}`;

    // Tempo & Delay
    if (evaluation.tempo) {
      els.delayMs.textContent = `${evaluation.tempo.delayMs} ms`;
      els.samples.textContent = `${evaluation.tempo.samples} spl`;
      els.tempoHz.textContent = `${evaluation.tempo.freqHz} Hz`;
      els.tempoNote.textContent = tr('tw.tempo_note', { bpm: evaluation.tempo.bpm, ms: evaluation.tempo.quarterMs, sr: evaluation.tempo.sampleRate });
    } else {
      els.delayMs.textContent = '—';
      els.samples.textContent = '—';
      els.tempoHz.textContent = '—';
      els.tempoNote.textContent = tr('tw.tempo_need');
    }

    // Longitud de onda
    if (evaluation.wavelength) {
      els.lambda.textContent = fromMetersDisplay(evaluation.wavelength.lambdaM, unit, 3);
      els.halfLambda.textContent = fromMetersDisplay(evaluation.wavelength.halfLambdaM, unit, 3);
      els.quarterLambda.textContent = fromMetersDisplay(evaluation.wavelength.quarterLambdaM, unit, 3);
    } else {
      els.lambda.textContent = '—';
      els.halfLambda.textContent = '—';
      els.quarterLambda.textContent = '—';
    }

    // Fase
    if (evaluation.phase) {
      els.phaseDeg.textContent = `${evaluation.phase.signedPhaseDeg}°`;
      els.totalDelay.textContent = `${evaluation.phase.totalDelayMs} ms`;
    } else {
      els.phaseDeg.textContent = '—';
      els.totalDelay.textContent = '—';
    }

    // Regla 3:1
    if (evaluation.micRule) {
      const minStr = fromMetersDisplay(evaluation.micRule.minRecommendedM, unit, 2);
      const statusText = evaluation.micRule.passes
        ? tr('tw.rule_pass', { r: evaluation.micRule.ratio, min: minStr })
        : tr('tw.rule_fail', { r: evaluation.micRule.ratio, min: minStr });
      els.micRule.innerHTML = `<strong>${tr('tw.rule_label')}</strong> ${statusText}`;
    } else {
      els.micRule.innerHTML = `<span class="muted">${tr('tw.rule_need')}</span>`;
    }

    // Alertas
    if (!evaluation.alerts.length) {
      els.alerts.innerHTML = `<div class="muted">${tr('common.no_alerts')}</div>`;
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


  // ---------------------------------------------------------------------------------------
  // Filtro peine, tabla de subdivisiones y latencia de buffer
  // ---------------------------------------------------------------------------------------
  const TW = window.WavingTimeWave;
  const decComma = () => ['es', 'pt', 'it'].includes(I18N ? I18N.getLang() : 'en');
  const decStr = (str) => (decComma() ? String(str).replace('.', ',') : String(str));
  const fmt = (v, d = 2) => (Number.isFinite(v) ? decStr(v.toFixed(d)) : '—');
  let lastCombs = { main: null, mic: null };

  function prepareHiDpiCanvas(canvas) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(240, Math.round(rect.width || canvas.clientWidth || 440));
    const cssH = Math.max(160, Math.round(rect.height || canvas.clientHeight || 230));
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: cssW, h: cssH };
  }

  /** Dibuja una respuesta de peine (dB) en escala log 20 Hz – 20 kHz. */
  function drawComb(canvas, data) {
    const prep = prepareHiDpiCanvas(canvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, w, h);

    const padL = 42, padR = 12, padT = 12, padB = 28;
    const plotW = w - padL - padR, plotH = h - padT - padB;
    const fMin = 20, fMax = 20000;
    const yMin = data ? data.yMin : -24, yMax = data ? data.yMax : 9;
    const xOf = (f) => padL + (Math.log(f / fMin) / Math.log(fMax / fMin)) * plotW;
    const yOf = (db) => padT + plotH - ((Math.min(yMax, Math.max(yMin, db)) - yMin) / (yMax - yMin)) * plotH;

    ctx.font = '11px system-ui, sans-serif';
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(148,163,184,0.18)';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'right';
    const stepDb = (yMax - yMin) > 30 ? 6 : 3;
    for (let db = Math.ceil(yMin / stepDb) * stepDb; db <= yMax; db += stepDb) {
      const y = Math.round(yOf(db)) + 0.5;
      ctx.strokeStyle = db === 0 ? 'rgba(148,163,184,0.45)' : 'rgba(148,163,184,0.18)';
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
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
    ctx.fillText(tr('tw2.axis_db'), 0, 0);
    ctx.restore();

    if (!data) return;

    // marcas de cancelación (solo si no quedan demasiado juntas)
    if (data.nulls && data.nulls.length && data.nulls.length <= 40) {
      ctx.strokeStyle = 'rgba(248,113,113,0.55)';
      ctx.setLineDash([3, 4]);
      data.nulls.forEach((f) => {
        if (f < fMin || f > fMax) return;
        const x = Math.round(xOf(f)) + 0.5;
        ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + plotH); ctx.stroke();
      });
      ctx.setLineDash([]);
    }

    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    data.freqs.forEach((f, i) => {
      const x = xOf(f), y = yOf(data.db[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  function redrawCombs() {
    drawComb(els.combCanvas, lastCombs.main);
    drawComb(els.micCombCanvas, lastCombs.mic);
  }

  function buildComb({ delayMs, gainDb, invert, yMin, yMax }) {
    const freqs = TW.logFrequencies(20, 20000, 500);
    const db = TW.combResponseDb(freqs, { delayMs, gainDb, invert });
    const feat = TW.combFeatures(delayMs, { invert, maxHz: 20000 });
    return { freqs, db, nulls: feat.nulls, spacingHz: feat.spacingHz, yMin, yMax };
  }

  function renderExtras(evaluation) {
    if (!TW) return;
    const unit = evaluation.unit;
    const c = evaluation.speedOfSoundMps;
    const { section } = bridge.getNormalizedSection('timeWave', LENGTH_KEYS);

    // --- Filtro peine de dos caminos ---
    const core = window.WavingCore;
    const deltaM = core ? core.toMeters(section.deltaDist, unit, { allowNegative: true }) : null;
    const extraMs = Number(section.extraDelayMs) || 0;
    const levelDb = Number(section.levelDiffDb) || 0;
    const invert = !!section.invertPolarity;
    const hasCombInput = (deltaM !== null && deltaM !== undefined && deltaM !== 0) || extraMs !== 0;

    if (!hasCombInput) {
      lastCombs.main = null;
      if (els.combNote) els.combNote.textContent = tr('tw2.comb_need');
    } else {
      const totalMs = ((deltaM || 0) / c) * 1000 + extraMs;
      lastCombs.main = buildComb({ delayMs: totalMs, gainDb: levelDb, invert, yMin: -24, yMax: 9 });
      const first = lastCombs.main.nulls[0];
      const ripple = TW.combRippleDb(levelDb);
      const rip = Number.isFinite(ripple) ? tr('tw2.comb_ripple', { v: fmt(ripple, 1) }) : tr('tw2.comb_ripple_inf');
      if (els.combNote) {
        els.combNote.textContent = first
          ? tr('tw2.comb_summary', { ms: fmt(Math.abs(totalMs), 2), f: fmt(first, 0), sp: fmt(lastCombs.main.spacingHz, 0), rip })
          : tr('tw2.comb_need');
      }
    }

    // --- Regla 3:1: fuga y peine ---
    const rule = evaluation.micRule;
    const leak = rule ? TW.threeToOneLeak(rule.d1M, rule.d2M, c) : null;
    if (!leak) {
      lastCombs.mic = null;
      if (els.micCombNote) els.micCombNote.textContent = tr('tw2.mic_need');
    } else {
      lastCombs.mic = buildComb({ delayMs: leak.delayMs, gainDb: leak.gainDb, invert: false, yMin: -12, yMax: 9 });
      if (els.micCombNote) {
        els.micCombNote.textContent = tr('tw2.mic_summary', { g: fmt(Math.abs(leak.gainDb), 1), ms: fmt(leak.delayMs, 2), rip: fmt(leak.rippleDb, 1) });
      }
    }
    redrawCombs();

    // --- Tabla de subdivisiones ---
    if (els.tempoTable) {
      const rows = evaluation.tempo ? TW.tempoTable(evaluation.tempo.bpm, evaluation.sampleRate) : [];
      els.tempoTable.innerHTML = rows
        .map((r) => `<tr class="${r.id === evaluation.tempo.subdivision ? 'is-selected' : ''}"><td>${r.id}</td><td>${fmt(r.delayMs, 2)}</td><td>${fmt(r.freqHz, 2)}</td><td>${r.samples}</td></tr>`)
        .join('');
      if (els.tableNote) els.tableNote.textContent = rows.length ? tr('tw2.table_legend') : tr('tw2.table_need');
    }

    // --- Latencia de buffer ---
    if (els.latencyTable) {
      els.latencyTable.innerHTML = TW.bufferLatencyTable(evaluation.sampleRate)
        .map((r) => `<tr><td>${r.samples}</td><td>${fmt(r.ms, 2)}</td></tr>`)
        .join('');
      if (els.latencyNote) els.latencyNote.textContent = tr('tw2.lat_note', { sr: evaluation.sampleRate });
    }
  }

  function recalculateAndRender() {
    persistInputsToBridge();
    const evaluation = engine.evaluateTimeWaveStation();
    renderResults(evaluation);
    renderExtras(evaluation);
  }

  function bindEvents() {
    els.unit.addEventListener('change', () => {
      const nextUnit = els.unit.value === 'ft' ? 'ft' : 'm';
      bridge.setActiveUnit(nextUnit);
      hydrateFromBridge();
      recalculateAndRender();
    });

    els.sampleRate.addEventListener('change', recalculateAndRender);
    els.subdivision.addEventListener('change', recalculateAndRender);
    if (els.invert) els.invert.addEventListener('change', recalculateAndRender);
    if (els.levelDiff) els.levelDiff.addEventListener('input', recalculateAndRender);
    let resizeTimer = null;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(redrawCombs, 120);
    });

    [
      els.temp,
      els.bpm,
      els.extraDelay,
      els.freq,
      els.deltaDist,
      els.d1Mic,
      els.d2Mic
    ].forEach((input) => {
      input.addEventListener('input', recalculateAndRender);
    });

    els.clearBtn.addEventListener('click', () => {
      bridge.updateSection('timeWave', {
        bpm: null,
        subdivision: '1/4',
        freqHz: null,
        deltaDist: null,
        extraDelayMs: 0,
        d1SourceMic: null,
        d2MicSpacing: null,
        levelDiffDb: 0,
        invertPolarity: false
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
