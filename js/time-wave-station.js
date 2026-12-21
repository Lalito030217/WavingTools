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
      d2MicSpacing: parseOptionalNumber(els.d2Mic)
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

  function recalculateAndRender() {
    persistInputsToBridge();
    const evaluation = engine.evaluateTimeWaveStation();
    renderResults(evaluation);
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
        d2MicSpacing: null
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
