/**
 * WavingTools - Matemática de tiempo y fase (sin DOM, sin estado).
 *
 *   - filtro peine de dos caminos: |1 + g·e^(−jωτ)| (con polaridad opcional)
 *   - cancelaciones y refuerzos del peine, profundidad del ripple
 *   - análisis de la regla 3:1 (nivel y retardo de la fuga hacia el 2.º micrófono)
 *   - tabla de subdivisiones rítmicas y latencia por tamaño de buffer
 *
 * Disponible como window.WavingTimeWave (navegador) y por module.exports (Node, para los tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.WavingTimeWave = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** Subdivisiones relativas a la negra: delay = (60000/bpm) / factor. */
  const SUBDIVISIONS = [
    { id: '1/1', factor: 0.25 },
    { id: '1/2', factor: 0.5 },
    { id: '1/2T', factor: 0.75 },
    { id: '1/4.', factor: 2 / 3 },
    { id: '1/4', factor: 1 },
    { id: '1/4T', factor: 1.5 },
    { id: '1/8.', factor: 4 / 3 },
    { id: '1/8', factor: 2 },
    { id: '1/8T', factor: 3 },
    { id: '1/16.', factor: 8 / 3 },
    { id: '1/16', factor: 4 },
    { id: '1/16T', factor: 6 },
    { id: '1/32', factor: 8 },
    { id: '1/64', factor: 16 }
  ];

  const BUFFER_SIZES = [32, 64, 128, 256, 512, 1024];

  const dbToGain = (db) => Math.pow(10, db / 20);
  const gainToDb = (g) => 20 * Math.log10(g);

  /**
   * Magnitud (dB) de la suma de dos caminos: el directo (ganancia 1) y otro con retardo τ y ganancia g.
   *   H(f) = 1 + s·g·e^(−j2πfτ),  s = −1 si se invierte la polaridad.
   * delayMs puede ser negativo (da la misma magnitud que su valor absoluto).
   */
  function combResponseDb(freqsHz, { delayMs, gainDb = 0, invert = false }) {
    const tau = Math.abs(delayMs) / 1000;
    const g = dbToGain(gainDb) * (invert ? -1 : 1);
    return freqsHz.map((f) => {
      const w = 2 * Math.PI * f * tau;
      const re = 1 + g * Math.cos(w);
      const im = -g * Math.sin(w);
      return 20 * Math.log10(Math.max(1e-6, Math.hypot(re, im)));
    });
  }

  /** Frecuencias logarítmicas entre fMin y fMax. */
  function logFrequencies(fMin = 20, fMax = 20000, n = 400) {
    return Array.from({ length: n }, (_, i) => fMin * Math.pow(fMax / fMin, i / (n - 1)));
  }

  /**
   * Cancelaciones (mínimos) y refuerzos (máximos) del peine hasta maxHz.
   * Sin inversión: nulos en (k+½)/τ, picos en k/τ. Con inversión se intercambian.
   */
  function combFeatures(delayMs, { invert = false, maxHz = 20000 } = {}) {
    const tau = Math.abs(delayMs) / 1000;
    if (!(tau > 0)) return { nulls: [], peaks: [], spacingHz: null };
    const spacing = 1 / tau;
    const nulls = [];
    const peaks = [];
    const nullOffset = invert ? 0 : 0.5;
    const peakOffset = invert ? 0.5 : 0;
    for (let k = 0; k < 2000; k++) {
      const fn = (k + nullOffset) * spacing;
      if (fn > maxHz) break;
      if (fn > 0) nulls.push(fn);
    }
    for (let k = 0; k < 2000; k++) {
      const fp = (k + peakOffset) * spacing;
      if (fp > maxHz) break;
      if (fp > 0) peaks.push(fp);
    }
    return { nulls, peaks, spacingHz: spacing };
  }

  /**
   * Profundidad del peine (pico a valle, dB) para una relación de amplitudes g = |segundo camino| / |primero|.
   * 20·log10((1+g)/|1−g|). Con g = 1 la cancelación es total (infinita).
   */
  function combRippleDb(gainDb) {
    const g = dbToGain(gainDb);
    if (Math.abs(1 - g) < 1e-9) return Infinity;
    return 20 * Math.log10((1 + g) / Math.abs(1 - g));
  }

  /**
   * Regla 3:1: la fuente está a d1 del micrófono principal y el 2.º micrófono queda a d2 del principal, en
   * posición lateral (fuente–2.º mic = √(d1² + d2²)), campo libre y sensibilidades iguales.
   * Devuelve el nivel (dB) y el retardo (ms) de la fuga hacia el 2.º micrófono respecto del directo.
   */
  function threeToOneLeak(d1M, d2M, cMps) {
    if (!(d1M > 0 && d2M > 0 && cMps > 0)) return null;
    const r2 = Math.hypot(d1M, d2M);
    const gainDb = gainToDb(d1M / r2); // negativo: llega más débil
    const delayMs = ((r2 - d1M) / cMps) * 1000;
    return { leakPathM: r2, gainDb, delayMs, rippleDb: combRippleDb(gainDb) };
  }

  /** Tabla rítmica para un BPM: ms, Hz y samples de cada subdivisión. */
  function tempoTable(bpm, sampleRate = 48000) {
    const b = Number(bpm);
    if (!(b > 0)) return [];
    const quarterMs = 60000 / b;
    return SUBDIVISIONS.map((s) => {
      const delayMs = quarterMs / s.factor;
      return {
        id: s.id,
        delayMs,
        freqHz: 1000 / delayMs,
        samples: Math.round((delayMs / 1000) * sampleRate)
      };
    });
  }

  /** Latencia de un solo sentido (ms) que aporta cada tamaño de buffer. */
  function bufferLatencyTable(sampleRate = 48000, sizes = BUFFER_SIZES) {
    if (!(sampleRate > 0)) return [];
    return sizes.map((n) => ({ samples: n, ms: (n / sampleRate) * 1000 }));
  }


  // ---------------------------------------------------------------------------------------
  // Alineación sub–altavoz con crossover Linkwitz-Riley de 4.º orden
  // ---------------------------------------------------------------------------------------

  /** Respuesta compleja de un filtro Butterworth de 2.º orden (pasa-bajos o pasa-altos) en f, con corte fc. */
  function butterworth2(f, fcHz, type) {
    // s = j·x, x = f/fc ; H_LP = 1/(s²+√2·s+1) ; H_HP = s²/(s²+√2·s+1)
    const x = f / fcHz;
    const dRe = 1 - x * x;
    const dIm = Math.SQRT2 * x;
    const dMag2 = dRe * dRe + dIm * dIm;
    const invRe = dRe / dMag2;
    const invIm = -dIm / dMag2;
    if (type === 'low') return { re: invRe, im: invIm };
    // numerador s² = −x²
    return { re: -x * x * invRe, im: -x * x * invIm };
  }

  /** LR4 = dos Butterworth de 2.º orden en cascada (complejo, con fase). */
  function lr4Complex(f, fcHz, type) {
    const b = butterworth2(f, fcHz, type);
    return { re: b.re * b.re - b.im * b.im, im: 2 * b.re * b.im };
  }

  /**
   * Suma sub + principal en el punto de escucha.
   *   sub:       LR4 pasa-bajos · ganancia · polaridad · e^(−jω·t_sub)
   *   principal: LR4 pasa-altos · e^(−jω·t_main)
   * subDelayMs / mainDelayMs: tiempo total de cada camino (acústico + electrónico), en ms.
   * Con retardos iguales y polaridad normal la suma es plana (0 dB).
   */
  function subMainSumDb(freqsHz, { fcHz, subDelayMs = 0, mainDelayMs = 0, subGainDb = 0, invertSub = false }) {
    const gSub = dbToGain(subGainDb) * (invertSub ? -1 : 1);
    return freqsHz.map((f) => {
      const lp = lr4Complex(f, fcHz, 'low');
      const hp = lr4Complex(f, fcHz, 'high');
      const aSub = -2 * Math.PI * f * (subDelayMs / 1000);
      const aMain = -2 * Math.PI * f * (mainDelayMs / 1000);
      const subRe = gSub * (lp.re * Math.cos(aSub) - lp.im * Math.sin(aSub));
      const subIm = gSub * (lp.re * Math.sin(aSub) + lp.im * Math.cos(aSub));
      const mainRe = hp.re * Math.cos(aMain) - hp.im * Math.sin(aMain);
      const mainIm = hp.re * Math.sin(aMain) + hp.im * Math.cos(aMain);
      return 20 * Math.log10(Math.max(1e-6, Math.hypot(subRe + mainRe, subIm + mainIm)));
    });
  }

  /**
   * Análisis de alineación:
   *   distSubM, distMainM: distancias al oyente; subDelayMs, mainDelayMs: retardos electrónicos aplicados.
   * Devuelve los tiempos totales de cada camino, el desfase residual, el retardo recomendado para el camino más
   * cercano y la suma en la frecuencia de cruce con la polaridad actual del sub y con la contraria.
   */
  function subMainAlignment({ distSubM, distMainM, fcHz, cMps, subDelayMs = 0, mainDelayMs = 0, subGainDb = 0, invertSub = false }) {
    if (!(distSubM > 0 && distMainM > 0 && fcHz > 0 && cMps > 0)) return null;
    const tSub = (distSubM / cMps) * 1000 + subDelayMs;
    const tMain = (distMainM / cMps) * 1000 + mainDelayMs;
    const residualMs = tSub - tMain; // >0: el sub llega tarde
    const geometricMs = ((distSubM - distMainM) / cMps) * 1000;
    // Retardo electrónico que habría que agregar al camino que llega primero para igualar tiempos totales.
    const toAddMs = Math.abs(residualMs);
    const toAddTo = residualMs > 0 ? 'main' : residualMs < 0 ? 'sub' : null;

    const at = (inv) => subMainSumDb([fcHz], { fcHz, subDelayMs: tSub, mainDelayMs: tMain, subGainDb, invertSub: inv })[0];
    const sumAtFcDb = at(invertSub); // con la polaridad actual
    const sumAtFcOtherDb = at(!invertSub); // con la polaridad contraria
    return {
      tSubMs: tSub,
      tMainMs: tMain,
      geometricMs,
      residualMs,
      toAddMs,
      toAddTo,
      sumAtFcDb,
      sumAtFcOtherDb,
      invertHelps: sumAtFcOtherDb > sumAtFcDb + 0.5,
      periodMs: 1000 / fcHz
    };
  }

  // ---------------------------------------------------------------------------------------
  // PA con retardo (delay towers) y sensibilidad a la temperatura
  // ---------------------------------------------------------------------------------------

  /**
   * Retardo para una torre/fill ubicada a distanceM de la fuente principal (la que está en el escenario).
   * Alineación pura: d/c. Con margen de Haas (default 10 ms) el sonido sigue pareciendo venir del escenario.
   */
  function paDelay(distanceM, cMps, haasMs = 10) {
    if (!(distanceM > 0 && cMps > 0)) return null;
    const alignedMs = (distanceM / cMps) * 1000;
    return { alignedMs, withHaasMs: alignedMs + haasMs, haasMs };
  }

  /**
   * Cuánto cambia el tiempo de viaje al desviarse la temperatura de la configurada (c ≈ 331,3·√(1+T/273,15)).
   * Devuelve la variación de retardo (ms) por cada deltaC en una distancia dada.
   */
  function temperatureDelayShift(distanceM, tempC, deltaC) {
    if (!(distanceM > 0)) return null;
    const c = (t) => 331.3 * Math.sqrt(1 + t / 273.15);
    const t0 = (distanceM / c(tempC)) * 1000;
    const t1 = (distanceM / c(tempC + deltaC)) * 1000;
    return { baseMs: t0, newMs: t1, shiftMs: t1 - t0, cBase: c(tempC), cNew: c(tempC + deltaC) };
  }

  /** Frecuencia (Hz) en la que un error de tiempo errMs equivale a un cuarto de período (90° de error de fase). */
  function freqAtQuarterPeriod(errMs) {
    const e = Math.abs(errMs);
    return e > 0 ? 1000 / (4 * e) : Infinity;
  }


  // ---------------------------------------------------------------------------------------
  // Metrónomo: intervalo de cada golpe y ciclo de acento
  // ---------------------------------------------------------------------------------------

  /** Duración de cada subdivisión en negras (pulsos de 1/4), como fracción [numerador, denominador]. */
  const SUBDIVISION_BEATS = {
    '1/1': [4, 1], '1/2': [2, 1], '1/2T': [4, 3], '1/4.': [3, 2], '1/4': [1, 1], '1/4T': [2, 3],
    '1/8.': [3, 4], '1/8': [1, 2], '1/8T': [1, 3], '1/16.': [3, 8], '1/16': [1, 4], '1/16T': [1, 6],
    '1/32': [1, 8], '1/64': [1, 16],
    // variantes extra usadas por la calculadora BPM suelta (no figuran en la lista de la estación)
    '1/2.': [3, 1], '1/32.': [3, 16], '1/32T': [1, 12]
  };

  const gcd = (a, b) => (b === 0 ? Math.abs(a) : gcd(b, a % b));

  /** Intervalo (ms) entre golpes de la subdivisión elegida a un BPM (negra = 1 pulso). */
  function pulseIntervalMs(bpm, subdivisionId) {
    const b = Number(bpm);
    const f = SUBDIVISION_BEATS[subdivisionId];
    if (!(b > 0) || !f) return null;
    return (60000 / b) * (f[0] / f[1]);
  }

  /**
   * Ciclo de acento: el golpe agudo marca el primer golpe del ciclo, que se repite cuando los golpes de la
   * subdivisión vuelven a coincidir con el inicio de un compás de beatsPerBar negras.
   * Con corcheas en 4/4 son 8 golpes por compás; con negra con puntillo en 4/4 son 8 golpes en 3 compases.
   */
  function accentCycle(subdivisionId, beatsPerBar = 4) {
    const f = SUBDIVISION_BEATS[subdivisionId];
    const bar = Math.round(Number(beatsPerBar) * 2) / 2; // el compás puede medir medias negras (6/8 = 3, 7/8 = 3,5)
    if (!f || !(bar > 0)) return null;
    const [p, q] = f;
    const bar2 = bar * 2; // compás en corcheas (entero)
    const n = (bar2 * q) / gcd(bar2 * q, 2 * p); // menor n con n·(p/q) múltiplo de bar
    const cycleBeats = (n * p) / q;
    return { pulses: n, cycleBeats, bars: cycleBeats / bar };
  }

  /**
   * Compases disponibles. quarters = duración del compás en negras. groups = agrupaciones internas en negras
   * (acento medio al inicio de cada grupo); null = compás simple, solo se marca el primer tiempo.
   * El BPM siempre cuenta negras, igual que en el resto de la estación.
   */
  const METERS = [
    { id: '2/4', num: 2, den: 4, quarters: 2, groups: null, type: 'simple' },
    { id: '3/4', num: 3, den: 4, quarters: 3, groups: null, type: 'simple' },
    { id: '4/4', num: 4, den: 4, quarters: 4, groups: null, type: 'simple' },
    { id: '5/4', num: 5, den: 4, quarters: 5, groups: [3, 2], type: 'asym' },
    { id: '6/4', num: 6, den: 4, quarters: 6, groups: null, type: 'simple' },
    { id: '7/4', num: 7, den: 4, quarters: 7, groups: [4, 3], type: 'asym' },
    { id: '2/2', num: 2, den: 2, quarters: 4, groups: [2, 2], type: 'simple' },
    { id: '3/8', num: 3, den: 8, quarters: 1.5, groups: null, type: 'compound' },
    { id: '6/8', num: 6, den: 8, quarters: 3, groups: [1.5, 1.5], type: 'compound' },
    { id: '9/8', num: 9, den: 8, quarters: 4.5, groups: [1.5, 1.5, 1.5], type: 'compound' },
    { id: '12/8', num: 12, den: 8, quarters: 6, groups: [1.5, 1.5, 1.5, 1.5], type: 'compound' },
    { id: '5/8', num: 5, den: 8, quarters: 2.5, groups: [1.5, 1], type: 'asym' },
    { id: '7/8', num: 7, den: 8, quarters: 3.5, groups: [1, 1, 1.5], type: 'asym' }
  ];

  function getMeter(id) {
    return METERS.find((m) => m.id === id) || null;
  }

  /**
   * Nivel de acento de cada golpe del metrónomo: 2 = primer golpe del ciclo (agudo), 1 = inicio de grupo
   * (compases compuestos / asimétricos), 0 = golpe común.
   * Se calcula con enteros (1/48 de negra) para evitar errores de coma flotante.
   */
  function accentLevel(pulseIndex, subdivisionId, meterId) {
    const f = SUBDIVISION_BEATS[subdivisionId];
    const m = getMeter(meterId);
    if (!f || !m) return 0;
    const cycle = accentCycle(subdivisionId, m.quarters);
    if (cycle && pulseIndex % cycle.pulses === 0) return 2;
    if (!m.groups) return 0;
    const U = 48;
    const pos = Math.round(pulseIndex * f[0] * U / f[1]);
    const bar = Math.round(m.quarters * U);
    const inBar = pos % bar;
    let start = 0;
    for (const g of m.groups) {
      if (inBar === start) return 1;
      start += Math.round(g * U);
    }
    return 0;
  }

  return {
    SUBDIVISIONS,
    SUBDIVISION_BEATS,
    pulseIntervalMs,
    accentCycle,
    METERS,
    getMeter,
    accentLevel,
    BUFFER_SIZES,
    combResponseDb,
    logFrequencies,
    combFeatures,
    combRippleDb,
    threeToOneLeak,
    tempoTable,
    bufferLatencyTable,
    butterworth2,
    lr4Complex,
    subMainSumDb,
    subMainAlignment,
    paDelay,
    temperatureDelayShift,
    freqAtQuarterPeriod
  };
});
