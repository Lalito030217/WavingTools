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

  return {
    SUBDIVISIONS,
    BUFFER_SIZES,
    combResponseDb,
    logFrequencies,
    combFeatures,
    combRippleDb,
    threeToOneLeak,
    tempoTable,
    bufferLatencyTable
  };
});
