/**
 * WavingTools - Núcleo de física compartido (sin DOM, sin estado).
 *
 * Única fuente de verdad para: velocidad del sonido, conversión de unidades,
 * geometría de fuentes imagen y cálculo de interferencia de frontera (SBIR).
 * Funciona en el navegador (window.WavingCore) y en Node (module.exports),
 * así los mismos cálculos se pueden testear con `node --test`.
 *
 * Convención de coordenadas de sala (metros):
 *   x = largo, medido desde la pared frontal
 *   y = ancho, medido desde la pared izquierda
 *   z = alto, medido desde el piso
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.WavingCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const METERS_PER_FOOT = 0.3048;
  const BOUNDARIES = ['front', 'rear', 'left', 'right', 'floor', 'ceiling'];

  /** Velocidad del sonido en aire [m/s]. Aproximación lineal, error < 0,25 % entre 0 y 40 °C. */
  function speedOfSound(tempC) {
    const raw = tempC === null || tempC === undefined || tempC === '' ? NaN : Number(tempC);
    const t = Number.isFinite(raw) ? raw : 20;
    return 331.3 + 0.606 * t;
  }

  /**
   * Convierte a metros. Por defecto rechaza valores <= 0 (devuelve null).
   * opts.allowNegative: acepta valores con signo (p. ej. diferencia de camino entre fuentes).
   * opts.allowZero: acepta 0.
   */
  function toMeters(value, unit, opts) {
    const o = opts || {};
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    if (n < 0 && !o.allowNegative) return null;
    if (n === 0 && !o.allowZero && !o.allowNegative) return null;
    return unit === 'ft' ? n * METERS_PER_FOOT : n;
  }

  function fromMeters(meters, unit) {
    if (!Number.isFinite(meters)) return null;
    return unit === 'ft' ? meters / METERS_PER_FOOT : meters;
  }

  function dist3(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  }

  /** Posición de la fuente imagen del emisor `spk` respecto de una frontera de la sala. */
  function imageSource(room, spk, boundary) {
    switch (boundary) {
      case 'front':   return { x: -spk.x, y: spk.y, z: spk.z };
      case 'rear':    return { x: 2 * room.length - spk.x, y: spk.y, z: spk.z };
      case 'left':    return { x: spk.x, y: -spk.y, z: spk.z };
      case 'right':   return { x: spk.x, y: 2 * room.width - spk.y, z: spk.z };
      case 'floor':   return { x: spk.x, y: spk.y, z: -spk.z };
      case 'ceiling': return { x: spk.x, y: spk.y, z: 2 * room.height - spk.z };
      default: return null;
    }
  }

  /** Distancia perpendicular de la fuente a una frontera [m]. */
  function distanceToBoundary(room, spk, boundary) {
    switch (boundary) {
      case 'front':   return spk.x;
      case 'rear':    return room.length - spk.x;
      case 'left':    return spk.y;
      case 'right':   return room.width - spk.y;
      case 'floor':   return spk.z;
      case 'ceiling': return room.height - spk.z;
      default: return null;
    }
  }

  /**
   * Diferencia de camino [m] entre el rebote especular en `boundary` y el sonido directo,
   * para un oyente en `lis`. Método de fuentes imagen: Δ = |lis - imagen| - |lis - fuente|.
   * Solo en el caso fuente-oyente alineados con la normal a la pared, Δ = 2d.
   */
  function boundaryPathDifference(room, spk, lis, boundary) {
    const img = imageSource(room, spk, boundary);
    if (!img) return null;
    return dist3(lis, img) - dist3(lis, spk);
  }

  /**
   * Interferencia directo + rebote con coeficiente de reflexión R (0..1) y diferencia de camino Δ.
   * Rebote en fase (pared rígida): cancelación cuando Δ = (2k-1)·λ/2, refuerzo cuando Δ = k·λ.
   *   f_null,k = (2k-1)·c / (2Δ)        f_peak,k = k·c / Δ
   * Con Δ = 2d (pared frontal, en eje) resulta f_null = c/(4d), el clásico "λ/4".
   */
  function sbirFromPathDifference(deltaM, cMps, opts) {
    const o = opts || {};
    const maxHz = o.maxHz || 500;
    const R = Number.isFinite(o.reflection) ? Math.min(1, Math.max(0, o.reflection)) : 1;
    if (!Number.isFinite(deltaM) || deltaM <= 0 || !(cMps > 0)) return null;

    const nulls = [];
    const peaks = [];
    for (let k = 1; ; k++) {
      const f = ((2 * k - 1) * cMps) / (2 * deltaM);
      if (f > maxHz) break;
      nulls.push(f);
    }
    for (let k = 1; ; k++) {
      const f = (k * cMps) / deltaM;
      if (f > maxHz) break;
      peaks.push(f);
    }

    // Profundidad del valle (dB) y altura del pico (dB) respecto del campo directo solo.
    // Idealizado: supone rebote con la misma amplitud que el directo (pared muy cercana al monitor,
    // Δ ≪ distancia al oyente). Con la pared lejos, el rebote llega más débil (≈ r0/r1) y el valle es
    // menos profundo: para eso usar WavingRoom.boundaryResponseDb (incluye la divergencia esférica).
    const nullDepthDb = R >= 1 ? -Infinity : 20 * Math.log10(1 - R);
    const peakGainDb = 20 * Math.log10(1 + R);

    return {
      deltaM,
      delayMs: (deltaM / cMps) * 1000,
      reflection: R,
      nulls,
      peaks,
      nullDepthDb,
      peakGainDb
    };
  }

  /** Magnitud |1 + R·e^{-jkΔ}| a la frecuencia f (para dibujar curvas y validar). */
  function sbirMagnitude(f, deltaM, cMps, reflection) {
    const R = Number.isFinite(reflection) ? reflection : 1;
    const phase = (2 * Math.PI * f * deltaM) / cMps;
    return Math.hypot(1 + R * Math.cos(phase), R * Math.sin(phase));
  }

  /**
   * Para cada par de fronteras opuestas devuelve la más cercana a la fuente, con su
   * diferencia de camino exacta (si hay oyente) o la aproximación en eje Δ = 2d (si no).
   * Devuelve { front, side, floor_ceil } con { boundary, distanceM, deltaM, exact }.
   */
  function nearestBoundaries(room, spk, lis) {
    const pairs = [
      ['front', ['front']],
      ['side', ['left', 'right']],
      ['floor_ceil', ['floor', 'ceiling']]
    ];
    const out = {};
    pairs.forEach(([key, names]) => {
      let best = null;
      names.forEach((name) => {
        const d = distanceToBoundary(room, spk, name);
        if (!Number.isFinite(d) || d <= 0) return;
        if (!best || d < best.distanceM) best = { boundary: name, distanceM: d };
      });
      if (!best) return;
      if (lis) {
        best.deltaM = boundaryPathDifference(room, spk, lis, best.boundary);
        best.exact = true;
      } else {
        best.deltaM = 2 * best.distanceM;
        best.exact = false;
      }
      out[key] = best;
    });
    return out;
  }

  return {
    METERS_PER_FOOT,
    BOUNDARIES,
    speedOfSound,
    toMeters,
    fromMeters,
    imageSource,
    distanceToBoundary,
    boundaryPathDifference,
    sbirFromPathDifference,
    sbirMagnitude,
    nearestBoundaries
  };
});
