/**
 * WavingTools - Motor de cálculo y alertas: Estación de Cadena de Señal y Potencia
 * Evalúa resistencia de cable de parlante, pérdida en dB/%, Damping Factor efectivo y alertas.
 * Depende de window.WavingBridge.
 */
(function (window) {
  'use strict';

  const I18N = window.WavingI18N;
  const tr = (key, vars) => (I18N ? I18N.tr(key, vars) : key);

  const METERS_PER_FOOT = 0.3048;

  // Resistividad eléctrica aproximada a 20 °C en ohm * metro
  const RESISTIVITY_OHM_M = {
    OFC: 1.724e-8, // Cobre libre de oxígeno
    CCA: 2.8e-8    // Aluminio bañado en cobre (referencia típica ~+62% vs OFC)
  };

  function toMeters(value, unit) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return null;
    return unit === 'ft' ? n * METERS_PER_FOOT : n;
  }

  function awgToMm2(awg) {
    const g = Number(awg);
    if (!Number.isFinite(g)) return null;
    return 0.012668 * Math.pow(92, (36 - g) / 19.5);
  }

  function mm2ToAwgApprox(mm2) {
    const a = Number(mm2);
    if (!Number.isFinite(a) || a <= 0) return null;
    const awg = 36 - 19.5 * (Math.log(a / 0.012668) / Math.log(92));
    return Number(awg.toFixed(1));
  }

  /**
   * 1. Resistencia serie total (ida + vuelta = 2 * L).
   * areaMm2 * 1e-6 convierte mm^2 a m^2.
   */
  function computeCableResistanceOhm(lengthM, areaMm2, material = 'OFC', tempC = 20) {
    if (!lengthM || lengthM <= 0 || !areaMm2 || areaMm2 <= 0) return null;

    const matKey = material === 'CCA' ? 'CCA' : 'OFC';
    const baseRho = RESISTIVITY_OHM_M[matKey];
    const alphaCu = 0.00393; // Coeficiente térmico aproximado por °C
    const t = Number.isFinite(Number(tempC)) ? Number(tempC) : 20;
    const rhoTemp = baseRho * (1 + alphaCu * (t - 20));

    const areaM2 = areaMm2 * 1e-6;
    const roundTripLengthM = 2 * lengthM;
    const resistanceOhm = (rhoTemp * roundTripLengthM) / areaM2;

    return {
      material: matKey,
      roundTripLengthM: Number(roundTripLengthM.toFixed(2)),
      areaMm2: Number(areaMm2.toFixed(3)),
      awgApprox: mm2ToAwgApprox(areaMm2),
      resistanceOhm: Number(resistanceOhm.toFixed(4))
    };
  }

  /**
   * 2. Pérdida de inserción (dB / %), Damping Factor efectivo y potencia/corriente opcional.
   */
  function evaluateLoadAndDamping({
    resistanceOhm,
    loadOhm = 8,
    ampDf = 200,
    powerWatts = null
  }) {
    const rCable = Number(resistanceOhm);
    const zLoad = Number(loadOhm);
    if (!Number.isFinite(rCable) || rCable < 0 || !Number.isFinite(zLoad) || zLoad <= 0) {
      return null;
    }

    // Caída de tensión/nivel en dB (divisor resistivo con carga nominal)
    const voltageRatio = zLoad / (zLoad + rCable);
    const lossDb = Number((20 * Math.log10(voltageRatio)).toFixed(2));

    // Fracción de potencia disipada en el cable respecto a potencia entregada a la rama
    const powerShareLossPct = Number(((rCable / (zLoad + rCable)) * 100).toFixed(2));

    // Pérdida relativa en carga respecto a conexión ideal sin resistencia de cable
    const loadPowerLossPct = Number(((1 - voltageRatio * voltageRatio) * 100).toFixed(2));

    // Impedancia interna del amplificador referida a 8 ohm
    const dfNominal = Number.isFinite(Number(ampDf)) && Number(ampDf) > 0 ? Number(ampDf) : 200;
    const zOutAmp = 8 / dfNominal;
    const totalSourceImpedance = zOutAmp + rCable;
    const effectiveDf = Number((zLoad / totalSourceImpedance).toFixed(1));

    // Datos térmicos / corriente si se indica potencia RMS
    let thermal = null;
    const pW = Number(powerWatts);
    if (Number.isFinite(pW) && pW > 0) {
      const iRms = Math.sqrt(pW / (zLoad + rCable));
      const cableHeatWatts = iRms * iRms * rCable;
      const speakerWatts = iRms * iRms * zLoad;
      thermal = {
        currentArms: Number(iRms.toFixed(2)),
        speakerWatts: Number(speakerWatts.toFixed(1)),
        cableHeatWatts: Number(cableHeatWatts.toFixed(2))
      };
    }

    return {
      loadOhm: zLoad,
      resistanceOhm: Number(rCable.toFixed(4)),
      lossDb,
      powerShareLossPct,
      loadPowerLossPct,
      ampDfNominal: dfNominal,
      zOutAmp: Number(zOutAmp.toFixed(4)),
      effectiveDf,
      thermal
    };
  }

  /**
   * 3. Evaluación integral de la estación y generación de alertas técnicas.
   */
  function evaluateSignalChainStation(overrideInput = null) {
    const bridge = window.WavingBridge;
    const state = bridge ? bridge.loadState() : { meta: {}, signalChain: {} };

    const unit = overrideInput?.unit || state.meta?.unit || 'm';
    const tempC = Number.isFinite(Number(overrideInput?.tempC))
      ? Number(overrideInput.tempC)
      : (state.meta?.tempC ?? 20);

    const sc = Object.assign({}, state.signalChain || {}, overrideInput?.signalChain || {});
    const lengthM = toMeters(sc.cableLength, unit);

    let areaMm2 = null;
    if (Number.isFinite(Number(sc.areaMm2)) && Number(sc.areaMm2) > 0) {
      areaMm2 = Number(sc.areaMm2);
    } else if (Number.isFinite(Number(sc.gaugeAwg)) && sc.gaugeAwg !== '') {
      areaMm2 = awgToMm2(sc.gaugeAwg);
    }

    const material = sc.material === 'CCA' ? 'CCA' : 'OFC';
    // sc.loadOhm = impedancia de CADA parlante; la carga total sale del cableado (serie / paralelo)
    const zEach = Number.isFinite(Number(sc.loadOhm)) && Number(sc.loadOhm) > 0 ? Number(sc.loadOhm) : 8;
    const count = Math.max(1, Math.min(16, Math.floor(Number(sc.speakerCount) || 1)));
    const CABLE = window.WavingCable;
    const load = CABLE
      ? CABLE.combineLoads({ zEach, count, wiring: sc.wiring })
      : { totalOhm: zEach, count: 1, zEach, wiring: 'parallel', fallback: false, powerShare: 1 };
    const loadOhm = load.totalOhm;
    const ampDf = Number.isFinite(Number(sc.ampDf)) && Number(sc.ampDf) > 0 ? Number(sc.ampDf) : 200;

    const cable = computeCableResistanceOhm(lengthM, areaMm2, material, tempC);
    const metrics = cable
      ? evaluateLoadAndDamping({
          resistanceOhm: cable.resistanceOhm,
          loadOhm,
          ampDf,
          powerWatts: sc.powerWatts
        })
      : null;

    const alerts = [];
    const posNum = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
    const ampMinOhm = posNum(sc.ampMinOhm);
    const ratingW = posNum(sc.speakerRatingW);
    const powerW = posNum(sc.powerWatts);
    const perSpeakerW = powerW ? powerW * load.powerShare : null;
    const fmt1 = (v) => Number(v.toFixed(1));

    // Respuesta en frecuencia a través del cable (modelo simple, aproximado)
    let response = null;
    if (CABLE && cable && lengthM) {
      const model = {};
      if (posNum(sc.spkRe)) model.re = posNum(sc.spkRe);
      if (posNum(sc.spkLeMh)) model.leH = posNum(sc.spkLeMh) * 1e-3;
      if (posNum(sc.spkFs)) model.fs = posNum(sc.spkFs);
      response = CABLE.responseThroughCable({
        resistanceOhm: cable.resistanceOhm,
        lengthM,
        inductanceUhPerM: Number.isFinite(Number(sc.cableInductanceUhPerM)) && Number(sc.cableInductanceUhPerM) >= 0 && sc.cableInductanceUhPerM !== null && sc.cableInductanceUhPerM !== ''
          ? Number(sc.cableInductanceUhPerM) : 0.7,
        ampDf,
        zNominal: zEach,
        totalOhm: loadOhm,
        model
      });
    }

    // Alerta E: la carga total cae por debajo de la impedancia mínima del ampli
    if (ampMinOhm && loadOhm < ampMinOhm - 1e-9) {
      alerts.push({
        id: 'amp-min-impedance',
        severity: 'warning',
        title: tr('sc2.alert.minz.title', { z: fmt1(loadOhm), min: ampMinOhm }),
        detail: tr('sc2.alert.minz.detail', { n: load.count, each: zEach })
      });
    }

    // Alerta F: potencia por parlante mayor a su capacidad
    if (perSpeakerW && ratingW && perSpeakerW > ratingW + 1e-9) {
      alerts.push({
        id: 'speaker-power-over-rating',
        severity: 'warning',
        title: tr('sc2.alert.power.title', { p: fmt1(perSpeakerW), rating: ratingW }),
        detail: tr('sc2.alert.power.detail', { n: load.count })
      });
    }

    // Alerta G: serie-paralelo pedido pero no aplicable
    if (load.fallback) {
      alerts.push({
        id: 'wiring-fallback',
        severity: 'info',
        title: tr('sc2.alert.fallback.title', { n: load.count }),
        detail: tr('sc2.alert.fallback.detail')
      });
    }

    // Alerta H: el cable colorea la respuesta (diferencia pico a pico del aporte del cable)
    if (response && response.cableSpreadDb > 0.5) {
      alerts.push({
        id: 'cable-response-coloration',
        severity: response.cableSpreadDb > 1 ? 'warning' : 'info',
        title: tr('sc2.alert.color.title', { db: Number(response.cableSpreadDb.toFixed(2)) }),
        detail: tr('sc2.alert.color.detail')
      });
    }

    // Alerta A: Pérdida de nivel mayor a 0.5 dB
    if (metrics && Math.abs(metrics.lossDb) > 0.5) {
      alerts.push({
        id: 'cable-level-loss',
        severity: 'warning',
        title: tr('sc.alert.loss.title', { db: metrics.lossDb, pct: metrics.loadPowerLossPct }),
        detail: tr('sc.alert.loss.detail', { r: metrics.resistanceOhm, load: metrics.loadOhm })
      });
    }

    // Alerta B: Damping Factor efectivo bajo (< 20)
    if (metrics && metrics.effectiveDf < 20) {
      alerts.push({
        id: 'low-effective-df',
        severity: 'warning',
        title: tr('sc.alert.df.title', { df: metrics.effectiveDf }),
        detail: tr('sc.alert.df.detail', { nom: metrics.ampDfNominal })
      });
    }

    // Alerta C: Uso de conductor CCA
    if (cable && cable.material === 'CCA') {
      alerts.push({
        id: 'cca-conductor-warning',
        severity: 'info',
        title: tr('sc.alert.cca.title'),
        detail: tr('sc.alert.cca.detail')
      });
    }

    // Alerta D: Carga de baja impedancia (<= 2 ohm)
    if (loadOhm <= 2) {
      alerts.push({
        id: 'low-impedance-load',
        severity: 'info',
        title: tr('sc.alert.low_z.title', { z: Number(loadOhm.toFixed(2)) }),
        detail: tr('sc.alert.low_z.detail')
      });
    }

    return {
      unit,
      tempC,
      cable,
      metrics,
      alerts,
      loadOhm,
      load,
      perSpeakerW,
      lengthM,
      response
    };
  }

  window.SignalChainStationEngine = {
    RESISTIVITY_OHM_M,
    awgToMm2,
    mm2ToAwgApprox,
    computeCableResistanceOhm,
    evaluateLoadAndDamping,
    evaluateSignalChainStation
  };
})(window);
