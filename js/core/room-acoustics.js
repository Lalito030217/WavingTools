/**
 * WavingTools - Física de sala rectangular (sin DOM, sin estado).
 *
 * Extiende acoustics-core.js con:
 *   - modos propios, frecuencia de Schroeder, ancho de banda y densidad modal
 *   - criterios de proporciones (ITU-R BS.1116 / EBU, Sepmeyer, Louden, Bolt) y criterio de Bonello
 *   - modelo de respuesta en frecuencia: suma modal con amortiguamiento (sala rígida) y
 *     SBIR de primer orden por fuentes imagen
 *
 * Disponible como window.WavingRoom (navegador) y por module.exports (Node, para los tests).
 * Convención de coordenadas igual a acoustics-core.js (x = largo, y = ancho, z = alto, en metros).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./acoustics-core.js'));
  } else {
    root.WavingRoom = factory(root.WavingCore);
  }
})(typeof self !== 'undefined' ? self : this, function (core) {
  'use strict';

  if (!core) {
    throw new Error('WavingCore no está cargado: incluí js/core/acoustics-core.js antes de room-acoustics.js');
  }

  // ---------------------------------------------------------------------------------------
  // Modos propios y magnitudes asociadas
  // ---------------------------------------------------------------------------------------

  /** Modos propios de una sala rectangular rígida hasta maxHz, ordenados por frecuencia. */
  function roomModes(lengthM, widthM, heightM, cMps, maxHz) {
    if (!(lengthM > 0 && widthM > 0 && heightM > 0 && cMps > 0 && maxHz > 0)) return [];
    const maxNx = Math.ceil((2 * maxHz * lengthM) / cMps);
    const maxNy = Math.ceil((2 * maxHz * widthM) / cMps);
    const maxNz = Math.ceil((2 * maxHz * heightM) / cMps);
    const modes = [];
    for (let nx = 0; nx <= maxNx; nx++) {
      for (let ny = 0; ny <= maxNy; ny++) {
        for (let nz = 0; nz <= maxNz; nz++) {
          if (nx === 0 && ny === 0 && nz === 0) continue;
          const f = 0.5 * cMps * Math.hypot(nx / lengthM, ny / widthM, nz / heightM);
          if (f > maxHz) continue;
          const nonZero = (nx > 0) + (ny > 0) + (nz > 0);
          modes.push({
            nx, ny, nz,
            type: nonZero === 1 ? 'axial' : nonZero === 2 ? 'tangential' : 'oblique',
            freqHz: f
          });
        }
      }
    }
    return modes.sort((a, b) => a.freqHz - b.freqHz);
  }

  /**
   * Frecuencia de Schroeder [Hz]: por debajo domina el comportamiento modal discreto; por encima
   * los modos se solapan y valen los modelos estadísticos (Sabine/Eyring).  f_S = 2000·√(T60/V).
   */
  function schroederFrequency(rt60Sec, volumeM3) {
    if (!(rt60Sec > 0 && volumeM3 > 0)) return null;
    return 2000 * Math.sqrt(rt60Sec / volumeM3);
  }

  /** Constante de amortiguamiento de amplitud δ [1/s] para un decaimiento de 60 dB en T60. */
  function dampingConstant(rt60Sec) {
    return rt60Sec > 0 ? (3 * Math.LN10) / rt60Sec : null;
  }

  /** Ancho de banda de media potencia (-3 dB) de un modo: Δf = δ/π ≈ 2,2 / T60 [Hz]. */
  function modalBandwidthHz(rt60Sec) {
    const d = dampingConstant(rt60Sec);
    return d === null ? null : d / Math.PI;
  }

  /**
   * Densidad modal [modos/Hz] con los tres términos de Morse:
   *   dN/df = 4πV f²/c³ + πS f/(2c²) + L/(8c)    (volumen, superficie, aristas)
   */
  function modalDensityPerHz(fHz, lengthM, widthM, heightM, cMps) {
    const V = lengthM * widthM * heightM;
    const S = 2 * (lengthM * widthM + lengthM * heightM + widthM * heightM);
    const E = 4 * (lengthM + widthM + heightM);
    return (4 * Math.PI * V * fHz * fHz) / (cMps ** 3) + (Math.PI * S * fHz) / (2 * cMps * cMps) + E / (8 * cMps);
  }

  /**
   * Agrupa modos que caen dentro de una ventana de `windowHz` (p. ej. el ancho de banda modal).
   * Sin solapamiento entre grupos. Solo cuenta modos <= maxHz si se indica.
   */
  function clusterModes(modes, windowHz, minCount, maxHz) {
    const list = Number.isFinite(maxHz) ? modes.filter((m) => m.freqHz <= maxHz) : modes;
    const clusters = [];
    for (let i = 0; i < list.length; i++) {
      const group = [list[i]];
      for (let j = i + 1; j < list.length && list[j].freqHz - list[i].freqHz <= windowHz; j++) group.push(list[j]);
      if (group.length >= minCount) {
        clusters.push({
          centerHz: group.reduce((s, m) => s + m.freqHz, 0) / group.length,
          count: group.length,
          modes: group
        });
        i += group.length - 1;
      }
    }
    return clusters;
  }

  // ---------------------------------------------------------------------------------------
  // Proporciones de sala y criterio de Bonello
  // ---------------------------------------------------------------------------------------

  // Relaciones H:W:L clásicas (H = 1). Fuentes: Sepmeyer 1965, Louden 1971, Bolt 1946, IEC 60268-13.
  const RATIO_PRESETS = [
    { name: 'Sepmeyer A', source: 'Sepmeyer 1965', ratio: [1, 1.14, 1.39] },
    { name: 'Sepmeyer B', source: 'Sepmeyer 1965', ratio: [1, 1.28, 1.54] },
    { name: 'Sepmeyer C', source: 'Sepmeyer 1965', ratio: [1, 1.6, 2.33] },
    { name: 'Louden 1', source: 'Louden 1971', ratio: [1, 1.4, 1.9] },
    { name: 'Louden 2', source: 'Louden 1971', ratio: [1, 1.3, 1.9] },
    { name: 'Louden 3', source: 'Louden 1971', ratio: [1, 1.5, 2.1] },
    { name: 'Bolt 1:1,26:1,59', source: 'Bolt 1946', ratio: [1, 1.26, 1.59] },
    { name: 'Bolt 2:3:5', source: 'Bolt 1946', ratio: [1, 1.5, 2.5] },
    { name: 'IEC 60268-13', source: 'IEC 60268-13', ratio: [1, 1.96, 2.59] }
  ];

  /**
   * Evalúa las proporciones de la sala.
   *  - ITU-R BS.1116 / EBU Tech 3276:  1,1·w/h ≤ l/h ≤ 4,5·w/h − 4,  con l/h < 3 y w/h < 3
   *    (l ≥ w: dimensiones horizontales; h: altura).
   *  - Relación más cercana de la lista clásica (normalizada a la dimensión menor).
   *  - Dimensiones casi iguales o múltiplos enteros (generan modos axiales coincidentes).
   */
  function roomRatios(lengthM, widthM, heightM) {
    if (!(lengthM > 0 && widthM > 0 && heightM > 0)) return null;

    const l = Math.max(lengthM, widthM);
    const w = Math.min(lengthM, widthM);
    const h = heightM;
    const lh = l / h;
    const wh = w / h;
    const lowerOk = lh >= 1.1 * wh;
    const upperOk = lh <= 4.5 * wh - 4;
    const capsOk = lh < 3 && wh < 3;
    const itu = { lh, wh, lowerOk, upperOk, capsOk, passes: lowerOk && upperOk && capsOk };

    const sorted = [lengthM, widthM, heightM].slice().sort((a, b) => a - b);
    const normalized = [1, sorted[1] / sorted[0], sorted[2] / sorted[0]];
    let nearest = null;
    RATIO_PRESETS.forEach((p) => {
      const dist = Math.hypot(normalized[1] - p.ratio[1], normalized[2] - p.ratio[2]);
      if (!nearest || dist < nearest.distance) nearest = { name: p.name, source: p.source, ratio: p.ratio, distance: dist };
    });

    const pairs = [
      ['length/width', lengthM, widthM],
      ['length/height', lengthM, heightM],
      ['width/height', widthM, heightM]
    ];
    const nearEqual = [];
    const integerMultiples = [];
    pairs.forEach(([label, a, b]) => {
      const r = Math.max(a, b) / Math.min(a, b);
      const n = Math.round(r);
      if (r < 1.05) nearEqual.push({ pair: label, ratio: r });
      else if (n >= 2 && Math.abs(r - n) / n < 0.03) integerMultiples.push({ pair: label, ratio: r, multiple: n });
    });

    return { normalized, itu, nearest, nearEqual, integerMultiples };
  }

  /**
   * Criterio de Bonello (versión simplificada): modos por banda de tercio de octava que no deben
   * decrecer al subir en frecuencia, y sin modos axiales coincidentes (dentro de `coincidenceHz`)
   * en una misma banda. Es un indicador orientativo, no una garantía de respuesta plana.
   */
  const THIRD_OCT_CENTERS = [20, 25, 31.5, 40, 50, 63, 80, 100, 125, 160, 200];

  function bonelloCriterion(modes, opts) {
    const o = opts || {};
    const coincidenceHz = o.coincidenceHz || 5;
    const edge = Math.pow(2, 1 / 6);
    const bands = THIRD_OCT_CENTERS.map((c) => ({ centerHz: c, lowHz: c / edge, highHz: c * edge, count: 0, axial: [] }));
    modes.forEach((m) => {
      const b = bands.find((x) => m.freqHz >= x.lowHz && m.freqHz < x.highHz);
      if (!b) return;
      b.count++;
      if (m.type === 'axial') b.axial.push(m);
    });

    const firstIdx = bands.findIndex((b) => b.count > 0);
    const decreases = [];
    if (firstIdx >= 0) {
      for (let i = firstIdx + 1; i < bands.length; i++) {
        if (bands[i].count < bands[i - 1].count) {
          decreases.push({ fromHz: bands[i - 1].centerHz, toHz: bands[i].centerHz, fromCount: bands[i - 1].count, toCount: bands[i].count });
        }
      }
    }

    const coincidences = [];
    bands.forEach((b) => {
      for (let i = 0; i < b.axial.length; i++) {
        for (let j = i + 1; j < b.axial.length; j++) {
          const A = b.axial[i], B = b.axial[j];
          const axisOf = (m) => (m.nx ? 'x' : m.ny ? 'y' : 'z');
          if (axisOf(A) === axisOf(B)) continue; // armónicos de un mismo eje no cuentan como coincidencia
          const d = Math.abs(A.freqHz - B.freqHz);
          // tolerancia: 5 Hz como máximo, pero nunca más de 3 % de la frecuencia (a 100 Hz = 3 Hz)
          const tol = Math.min(coincidenceHz, 0.03 * A.freqHz);
          if (d <= tol) coincidences.push({ bandHz: b.centerHz, a: b.axial[i], b: b.axial[j], deltaHz: d });
        }
      }
    });

    return {
      bands: bands.map(({ centerHz, lowHz, highHz, count }) => ({ centerHz, lowHz, highHz, count })),
      decreases,
      coincidences,
      monotonic: decreases.length === 0,
      passes: decreases.length === 0 && coincidences.length === 0
    };
  }

  // ---------------------------------------------------------------------------------------
  // Respuesta en frecuencia
  // ---------------------------------------------------------------------------------------

  /** Autofunción normalizada del modo (nx,ny,nz) en la posición p: √(εx·εy·εz/V)·Π cos(nπ·/L). */
  function modeShape(mode, room, p, volume) {
    const eps = (n) => (n === 0 ? 1 : 2);
    return Math.sqrt((eps(mode.nx) * eps(mode.ny) * eps(mode.nz)) / volume)
      * Math.cos((mode.nx * Math.PI * p.x) / room.length)
      * Math.cos((mode.ny * Math.PI * p.y) / room.width)
      * Math.cos((mode.nz * Math.PI * p.z) / room.height);
  }

  /**
   * Respuesta de la sala en dB relativos al campo directo del emisor principal en el oyente.
   *
   * Modelo: función de Green modal de sala rectangular de paredes rígidas con amortiguamiento
   * uniforme (todos los modos decaen con el mismo T60):
   *     G(r) = Σ_n ψn(rs)·ψn(r) / (kn² − k² + 2j·(δ/c)·k)
   * normalizada igual que el campo libre G0 = e^{-jkr}/(4πr), así 0 dB = campo directo solo.
   *
   * sources: [{ pos: {x,y,z}, gain: (f)=>número }]; el primero es el emisor de referencia.
   * opts.maxModeHz: tope de modos incluidos (por defecto 2× la frecuencia máxima pedida).
   */
  function modalResponseDb(room, sources, listener, cMps, rt60Sec, freqs, opts) {
    const o = opts || {};
    const volume = room.length * room.width * room.height;
    const fTop = Math.max.apply(null, freqs);
    const maxModeHz = o.maxModeHz || Math.max(400, 2 * fTop);
    const modes = roomModes(room.length, room.width, room.height, cMps, maxModeHz);
    const delta = dampingConstant(rt60Sec);

    const kn2 = new Float64Array(modes.length);
    const psiR = new Float64Array(modes.length);
    const psiS = sources.map(() => new Float64Array(modes.length));
    modes.forEach((m, i) => {
      const kn = (2 * Math.PI * m.freqHz) / cMps;
      kn2[i] = kn * kn;
      psiR[i] = modeShape(m, room, listener, volume);
      sources.forEach((s, si) => { psiS[si][i] = modeShape(m, room, s.pos, volume); });
    });

    const ref = sources[0].pos;
    const rDirect = Math.max(0.05, Math.hypot(ref.x - listener.x, ref.y - listener.y, ref.z - listener.z));
    // 0 dB = campo directo con el mismo amortiguamiento volumétrico del modelo (e^{-δ r/c}/(4πr));
    // así la sala vacía y muy amortiguada converge a 0 dB y no a una atenuación artificial.
    const g0 = Math.exp((-delta * rDirect) / cMps) / (4 * Math.PI * rDirect);

    return freqs.map((f) => {
      const k = (2 * Math.PI * f) / cMps;
      const k2 = k * k;
      const damp = (2 * delta * k) / cMps;
      let re = 0;
      let im = 0;
      for (let i = 0; i < modes.length; i++) {
        let w = 0;
        for (let si = 0; si < sources.length; si++) w += sources[si].gain(f) * psiS[si][i];
        const a = kn2[i] - k2;
        const den = a * a + damp * damp;
        const num = w * psiR[i];
        re += (num * a) / den;
        im += (-num * damp) / den;
      }
      return 20 * Math.log10(Math.max(1e-6, Math.hypot(re, im) / g0));
    });
  }

  /**
   * SBIR de primer orden: campo directo + 6 fuentes imagen (una por frontera) con coeficiente de
   * reflexión de presión R, en dB relativos al campo directo solo.
   */
  function boundaryResponseDb(room, spk, listener, cMps, freqs, reflection) {
    const R = Number.isFinite(reflection) ? Math.min(1, Math.max(0, reflection)) : 0.9;
    const dist = (a, b) => Math.max(0.05, Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z));
    // spk puede ser una posición {x,y,z} (un emisor) o una lista [{pos, gain(f)}] (monitor + sub);
    // el primero es la referencia (0 dB = su campo directo solo).
    const list = Array.isArray(spk) ? spk : [{ pos: spk, gain: () => 1 }];
    const r0 = dist(list[0].pos, listener);
    const prepared = list.map((s) => ({
      gain: s.gain || (() => 1),
      direct: dist(s.pos, listener),
      images: core.BOUNDARIES.map((bd) => dist(core.imageSource(room, s.pos, bd), listener))
    }));
    return freqs.map((f) => {
      const k = (2 * Math.PI * f) / cMps;
      let re = 0;
      let im = 0;
      prepared.forEach((s) => {
        const g = s.gain(f);
        re += (g * Math.cos(k * s.direct)) / s.direct;
        im -= (g * Math.sin(k * s.direct)) / s.direct;
        s.images.forEach((ri) => {
          re += (g * R * Math.cos(k * ri)) / ri;
          im -= (g * R * Math.sin(k * ri)) / ri;
        });
      });
      return 20 * Math.log10(Math.max(1e-6, Math.hypot(re, im) * r0));
    });
  }

  /** Magnitud de un filtro Linkwitz-Riley de 4.º orden en f (pasa-bajos o pasa-altos), sumando 1 en fase. */
  function linkwitzRiley4(f, fcHz, type) {
    const x = Math.pow(f / fcHz, 4);
    return type === 'low' ? 1 / (1 + x) : x / (1 + x);
  }


  // ---------------------------------------------------------------------------------------
  // RT60 por banda de octava (Sabine y Eyring) con absorción del aire
  // ---------------------------------------------------------------------------------------

  /** Bandas de octava usadas para el RT60 (125 Hz – 4 kHz, las que cubren las tablas de α habituales). */
  const RT60_BANDS_HZ = [125, 250, 500, 1000, 2000, 4000];

  /**
   * Coeficientes de absorción por banda (125, 250, 500, 1k, 2k, 4k) de cada material.
   * Son valores TÍPICOS de tablas publicadas / rangos de fabricante, aproximados: para un producto concreto
   * conviene usar el α del ensayo del fabricante. El valor de 500 Hz coincide con el α único que usa el resto de la estación.
   */
  const MATERIAL_BANDS = {
    drywall:  { alpha: 0.05, bands: [0.29, 0.10, 0.05, 0.04, 0.07, 0.09] },
    concrete: { alpha: 0.03, bands: [0.02, 0.03, 0.03, 0.04, 0.05, 0.07] },
    glass:    { alpha: 0.04, bands: [0.18, 0.06, 0.04, 0.03, 0.02, 0.02] },
    wood:     { alpha: 0.10, bands: [0.15, 0.11, 0.10, 0.07, 0.06, 0.07] },
    carpet:   { alpha: 0.25, bands: [0.06, 0.15, 0.25, 0.40, 0.60, 0.65] },
    act_ceil: { alpha: 0.55, bands: [0.45, 0.45, 0.55, 0.70, 0.75, 0.70] },
    foam_50:  { alpha: 0.65, bands: [0.10, 0.30, 0.65, 0.90, 0.95, 0.95] },
    bass_100: { alpha: 0.85, bands: [0.50, 0.80, 0.85, 0.90, 0.95, 0.95] }
  };

  /**
   * Atenuación del sonido en el aire (ISO 9613-1), en dB/m, para tono puro.
   * tempC en °C, rhPercent = humedad relativa en %, pressureKpa = presión atmosférica.
   */
  function airAbsorptionDbPerM(freqHz, tempC = 20, rhPercent = 50, pressureKpa = 101.325) {
    const T = tempC + 273.15;
    const T0 = 293.15;
    const T01 = 273.16;
    const pr = 101.325;
    const rel = pressureKpa / pr;
    const C = -6.8346 * Math.pow(T01 / T, 1.261) + 4.6151;
    const h = rhPercent * Math.pow(10, C) / rel; // concentración molar de vapor de agua, %
    const frO = (24 + 4.04e4 * h * (0.02 + h) / (0.391 + h)) / 1; // relajación del oxígeno (Hz)
    const frN = Math.pow(T / T0, -0.5) * (9 + 280 * h * Math.exp(-4.170 * (Math.pow(T / T0, -1 / 3) - 1)));
    const f2 = freqHz * freqHz;
    const alpha = 8.686 * f2 * (
      1.84e-11 * (1 / rel) * Math.sqrt(T / T0) +
      Math.pow(T / T0, -2.5) * (
        0.01275 * Math.exp(-2239.1 / T) / (frO + f2 / frO) +
        0.1068 * Math.exp(-3352 / T) / (frN + f2 / frN)
      )
    );
    return alpha;
  }

  /** Coeficiente de absorción del aire m (1/m, en energía) = α_dB / (10·log10 e). */
  function airEnergyAttenuationPerM(freqHz, tempC, rhPercent) {
    return airAbsorptionDbPerM(freqHz, tempC, rhPercent) / (10 * Math.LOG10E);
  }

  /**
   * RT60 por banda para una sala con superficies de α dependiente de la frecuencia.
   *   surfaces: [{ areaM2, alphas: [6 valores] }]
   *   Sabine:  T = 0.161 V / (Σ S·α + 4 m V)
   *   Eyring:  T = 0.161 V / (−S ln(1 − ᾱ) + 4 m V)
   * Devuelve una fila por banda, con las absorciones en sabins métricos (m²).
   */
  function rt60ByBand({ volumeM3, surfaces, tempC = 20, rhPercent = 50, includeAir = true, bandsHz = RT60_BANDS_HZ }) {
    const totalArea = surfaces.reduce((a, s) => a + s.areaM2, 0);
    if (!(volumeM3 > 0 && totalArea > 0)) return [];
    return bandsHz.map((freq, i) => {
      const surfaceSabins = surfaces.reduce((a, s) => a + s.areaM2 * s.alphas[i], 0);
      const airSabins = includeAir ? 4 * airEnergyAttenuationPerM(freq, tempC, rhPercent) * volumeM3 : 0;
      const alphaMean = surfaceSabins / totalArea;
      const eyringSurface = -totalArea * Math.log(1 - Math.min(0.999, Math.max(1e-6, alphaMean)));
      const aSabine = surfaceSabins + airSabins;
      return {
        freqHz: freq,
        alphaMean,
        surfaceSabins,
        airSabins,
        totalSabins: aSabine,
        sabineSec: aSabine > 0 ? (0.161 * volumeM3) / aSabine : null,
        eyringSec: (0.161 * volumeM3) / (eyringSurface + airSabins)
      };
    });
  }


  /**
   * Aplica un tratamiento acústico a las superficies de la sala.
   *   surfaces:   [{ key: 'walls'|'ceil'|'floor', areaM2, alphas:[6] }]
   *   treatments: [{ group: 'walls'|'ceil'|'floor'|'free', mat, areaM2 }]
   * En walls/ceil/floor el tratamiento REEMPLAZA el material de esa superficie en el área indicada
   * (se limita al área que queda sin tratar). 'free' = paneles, nubes o trampas exentas: suman superficie
   * absorbente nueva (α del material) sin quitar nada.
   * Devuelve { surfaces, applied:[{index, group, mat, requestedM2, appliedM2}] }.
   */
  function applyTreatments(surfaces, treatments, materialBands = MATERIAL_BANDS) {
    const base = surfaces.map((s) => Object.assign({}, s));
    const remain = {};
    base.forEach((s) => { remain[s.key] = s.areaM2; });
    const extra = [];
    const applied = [];
    (treatments || []).forEach((t, index) => {
      const m = materialBands[t && t.mat];
      const req = Number(t && t.areaM2);
      if (!m || !(req > 0)) return;
      if (t.group === 'free') {
        extra.push({ key: 'free', areaM2: req, alphas: m.bands.slice() });
        applied.push({ index, group: 'free', mat: t.mat, requestedM2: req, appliedM2: req });
        return;
      }
      const surf = base.find((s) => s.key === t.group);
      if (!surf) return;
      const take = Math.min(req, remain[t.group]);
      if (!(take > 0)) {
        applied.push({ index, group: t.group, mat: t.mat, requestedM2: req, appliedM2: 0 });
        return;
      }
      remain[t.group] -= take;
      surf.areaM2 -= take;
      extra.push({ key: t.group + '-treated', areaM2: take, alphas: m.bands.slice() });
      applied.push({ index, group: t.group, mat: t.mat, requestedM2: req, appliedM2: take });
    });
    return { surfaces: base.concat(extra).filter((s) => s.areaM2 > 1e-9), applied };
  }

  /**
   * Absorción (sabins) que habría que AGREGAR (+) o QUITAR (−) para que el RT60 de Sabine llegue al objetivo.
   */
  function absorptionToReachTarget(volumeM3, targetSec, currentTotalSabins) {
    if (!(volumeM3 > 0 && targetSec > 0)) return null;
    return (0.161 * volumeM3) / targetSec - currentTotalSabins;
  }

  // ---------------------------------------------------------------------------------------
  // Nulos SBIR por frontera y modos axiales críticos
  // ---------------------------------------------------------------------------------------

  /**
   * Primeros nulos de interferencia de cada frontera cercana (front, side, floor_ceil).
   * Con diferencia de camino Δ entre el sonido directo y el reflejado, hay cancelación
   * cuando Δ = (2k−1)·λ/2  →  f_k = (2k−1)·c / (2Δ).
   * paths: { front: {deltaM}, side: {deltaM}, floor_ceil: {deltaM} } (como devuelve nearestBoundaries).
   * Se limita a los primeros `maxPerBoundary` nulos de cada una: los de orden alto están tan juntos
   * que cualquier coincidencia con un modo carecería de significado.
   */
  function boundaryNulls(paths, cMps, maxHz = 500, maxPerBoundary = 3) {
    const out = [];
    if (!paths || !(cMps > 0)) return out;
    ['front', 'side', 'floor_ceil'].forEach((boundary) => {
      const p = paths[boundary];
      if (!p || !(p.deltaM > 0)) return;
      for (let k = 1; k <= maxPerBoundary; k++) {
        const f = ((2 * k - 1) * cMps) / (2 * p.deltaM);
        if (f > maxHz) break;
        out.push({ boundary, k, freqHz: f });
      }
    });
    return out.sort((a, b) => a.freqHz - b.freqHz);
  }

  /**
   * Modos axiales por debajo de Schroeder que caen a menos de `toleranceOct` octavas de un nulo SBIR:
   * son los que el oyente percibe como un agujero grave que ningún cambio de nivel arregla.
   * Devuelve un elemento por modo, con el nulo más cercano.
   */
  function criticalAxialModes(modes, nulls, { schroederHz = Infinity, toleranceOct = 1 / 6 } = {}) {
    if (!Array.isArray(modes) || !Array.isArray(nulls) || !nulls.length) return [];
    const out = [];
    modes.forEach((m) => {
      if (m.type !== 'axial' || !(m.freqHz > 0) || m.freqHz > schroederHz) return;
      let best = null;
      nulls.forEach((n) => {
        const off = Math.log2(m.freqHz / n.freqHz);
        if (Math.abs(off) <= toleranceOct && (!best || Math.abs(off) < Math.abs(best.offsetOct))) {
          best = { mode: m, boundary: n.boundary, k: n.k, nullHz: n.freqHz, offsetOct: off };
        }
      });
      if (best) out.push(best);
    });
    return out.sort((a, b) => a.mode.freqHz - b.mode.freqHz);
  }


  // ---------------------------------------------------------------------------------------
  // Criterios de diagnóstico SBIR (los mismos que la calculadora SBIR suelta)
  // ---------------------------------------------------------------------------------------

  /**
   * Semáforo del nulo primario de la pared frontal.
   * Rojo: nulo en la banda crítica 60–170 Hz. Ámbar: fuera de ella pero con el monitor a 0,40–1,60 m
   * de la pared, o nulo entre 170 y 350 Hz. Verde: el resto.
   */
  function sbirZone(fNullHz, frontDistM) {
    if (!(fNullHz > 0)) return null;
    if (fNullHz >= 60 && fNullHz <= 170) return 'red';
    if ((frontDistM >= 0.40 && frontDistM <= 1.60) || (fNullHz > 170 && fNullHz <= 350)) return 'amber';
    return 'green';
  }

  /** Zona de un nulo cualquiera (sin considerar la distancia): crítica, moderada, grave profundo o alta. */
  function nullBand(fNullHz) {
    if (!(fNullHz > 0)) return null;
    if (fNullHz < 60) return 'deep';
    if (fNullHz <= 170) return 'red';
    if (fNullHz <= 350) return 'amber';
    return 'high';
  }

  /** Consejo según la distancia monitor–frontera: cerca (< 0,55 m), media (≤ 1,35 m) o lejos. */
  function sbirDistanceBand(distM) {
    if (!(distM > 0)) return null;
    return distM < 0.55 ? 'close' : distM <= 1.35 ? 'mid' : 'far';
  }

  /** Frecuencia aproximada del rebote en el escritorio: c / (4 · 2|z_monitor − z_escritorio|). */
  function deskBounceHz(cMps, spkZM, deskHeightM) {
    if (!(cMps > 0) || !Number.isFinite(spkZM) || !Number.isFinite(deskHeightM)) return null;
    const bounce = Math.max(0.05, Math.abs(spkZM - deskHeightM) * 2);
    return Math.round(cMps / (4 * bounce));
  }

  return {
    applyTreatments,
    sbirZone,
    nullBand,
    sbirDistanceBand,
    deskBounceHz,
    boundaryNulls,
    criticalAxialModes,
    RATIO_PRESETS,
    THIRD_OCT_CENTERS,
    roomModes,
    schroederFrequency,
    dampingConstant,
    modalBandwidthHz,
    modalDensityPerHz,
    clusterModes,
    roomRatios,
    bonelloCriterion,
    modeShape,
    modalResponseDb,
    boundaryResponseDb,
    linkwitzRiley4,
    RT60_BANDS_HZ,
    MATERIAL_BANDS,
    airAbsorptionDbPerM,
    airEnergyAttenuationPerM,
    rt60ByBand,
    absorptionToReachTarget
  };
});
