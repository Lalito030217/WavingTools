/**
 * WavingTools - Matemática de cable de parlante (sin DOM, sin estado).
 *
 *   - resistencia de ida y vuelta, pérdida en dB, damping factor efectivo, calor en el cable
 *   - comparador de calibres, calibre mínimo y largo máximo para un objetivo de pérdida
 *
 * Disponible como window.WavingCable (navegador) y por module.exports (Node, para los tests).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.WavingCable = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Resistividad a 20 °C en ohm·metro (igual que la estación)
  const RESISTIVITY_OHM_M = { OFC: 1.724e-8, CCA: 2.8e-8 };
  const ALPHA_CU = 0.00393; // coeficiente térmico por °C

  const awgToMm2 = (awg) => 0.012668 * Math.pow(92, (36 - awg) / 19.5);

  /** Calibres que se comparan: AWG habituales en audio y secciones métricas comunes. */
  const GAUGES = [
    ...[18, 16, 14, 12, 10, 8].map((awg) => ({ id: `awg${awg}`, label: `AWG ${awg}`, areaMm2: awgToMm2(awg) })),
    ...[1.5, 2.5, 4, 6, 10].map((mm2) => ({ id: `mm${mm2}`, label: `${mm2} mm²`, areaMm2: mm2 }))
  ].sort((a, b) => a.areaMm2 - b.areaMm2);

  function resistivity(material, tempC = 20) {
    const base = RESISTIVITY_OHM_M[material === 'CCA' ? 'CCA' : 'OFC'];
    const t = Number.isFinite(Number(tempC)) ? Number(tempC) : 20;
    return base * (1 + ALPHA_CU * (t - 20));
  }

  /** Resistencia total (ida + vuelta) en ohm. */
  function resistanceOhm(lengthM, areaMm2, material = 'OFC', tempC = 20) {
    if (!(lengthM > 0) || !(areaMm2 > 0)) return null;
    return (resistivity(material, tempC) * 2 * lengthM) / (areaMm2 * 1e-6);
  }

  /** Pérdida de nivel (dB, negativa) del divisor cable + carga. */
  function lossDb(rOhm, loadOhm) {
    return 20 * Math.log10(loadOhm / (loadOhm + rOhm));
  }

  /** Damping factor efectivo: carga / (impedancia de salida del ampli referida a 8 ohm + cable). */
  function effectiveDf(rOhm, loadOhm, ampDf = 200) {
    const df = ampDf > 0 ? ampDf : 200;
    return loadOhm / (8 / df + rOhm);
  }

  /** Calor disipado en el cable (W) con potencia RMS entregada a la rama. */
  function cableHeatW(rOhm, loadOhm, powerW) {
    if (!(powerW > 0)) return null;
    const iRms2 = powerW / (loadOhm + rOhm);
    return iRms2 * rOhm;
  }

  /** Resistencia máxima admisible de cable para que la pérdida no supere maxLossDb (valor positivo). */
  function maxResistanceForLoss(loadOhm, maxLossDb) {
    return loadOhm * (Math.pow(10, maxLossDb / 20) - 1);
  }

  /** Sección mínima (mm²) para cumplir el objetivo de pérdida con ese largo, material y carga. */
  function minimumAreaMm2({ lengthM, material = 'OFC', tempC = 20, loadOhm = 8, maxLossDb = 0.5 }) {
    if (!(lengthM > 0) || !(loadOhm > 0) || !(maxLossDb > 0)) return null;
    const rMax = maxResistanceForLoss(loadOhm, maxLossDb);
    return (resistivity(material, tempC) * 2 * lengthM) / (rMax * 1e-6);
  }

  /** Largo máximo (m) de un cable de esa sección para no superar el objetivo de pérdida. */
  function maxLengthM({ areaMm2, material = 'OFC', tempC = 20, loadOhm = 8, maxLossDb = 0.5 }) {
    if (!(areaMm2 > 0) || !(loadOhm > 0) || !(maxLossDb > 0)) return null;
    const rMax = maxResistanceForLoss(loadOhm, maxLossDb);
    return (rMax * areaMm2 * 1e-6) / (resistivity(material, tempC) * 2);
  }

  /** Calibre estándar más fino que cumple (o null si ninguno de la lista alcanza). */
  function smallestStandardGauge(requiredAreaMm2) {
    if (!(requiredAreaMm2 > 0)) return null;
    return GAUGES.find((g) => g.areaMm2 >= requiredAreaMm2 - 1e-9) || null;
  }

  /** Una fila por calibre con resistencia, pérdida, DF efectivo, calor y si cumple el objetivo. */
  function compareGauges({ lengthM, material = 'OFC', tempC = 20, loadOhm = 8, ampDf = 200, powerW = null, maxLossDb = 0.5 }) {
    if (!(lengthM > 0) || !(loadOhm > 0)) return [];
    return GAUGES.map((g) => {
      const r = resistanceOhm(lengthM, g.areaMm2, material, tempC);
      const loss = lossDb(r, loadOhm);
      return {
        id: g.id,
        label: g.label,
        areaMm2: g.areaMm2,
        resistanceOhm: r,
        lossDb: loss,
        effectiveDf: effectiveDf(r, loadOhm, ampDf),
        heatW: cableHeatW(r, loadOhm, powerW),
        passes: Math.abs(loss) <= maxLossDb + 1e-9
      };
    });
  }


  // ---------- Cargas en serie / paralelo ----------

  /**
   * Impedancia total de `count` parlantes idénticos de `zEach` ohm.
   * wiring: 'parallel' | 'series' | 'seriesParallel' (dos ramas en paralelo, cada una con count/2 en serie;
   * exige count par y >= 4; si no se cumple se cae a paralelo y se avisa con `fallback`).
   */
  function combineLoads({ zEach = 8, count = 1, wiring = 'parallel' }) {
    const z = Number(zEach);
    const n = Math.max(1, Math.floor(Number(count) || 1));
    if (!(z > 0)) return null;
    let mode = wiring === 'series' || wiring === 'seriesParallel' ? wiring : 'parallel';
    let fallback = false;
    if (mode === 'seriesParallel' && !(n >= 4 && n % 2 === 0)) {
      mode = 'parallel';
      fallback = true;
    }
    let total;
    if (n === 1) total = z;
    else if (mode === 'series') total = z * n;
    else if (mode === 'seriesParallel') total = (z * n) / 4;
    else total = z / n;
    return { totalOhm: total, count: n, zEach: z, wiring: mode, fallback, powerShare: 1 / n };
  }

  // ---------- Modelo simple de parlante y respuesta a través del cable ----------

  const cAdd = (a, b) => ({ re: a.re + b.re, im: a.im + b.im });
  const cMul = (a, b) => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
  const cDiv = (a, b) => {
    const d = b.re * b.re + b.im * b.im;
    return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
  };
  const cAbs = (a) => Math.hypot(a.re, a.im);

  /** Valores por defecto del modelo a partir de la impedancia nominal (aproximados, editables). */
  function defaultSpeakerModel(zNominal) {
    return { re: 0.8 * zNominal, leH: zNominal * 1e-4, fs: 50, qms: 3, qes: 0.6 };
  }

  /**
   * Impedancia compleja de un parlante: Re + jωLe + rama motriz paralela RLC (pico en fs).
   * Zmot = Rres / (1 + jQms(f/fs − fs/f)),  Rres = Re·Qms/Qes.
   */
  function speakerImpedance(f, m) {
    const w = 2 * Math.PI * f;
    const rres = (m.re * m.qms) / m.qes;
    const mot = cDiv({ re: rres, im: 0 }, { re: 1, im: m.qms * (f / m.fs - m.fs / f) });
    return cAdd({ re: m.re, im: w * m.leH }, mot);
  }

  /**
   * Respuesta de nivel (dB, relativa a una fuente de tensión ideal) del conjunto ampli + cable + parlante.
   * - model: {re, leH, fs, qms, qes} para UN parlante; se escala por totalOhm/zNominal para el grupo.
   * - rOut = 8/DF (resistiva), cable = R + jωL con L = inductancia/m × largo.
   * Devuelve la curva con cable y la curva solo con la salida del ampli (para ver qué aporta el cable).
   */
  function responseThroughCable({
    resistanceOhm, lengthM, inductanceUhPerM = 0.7, ampDf = 200, zNominal = 8, totalOhm = null, model = null,
    fMin = 20, fMax = 20000, points = 160
  }) {
    if (!(resistanceOhm >= 0) || !(lengthM > 0) || !(zNominal > 0)) return null;
    const total = totalOhm > 0 ? totalOhm : zNominal;
    const scale = total / zNominal;
    const m = Object.assign(defaultSpeakerModel(zNominal), model || {});
    const rOut = 8 / (ampDf > 0 ? ampDf : 200);
    const lCable = (inductanceUhPerM >= 0 ? inductanceUhPerM : 0.7) * 1e-6 * lengthM;
    const freqs = [], db = [], dbAmpOnly = [], zAbs = [];
    for (let i = 0; i < points; i++) {
      const f = fMin * Math.pow(fMax / fMin, i / (points - 1));
      const zs = speakerImpedance(f, m);
      const zl = { re: zs.re * scale, im: zs.im * scale };
      const zsrc = { re: rOut + resistanceOhm, im: 2 * Math.PI * f * lCable };
      const h = cDiv(zl, cAdd(zl, zsrc));
      const h0 = cDiv(zl, cAdd(zl, { re: rOut, im: 0 }));
      freqs.push(f);
      db.push(20 * Math.log10(cAbs(h)));
      dbAmpOnly.push(20 * Math.log10(cAbs(h0)));
      zAbs.push(cAbs(zl));
    }
    const at = (f) => {
      let best = 0;
      for (let i = 1; i < freqs.length; i++) if (Math.abs(Math.log(freqs[i] / f)) < Math.abs(Math.log(freqs[best] / f))) best = i;
      return db[best];
    };
    // Impedancia mínima por encima de la resonancia (zona donde suele estar el "valle" de impedancia)
    let zMin = Infinity, fZMin = null, zMax = 0, fZMax = null;
    for (let i = 0; i < freqs.length; i++) {
      if (zAbs[i] > zMax) { zMax = zAbs[i]; fZMax = freqs[i]; }
      if (freqs[i] >= m.fs * 1.5 && zAbs[i] < zMin) { zMin = zAbs[i]; fZMin = freqs[i]; }
    }
    const lo = Math.min(...db), hi = Math.max(...db);
    // Aporte del cable solo: curva con cable menos curva solo con la salida del ampli
    const diff = db.map((v, i) => v - dbAmpOnly[i]);
    const dAt = (f) => {
      let best = 0;
      for (let i = 1; i < freqs.length; i++) if (Math.abs(Math.log(freqs[i] / f)) < Math.abs(Math.log(freqs[best] / f))) best = i;
      return diff[best];
    };
    return {
      freqs, db, dbAmpOnly, cableDiffDb: diff, zAbs, model: m, rOutOhm: rOut, cableInductanceUH: lCable * 1e6,
      atFsDb: at(m.fs), at1kDb: at(1000), at20kDb: at(20000),
      cableAtFsDb: dAt(m.fs), cableAt1kDb: dAt(1000), cableAt20kDb: dAt(20000),
      cableSpreadDb: Math.max(...diff) - Math.min(...diff),
      minDb: lo, maxDb: hi, spreadDb: hi - lo,
      zMinOhm: zMin, fZMin, zMaxOhm: zMax, fZMax
    };
  }

  return {
    combineLoads,
    defaultSpeakerModel,
    speakerImpedance,
    responseThroughCable,
    RESISTIVITY_OHM_M,
    GAUGES,
    awgToMm2,
    resistivity,
    resistanceOhm,
    lossDb,
    effectiveDf,
    cableHeatW,
    maxResistanceForLoss,
    minimumAreaMm2,
    maxLengthM,
    smallestStandardGauge,
    compareGauges
  };
});
