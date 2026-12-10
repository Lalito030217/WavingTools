/**
 * WavingTools - Motor de cálculo y alertas: Estación de Tiempo, Onda y Fase
 * Combina BPM/Subdivisiones/Delay/Samples con Longitud de Onda, Fase y Regla 3:1.
 * Depende de window.WavingBridge.
 */
(function (window) {
  'use strict';

  const METERS_PER_FOOT = 0.3048;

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

  function toMeters(value, unit) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return null;
    return unit === 'ft' ? n * METERS_PER_FOOT : n;
  }

  function fromMeters(meters, unit) {
    if (!Number.isFinite(meters)) return null;
    return unit === 'ft' ? meters / METERS_PER_FOOT : meters;
  }

  function speedOfSoundMps(tempC) {
    if (window.WavingBridge && typeof window.WavingBridge.speedOfSoundMps === 'function') {
      return window.WavingBridge.speedOfSoundMps(tempC);
    }
    const t = Number.isFinite(Number(tempC)) ? Number(tempC) : 20;
    return 331.3 + 0.606 * t;
  }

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

    const deltaDM = toMeters(tw.deltaDist, unit);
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
        title: `Riesgo de cancelación en ${phase.freqHz} Hz (fase ${phase.signedPhaseDeg}°)`,
        detail: `El retardo total de ${phase.totalDelayMs} ms acerca las señales a oposición de fase. Ajustar ${phase.correctionToSumMs} ms (${corrUnit?.toFixed(2)} ${unit}) acerca la suma a 0°.`
      });
    }

    // Alerta B: Regla 3:1 incumplida en microfonía
    if (micRule && !micRule.passes) {
      const minUnit = fromMeters(micRule.minRecommendedM, unit);
      alerts.push({
        id: 'mic-3to1-violation',
        severity: 'warning',
        title: `Regla 3:1 por debajo del mínimo (relación ${micRule.ratio}:1)`,
        detail: `Con distancia fuente-micrófono principal de ${fromMeters(micRule.d1M, unit)?.toFixed(2)} ${unit}, se recomienda separar los micrófonos al menos ${minUnit?.toFixed(2)} ${unit} para reducir comb-filtering.`
      });
    }

    // Alerta C: Colisión de delay/pre-delay adicional con la subdivisión activa
    if (tempo && Number.isFinite(Number(tw.extraDelayMs)) && Number(tw.extraDelayMs) > 0) {
      const extraMs = Number(tw.extraDelayMs);
      if (extraMs > tempo.delayMs) {
        alerts.push({
          id: 'delay-exceeds-subdivision',
          severity: 'info',
          title: `Retardo (${extraMs} ms) mayor que la subdivisión ${tempo.subdivision} (${tempo.delayMs} ms)`,
          detail: `El retardo supera la duración de una figura ${tempo.subdivision} a ${tempo.bpm} BPM; revisá si buscás un efecto sincopado o si pisa el pulso siguiente.`
        });
      }
    }

    // Alerta D: Frecuencia alta o longitud de onda corta (< 0.25 m) sensible a distancia y temperatura
    if (wavelength && wavelength.lambdaM < 0.25) {
      alerts.push({
        id: 'short-wavelength-sensitivity',
        severity: 'info',
        title: `Longitud de onda corta (${fromMeters(wavelength.lambdaM, unit)?.toFixed(2)} ${unit}) en ${wavelength.freqHz} Hz`,
        detail: `Pequeños cambios de posición o temperatura (${tempC} °C) modifican el ángulo de fase con rapidez en esta frecuencia.`
      });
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
