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
  const LENGTH_KEYS = ['deltaDist', 'd1SourceMic', 'd2MicSpacing', 'subDistMain', 'subDistSub', 'paDistance'];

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
    beatsBar: document.getElementById('sel-beats-bar'),
    clickBtn: document.getElementById('btn-click'),
    clickLed: document.getElementById('click-led'),
    clickNote: document.getElementById('out-click-note'),
    subFc: document.getElementById('inp-sub-fc'),
    subDistMain: document.getElementById('inp-sub-dist-main'),
    subDistSub: document.getElementById('inp-sub-dist-sub'),
    subDelay: document.getElementById('inp-sub-delay'),
    mainDelay: document.getElementById('inp-main-delay'),
    subLevel: document.getElementById('inp-sub-level'),
    subInvert: document.getElementById('chk-sub-invert'),
    importBtn: document.getElementById('btn-import-room'),
    subCanvas: document.getElementById('subCanvas'),
    subArrival: document.getElementById('out-sub-arrival'),
    subFix: document.getElementById('out-sub-fix'),
    subSum: document.getElementById('out-sub-sum'),
    subNote: document.getElementById('out-sub-note'),
    paDist: document.getElementById('inp-pa-dist'),
    paHaas: document.getElementById('inp-pa-haas'),
    paDev: document.getElementById('inp-pa-dev'),
    paAligned: document.getElementById('out-pa-aligned'),
    paHaasOut: document.getElementById('out-pa-haas'),
    paDrift: document.getElementById('out-pa-drift'),
    paNote: document.getElementById('out-pa-note'),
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
    const setNum = (el, v, d = 2) => { if (el) el.value = v != null && v !== '' && Number.isFinite(Number(v)) ? formatNum(v, d) : ''; };
    if (els.beatsBar) els.beatsBar.value = section.meter || `${section.beatsPerBar || 4}/4`;
    setNum(els.subFc, section.subFc, 1);
    setNum(els.subDistMain, section.subDistMain);
    setNum(els.subDistSub, section.subDistSub);
    setNum(els.subDelay, Number(section.subDelayMs) ? section.subDelayMs : null);
    setNum(els.mainDelay, Number(section.mainDelayMs) ? section.mainDelayMs : null);
    setNum(els.subLevel, Number(section.subLevelDb) ? section.subLevelDb : null, 1);
    if (els.subInvert) els.subInvert.checked = !!section.subInvert;
    setNum(els.paDist, section.paDistance);
    setNum(els.paHaas, section.paHaasMs, 1);
    setNum(els.paDev, section.paTempDev, 1);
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
      invertPolarity: els.invert ? !!els.invert.checked : false,
      meter: currentMeterId(),
      beatsPerBar: currentMeter().quarters,
      subFc: parseOptionalNumber(els.subFc),
      subDistMain: parseOptionalNumber(els.subDistMain),
      subDistSub: parseOptionalNumber(els.subDistSub),
      subDelayMs: parseOptionalNumber(els.subDelay) ?? 0,
      mainDelayMs: parseOptionalNumber(els.mainDelay) ?? 0,
      subLevelDb: parseOptionalNumber(els.subLevel) ?? 0,
      subInvert: els.subInvert ? !!els.subInvert.checked : false,
      paDistance: parseOptionalNumber(els.paDist),
      paHaasMs: parseOptionalNumber(els.paHaas),
      paTempDev: parseOptionalNumber(els.paDev)
    }, { lengthUnit: unit, lengthKeys: LENGTH_KEYS });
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
  const fmt = (v, d = 2) => {
    if (!Number.isFinite(v)) return '—';
    const txt = v.toFixed(d);
    return decStr(/^-0(\.0+)?$/.test(txt) ? txt.slice(1) : txt);
  };
  let lastCombs = { main: null, mic: null, sub: null };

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
    const fMin = (data && data.fMin) || 20, fMax = (data && data.fMax) || 20000;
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
    [[20, '20'], [50, '50'], [100, '100'], [200, '200'], [500, '500'], [1000, '1k'], [2000, '2k'], [5000, '5k'], [10000, '10k'], [20000, '20k']].filter(([f]) => f >= fMin && f <= fMax).forEach(([f, label]) => {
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

    if (data.ref) {
      ctx.strokeStyle = 'rgba(148,163,184,0.85)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      data.freqs.forEach((f, i) => {
        const x = xOf(f), y = yOf(data.ref[i]);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (data.vline) {
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.2;
      const x = Math.round(xOf(data.vline)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + plotH); ctx.stroke();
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
    drawComb(els.subCanvas, lastCombs.sub);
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

    renderSubAndPa(evaluation);
    syncMetronome(evaluation);

    // --- Latencia de buffer ---
    if (els.latencyTable) {
      els.latencyTable.innerHTML = TW.bufferLatencyTable(evaluation.sampleRate)
        .map((r) => `<tr><td>${r.samples}</td><td>${fmt(r.ms, 2)}</td></tr>`)
        .join('');
      if (els.latencyNote) els.latencyNote.textContent = tr('tw2.lat_note', { sr: evaluation.sampleRate });
    }
  }



  // --- Metrónomo ---
  const MET = window.WavingMetronome;
  let ledTimer = null;

  function setClickButton() {
    if (!els.clickBtn || !MET) return;
    els.clickBtn.textContent = tr(MET.isRunning() ? 'tw2.click_stop' : 'tw2.click_start');
    els.clickBtn.classList.toggle('active', MET.isRunning());
  }

  function toggleClick() {
    if (!MET) return;
    if (MET.isRunning()) {
      MET.stop();
    } else {
      syncMetronome(engine.evaluateTimeWaveStation());
      if (!MET.start() && els.clickNote) els.clickNote.textContent = tr('tw2.click_need');
    }
    setClickButton();
  }

  function currentMeterId() {
    const v = els.beatsBar ? els.beatsBar.value : '4/4';
    return TW && TW.getMeter(v) ? v : '4/4';
  }

  function currentMeter() {
    return TW.getMeter(currentMeterId());
  }

  function syncMetronome(evaluation) {
    if (!MET || !TW) return;
    const tempo = evaluation.tempo;
    const beats = currentMeter().quarters;
    if (tempo) {
      MET.update({ bpm: tempo.bpm, subdivision: tempo.subdivision, beatsPerBar: beats, meter: currentMeterId() });
      const cycle = TW.accentCycle(tempo.subdivision, beats);
      if (els.clickNote && cycle) {
        els.clickNote.textContent = tr('tw2.click_note', { sub: tempo.subdivision, n: cycle.pulses, beats: fmt(cycle.cycleBeats, cycle.cycleBeats % 1 ? 1 : 0) }) +
          (currentMeter().groups ? ' ' + tr('tw2.click_groups') : '');
      }
    } else {
      MET.update({ bpm: 0 });
      if (els.clickNote) els.clickNote.textContent = tr('tw2.click_need');
    }
    setClickButton();
  }

  if (MET) {
    MET.onPulse((info) => {
      if (!els.clickLed) return;
      els.clickLed.classList.remove('on', 'accent', 'mid');
      els.clickLed.classList.add(info.accent ? 'accent' : (info.mid ? 'mid' : 'on'));
      clearTimeout(ledTimer);
      ledTimer = setTimeout(() => els.clickLed.classList.remove('on', 'accent', 'mid'), 90);
    });
    window.addEventListener('pagehide', () => MET.stop());
  }

  function renderSubAndPa(evaluation) {
    const sub = evaluation.sub;
    const { section } = bridge.getNormalizedSection('timeWave', LENGTH_KEYS);
    if (!sub) {
      lastCombs.sub = null;
      if (els.subArrival) els.subArrival.innerHTML = '';
      if (els.subFix) els.subFix.innerHTML = '';
      if (els.subSum) els.subSum.innerHTML = '';
      if (els.subNote) els.subNote.textContent = tr('tw2.sub_need');
    } else {
      const freqs = TW.logFrequencies(20, 1000, 300);
      const opts = {
        fcHz: sub.fcHz,
        subDelayMs: sub.tSubMs,
        mainDelayMs: sub.tMainMs,
        subGainDb: Number(section.subLevelDb) || 0,
        invertSub: !!section.subInvert
      };
      const db = TW.subMainSumDb(freqs, opts);
      const ref = TW.subMainSumDb(freqs, Object.assign({}, opts, { subDelayMs: 0, mainDelayMs: 0, invertSub: false, subGainDb: Number(section.subLevelDb) || 0 }));
      lastCombs.sub = { freqs, db, ref, fMin: 20, fMax: 1000, yMin: -24, yMax: 6, vline: sub.fcHz };

      const absMs = Math.abs(sub.residualMs);
      if (absMs < 0.005) els.subArrival.innerHTML = `<strong>${tr('tw2.arr_equal')}</strong>`;
      else els.subArrival.innerHTML = `<strong>${tr(sub.residualMs > 0 ? 'tw2.arr_late' : 'tw2.arr_early', { ms: fmt(absMs, 2) })}</strong>`;
      els.subFix.innerHTML = sub.toAddTo && sub.toAddMs >= 0.005
        ? tr(sub.toAddTo === 'main' ? 'tw2.fix_main' : 'tw2.fix_sub', { ms: fmt(sub.toAddMs, 2) })
        : tr('tw2.fix_none');
      els.subSum.innerHTML = tr('tw2.sum_fc', { db: fmt(sub.sumAtFcDb, 1) }) +
        (sub.invertHelps ? ` · ${tr('tw2.invert_hint', { db: fmt(sub.sumAtFcOtherDb, 1) })}` : '');
      if (els.subNote) els.subNote.textContent = tr('tw2.sub_note');
    }
    drawComb(els.subCanvas, lastCombs.sub);
    if (els.subCanvas) els.subCanvas.setAttribute('aria-label', tr('tw2.sub_title'));

    const pa = evaluation.pa;
    if (!pa) {
      els.paAligned.textContent = '—';
      els.paHaasOut.textContent = '—';
      els.paDrift.textContent = '—';
      els.paNote.textContent = tr('tw2.pa_need');
    } else {
      els.paAligned.textContent = `${fmt(pa.alignedMs, 1)} ms`;
      els.paHaasOut.textContent = `${fmt(pa.withHaasMs, 1)} ms`;
      els.paDrift.textContent = `±${fmt(pa.worstShiftMs, 1)} ms`;
      els.paNote.textContent = tr('tw2.pa_note', { a: fmt(pa.alignedMs, 1), h: fmt(pa.haasMs, 0), d: fmt(pa.devC, 0), s: fmt(pa.worstShiftMs, 1), f: fmt(pa.quarterPeriodHz, 0) });
    }
  }

  function importFromRoom() {
    const keys = ['spkX', 'spkY', 'lisX', 'lisY', 'subX', 'subY'];
    const { section: room } = bridge.getNormalizedSection('room', keys);
    const ok = keys.every((k) => room[k] !== null && room[k] !== undefined && room[k] !== '' && Number.isFinite(Number(room[k])));
    if (!ok) {
      recalculateAndRender();
      if (els.subNote) els.subNote.textContent = tr('tw2.import_missing');
      return;
    }
    // Plano horizontal, como el cálculo de SBIR de Room (valores en la unidad activa)
    const dMain = Math.hypot(Number(room.lisX) - Number(room.spkX), Number(room.lisY) - Number(room.spkY));
    const dSub = Math.hypot(Number(room.lisX) - Number(room.subX), Number(room.lisY) - Number(room.subY));
    els.subDistMain.value = formatNum(dMain, 2);
    els.subDistSub.value = formatNum(dSub, 2);
    if (Number(room.xoFreq) > 0) els.subFc.value = formatNum(room.xoFreq, 1);
    recalculateAndRender();
    if (els.subNote) els.subNote.textContent = tr('tw2.import_ok');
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
    [els.subFc, els.subDistMain, els.subDistSub, els.subDelay, els.mainDelay, els.subLevel, els.paDist, els.paHaas, els.paDev]
      .forEach((input) => { if (input) input.addEventListener('input', recalculateAndRender); });
    if (els.subInvert) els.subInvert.addEventListener('change', recalculateAndRender);
    if (els.beatsBar) els.beatsBar.addEventListener('change', recalculateAndRender);
    if (els.clickBtn) els.clickBtn.addEventListener('click', toggleClick);
    if (els.importBtn) els.importBtn.addEventListener('click', importFromRoom);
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
        invertPolarity: false,
        beatsPerBar: 4,
        meter: '4/4',
        subFc: null,
        subDistMain: null,
        subDistSub: null,
        subDelayMs: 0,
        mainDelayMs: 0,
        subLevelDb: 0,
        subInvert: false,
        paDistance: null,
        paHaasMs: null,
        paTempDev: null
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
