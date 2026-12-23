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

  return {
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
