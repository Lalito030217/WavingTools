/**
 * WavingTools - Motor de cálculo y alertas: Estación de Tiempo, Onda y Fase
 * Combina BPM/Subdivisiones/Delay/Samples con Longitud de Onda, Fase y Regla 3:1.
 * Depende de window.WavingBridge.
 */
(function (window) {
  'use strict';

  const I18N = window.WavingI18N;
  const tr = (key, vars) => (I18N ? I18N.tr(key, vars) : key);

  const core = window.WavingCore;
  if (!core) {
    throw new Error('WavingCore no está cargado: incluí js/core/acoustics-core.js antes de time-wave-station-engine.js');
  }

  // Multiplicadores relativos a la negra (1/4 = 1 beat):
  // delayMs = (60000 / bpm) / beatMultiplier
  const SUBDIVISION_FACTORS = {
    '1/1': 0.25,
    '1/2': 0.5,
    '1/2T': 0.75,
    '1/4.': 2 / 3,
    '1/4': 1,
    '1/4T': 1.5,
    '1/8.': 4 / 3,
    '1/8': 2,
    '1/8T': 3,
    '1/16.': 8 / 3,
    '1/16': 4,
    '1/16T': 6,
    '1/32': 8
  };

  // Distancias (siempre positivas). Para diferencias de camino con signo ver `deltaDM` más abajo.
  const toMeters = (value, unit) => core.toMeters(value, unit);
  const fromMeters = (meters, unit) => core.fromMeters(meters, unit);
  const speedOfSoundMps = (tempC) => core.speedOfSound(tempC);

  function wrapAngleSigned(deg) {
    const wrapped = ((((deg + 180) % 360) + 360) % 360) - 180;
    return Number(wrapped.toFixed(1));
  }

  function wrapAngleUnsigned(deg) {
    const wrapped = ((deg % 360) + 360) % 360;
    return Number(wrapped.toFixed(1));
  }

  /**
   * 1. Cálculo rítmico: BPM + subdivisión + sampleRate -> ms, samples y Hz.
   */
  function computeTempoTiming(bpm, subdivision = '1/4', sampleRate = 48000) {
    const bpmNum = Number(bpm);
    const fs = Number(sampleRate) > 0 ? Number(sampleRate) : 48000;
    if (!Number.isFinite(bpmNum) || bpmNum <= 0) return null;

    const factor = SUBDIVISION_FACTORS[subdivision] ?? 1;
    const quarterMs = 60000 / bpmNum;
    const delayMs = quarterMs / factor;
    const delaySec = delayMs / 1000;
    const samples = delaySec * fs;
    const freqHz = delaySec > 0 ? 1 / delaySec : 0;

    return {
      bpm: bpmNum,
      subdivision,
      factor,
      quarterMs: Number(quarterMs.toFixed(2)),
      delayMs: Number(delayMs.toFixed(2)),
      samples: Math.round(samples),
      sampleRate: fs,
      freqHz: Number(freqHz.toFixed(3))
    };
  }

  /**
   * 2. Longitud de onda y fracciones a partir de frecuencia f (Hz) y velocidad c (m/s).
   */
  function computeWavelength(freqHz, cMps) {
    const f = Number(freqHz);
    if (!Number.isFinite(f) || f <= 0 || !cMps) return null;

    const lambdaM = cMps / f;
    const periodMs = (1 / f) * 1000;

    return {
      freqHz: f,
      periodMs: Number(periodMs.toFixed(3)),
      lambdaM: Number(lambdaM.toFixed(4)),
      halfLambdaM: Number((lambdaM / 2).toFixed(4)),
      quarterLambdaM: Number((lambdaM / 4).toFixed(4)),
      eighthLambdaM: Number((lambdaM / 8).toFixed(4)),
      tenthLambdaM: Number((lambdaM / 10).toFixed(4))
    };
  }

  /**
   * 3. Desfase y alineación entre dos caminos/fuentes:
   * deltaDM: diferencia de camino físico en metros
   * extraDelayMs: retardo eléctrico/DSP adicional en milisegundos
   */
  function computePhaseAlignment(freqHz, deltaDM, extraDelayMs, cMps) {
    const f = Number(freqHz);
    if (!Number.isFinite(f) || f <= 0 || !cMps) return null;

    const dM = Number.isFinite(Number(deltaDM)) ? Number(deltaDM) : 0;
    const extraMs = Number.isFinite(Number(extraDelayMs)) ? Number(extraDelayMs) : 0;

    const acousticDelayMs = (dM / cMps) * 1000;
    const totalDelayMs = acousticDelayMs + extraMs;
    const totalDelaySec = totalDelayMs / 1000;

    const rawDeg = 360 * f * totalDelaySec;
    const signedDeg = wrapAngleSigned(rawDeg);
    const unsignedDeg = wrapAngleUnsigned(rawDeg);

    // Distancia equivalente en metros para el retardo total
    const equivalentDistanceM = totalDelaySec * cMps;

    // Ajuste mínimo en ms para llevar a 0° (suma constructiva)
    const periodMs = (1 / f) * 1000;
    const modMs = (((totalDelayMs % periodMs) + periodMs) % periodMs);
    const toZeroPhaseMs = modMs <= periodMs / 2 ? -modMs : periodMs - modMs;
    const toZeroPhaseDistM = (toZeroPhaseMs / 1000) * cMps;

    return {
      freqHz: f,
      deltaDM: Number(dM.toFixed(4)),
      extraDelayMs: Number(extraMs.toFixed(2)),
      acousticDelayMs: Number(acousticDelayMs.toFixed(2)),
      totalDelayMs: Number(totalDelayMs.toFixed(2)),
      equivalentDistanceM: Number(equivalentDistanceM.toFixed(4)),
      rawPhaseDeg: Number(rawDeg.toFixed(1)),
      signedPhaseDeg: signedDeg,
      unsignedPhaseDeg: unsignedDeg,
      correctionToSumMs: Number(toZeroPhaseMs.toFixed(2)),
      correctionToSumDistM: Number(toZeroPhaseDistM.toFixed(4))
    };
  }

  /**
   * 4. Regla 3:1 en microfonía:
   * d1: distancia fuente -> micrófono principal
   * d2: distancia entre micrófonos
   */
  function evaluateThreeToOneRule(d1M, d2M) {
    if (!d1M || d1M <= 0 || !d2M || d2M <= 0) return null;

    const minRecommendedM = 3 * d1M;
    const ratio = d2M / d1M;

    return {
      d1M: Number(d1M.toFixed(3)),
      d2M: Number(d2M.toFixed(3)),
      minRecommendedM: Number(minRecommendedM.toFixed(3)),
      ratio: Number(ratio.toFixed(2)),
      passes: d2M >= minRecommendedM
    };
  }

  /**
   * 5. Evaluación integral de la estación y generación de alertas técnicas.
   */
  function evaluateTimeWaveStation(overrideInput = null) {
    const bridge = window.WavingBridge;
    const state = bridge ? bridge.loadState() : { meta: {}, timeWave: {} };

    const unit = overrideInput?.unit || state.meta?.unit || 'm';
    const tempC = Number.isFinite(Number(overrideInput?.tempC))
      ? Number(overrideInput.tempC)
      : (state.meta?.tempC ?? 20);
    const sampleRate = Number(overrideInput?.sampleRate || state.meta?.sampleRate || 48000);

    const tw = Object.assign({}, state.timeWave || {}, overrideInput?.timeWave || {});
    const cMps = speedOfSoundMps(tempC);

    const tempo = computeTempoTiming(tw.bpm, tw.subdivision || '1/4', sampleRate);

    // Si no se ingresó frecuencia puntual, puede usarse la frecuencia rítmica como referencia opcional
    const freqHz =
      Number.isFinite(Number(tw.freqHz)) && Number(tw.freqHz) > 0
        ? Number(tw.freqHz)
        : null;

    const wavelength = freqHz ? computeWavelength(freqHz, cMps) : null;

    // La diferencia de camino lleva signo (fuente B más cerca o más lejos que la A): no se descarta.
    const deltaDM = core.toMeters(tw.deltaDist, unit, { allowNegative: true });
    const hasPhaseInput =
      freqHz &&
      ((deltaDM !== null && deltaDM !== undefined) ||
        (Number.isFinite(Number(tw.extraDelayMs)) && Number(tw.extraDelayMs) !== 0));

    const phase = hasPhaseInput
      ? computePhaseAlignment(freqHz, deltaDM || 0, tw.extraDelayMs || 0, cMps)
      : null;

    const micRule = evaluateThreeToOneRule(
      toMeters(tw.d1SourceMic, unit),
      toMeters(tw.d2MicSpacing, unit)
    );

    // Cruce útil: longitud de onda asociada a la subdivisión rítmica actual
    const rhythmWavelength =
      tempo && tempo.freqHz > 0 ? computeWavelength(tempo.freqHz, cMps) : null;

    const alerts = [];

    // Alerta A: Cancelación de fase crítica (cerca de +-180°)
    if (phase && Math.abs(Math.abs(phase.signedPhaseDeg) - 180) <= 25) {
      const corrUnit = fromMeters(phase.correctionToSumDistM, unit);
      alerts.push({
        id: 'phase-cancellation-risk',
        severity: 'warning',
        title: tr('tw.alert.phase.title', { f: phase.freqHz, p: phase.signedPhaseDeg }),
        detail: tr('tw.alert.phase.detail', { ms: phase.totalDelayMs, corr: phase.correctionToSumMs, d: corrUnit?.toFixed(2), u: unit })
      });
    }

    // Alerta B: Regla 3:1 incumplida en microfonía
    if (micRule && !micRule.passes) {
      const minUnit = fromMeters(micRule.minRecommendedM, unit);
      alerts.push({
        id: 'mic-3to1-violation',
        severity: 'warning',
        title: tr('tw.alert.mic.title', { r: micRule.ratio }),
        detail: tr('tw.alert.mic.detail', { d1: fromMeters(micRule.d1M, unit)?.toFixed(2), u: unit, min: minUnit?.toFixed(2) })
      });
    }

    // Alerta C: Colisión de delay/pre-delay adicional con la subdivisión activa
    if (tempo && Number.isFinite(Number(tw.extraDelayMs)) && Number(tw.extraDelayMs) > 0) {
      const extraMs = Number(tw.extraDelayMs);
      if (extraMs > tempo.delayMs) {
        alerts.push({
          id: 'delay-exceeds-subdivision',
          severity: 'info',
          title: tr('tw.alert.delay.title', { ms: extraMs, sub: tempo.subdivision, dms: tempo.delayMs }),
          detail: tr('tw.alert.delay.detail', { sub: tempo.subdivision, bpm: tempo.bpm })
        });
      }
    }

    // Alerta D: Frecuencia alta o longitud de onda corta (< 0.25 m) sensible a distancia y temperatura
    if (wavelength && wavelength.lambdaM < 0.25) {
      alerts.push({
        id: 'short-wavelength-sensitivity',
        severity: 'info',
        title: tr('tw.alert.short.title', { l: fromMeters(wavelength.lambdaM, unit)?.toFixed(2), u: unit, f: wavelength.freqHz }),
        detail: tr('tw.alert.short.detail', { t: tempC })
      });
    }

    // Alineación sub–principal y PA con retardo (usan js/core/time-wave-math.js)
    const TWM = window.WavingTimeWave;
    let sub = null;
    let pa = null;
    if (TWM) {
      const fcSub = Number(tw.subFc);
      const distMainM = toMeters(tw.subDistMain, unit);
      const distSubM = toMeters(tw.subDistSub, unit);
      if (fcSub > 0 && distMainM && distSubM) {
        sub = TWM.subMainAlignment({
          distSubM,
          distMainM,
          fcHz: fcSub,
          cMps,
          subDelayMs: Number(tw.subDelayMs) || 0,
          mainDelayMs: Number(tw.mainDelayMs) || 0,
          subGainDb: Number(tw.subLevelDb) || 0,
          invertSub: !!tw.subInvert
        });
        if (sub) sub.fcHz = fcSub;
      }
      const paDistM = toMeters(tw.paDistance, unit);
      if (paDistM) {
        const haas = Number.isFinite(Number(tw.paHaasMs)) && tw.paHaasMs !== null && tw.paHaasMs !== '' ? Number(tw.paHaasMs) : 10;
        const dev = Number(tw.paTempDev) > 0 ? Number(tw.paTempDev) : 10;
        const delay = TWM.paDelay(paDistM, cMps, haas);
        const drift = TWM.temperatureDelayShift(paDistM, tempC, dev);
        const driftOpp = TWM.temperatureDelayShift(paDistM, tempC, -dev);
        const worstMs = Math.max(Math.abs(drift.shiftMs), Math.abs(driftOpp.shiftMs));
        pa = { distM: paDistM, haasMs: haas, devC: dev, alignedMs: delay.alignedMs, withHaasMs: delay.withHaasMs, worstShiftMs: worstMs, quarterPeriodHz: TWM.freqAtQuarterPeriod(worstMs) };
      }

      // Alerta E: sub y principal desalineados en el crossover
      if (sub && sub.sumAtFcDb < -3) {
        alerts.push({
          id: 'sub-main-misaligned',
          severity: 'warning',
          title: tr('tw2.alert_sub_title', { db: sub.sumAtFcDb.toFixed(1), fc: sub.fcHz }),
          detail: tr('tw2.alert_sub_detail', {
            ms: sub.toAddMs.toFixed(2),
            to: tr(sub.toAddTo === 'sub' ? 'tw2.to_sub' : 'tw2.to_main'),
            inv: sub.sumAtFcOtherDb.toFixed(1)
          })
        });
      }

      // Alerta F: crossover distinto al de Room
      const roomState = state.room || {};
      const roomXo = Number(roomState.xoFreq);
      if (sub && roomState.subMode === 'on' && roomXo > 0 && Math.abs(roomXo - sub.fcHz) / roomXo > 0.1) {
        alerts.push({
          id: 'crossover-differs-from-room',
          severity: 'info',
          title: tr('tw2.alert_xo_title', { a: sub.fcHz, b: roomXo }),
          detail: tr('tw2.alert_xo_detail')
        });
      }

      // Alerta G: la deriva de temperatura corre el PA más de 1 ms
      if (pa && pa.worstShiftMs >= 1) {
        alerts.push({
          id: 'pa-temperature-drift',
          severity: 'info',
          title: tr('tw2.alert_pa_title'),
          detail: tr('tw2.alert_pa_detail', { d: pa.devC, s: pa.worstShiftMs.toFixed(1) })
        });
      }
    }

    return {
      unit,
      tempC,
      sampleRate,
      speedOfSoundMps: Number(cMps.toFixed(2)),
      speedOfSoundDisplay: Number(fromMeters(cMps, unit).toFixed(2)),
      tempo,
      wavelength,
      rhythmWavelength,
      phase,
      micRule,
      sub,
      pa,
      alerts
    };
  }

  window.TimeWaveStationEngine = {
    SUBDIVISION_FACTORS,
    computeTempoTiming,
    computeWavelength,
    computePhaseAlignment,
    evaluateThreeToOneRule,
    evaluateTimeWaveStation
  };
})(window);
