/**
 * WavingTools - Puente de datos compartido (100% client-side)
 * Conecta calculadoras individuales, estaciones unificadas e informe global.
 */
(function (window) {
  'use strict';

  const STORAGE_KEY = 'wavingtools_session_v1';
  const METERS_PER_FOOT = 0.3048;

  const DEFAULT_STATE = {
    meta: {
      projectName: 'Sesión WavingTools',
      notes: '',
      unit: 'm',            // 'm' | 'ft'
      _lastDataUnit: 'm',   // Unidad de datos por defecto (sesiones viejas y secciones sin registro propio)
      _dataUnits: {},       // Unidad de las longitudes guardadas en cada sección: { room: 'ft', timeWave: 'm', ... }
      tempC: 20,            // Temperatura del aire en °C
      sampleRate: 48000,    // Frecuencia de muestreo en Hz
      updatedAt: null
    },
    room: {
      length: null,
      width: null,
      height: null,
      dFront: null,
      dSide: null,
      dFloorCeil: null,
      listenDist: null,
      totalArea: null,
      meanAlpha: null,
      lastTool: null,
      spkX: null,        // Speaker X (from Front Wall)
      spkY: null,        // Speaker Y (from Left Wall)
      spkZ: null,        // Woofer Height (Floor)
      lisX: null,        // Listener X (from Front Wall)
      lisY: null,        // Listener Y (from Left Wall)
      lisZ: null,        // Ear Height (Floor)
      deskHeight: null,  // Desk / Console Height
      subMode: null,     // 'off' | 'on' (Subwoofer + Crossover)
      xoFreq: null,      // Crossover Frequency (Hz)
      subX: null,        // Subwoofer X (Front Wall)
      subY: null,        // Subwoofer Y (Left Wall)
      subDist: null,     // Subwoofer Wall Distance
    },
    timeWave: {
      bpm: 120,
      subdivision: '1/4',
      freqHz: null,
      deltaDist: null,
      extraDelayMs: 0,
      d1SourceMic: null,
      d2MicSpacing: null,
      lastTool: null
    },
    signalChain: {
      cableLength: null,
      gaugeAwg: null,
      areaMm2: null,
      material: 'OFC',      // 'OFC' | 'CCA'
      loadOhm: 8,
      ampDf: 200,
      powerWatts: null,
      lastTool: null
    },
    report: {
      includedDomains: []   // ['room', 'timeWave', 'signalChain']
    }
  };

  function deepMerge(target, source) {
    const output = Object.assign({}, target);
    if (!source || typeof source !== 'object') return output;

    Object.keys(source).forEach((key) => {
      const val = source[key];
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        output[key] = deepMerge(target[key] || {}, val);
      } else if (val !== undefined) {
        output[key] = val;
      }
    });
    return output;
  }

  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return deepMerge({}, DEFAULT_STATE);
      return deepMerge(DEFAULT_STATE, JSON.parse(raw));
    } catch (_) {
      return deepMerge({}, DEFAULT_STATE);
    }
  }

  function saveState(nextState) {
    nextState.meta = Object.assign({}, nextState.meta, {
      updatedAt: new Date().toISOString()
    });
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch (_) {
      // Si el almacenamiento no está disponible, el estado sigue en memoria
    }
    return nextState;
  }

  /** Unidad en la que están guardadas las longitudes de una sección. */
  function dataUnitFor(state, sectionName) {
    const meta = state.meta || {};
    const per = meta._dataUnits && meta._dataUnits[sectionName];
    return per === 'm' || per === 'ft' ? per : (meta._lastDataUnit || meta.unit || 'm');
  }

  /**
   * Guarda un parche en una sección.
   *
   * opts.lengthUnit + opts.lengthKeys: lo usan las estaciones cuando guardan su formulario completo, con las
   * longitudes en la unidad que se ve en pantalla. Se anota esa unidad para ESA sección y las longitudes que
   * ya estaban guardadas en otra unidad (y que el parche no reescribe) se convierten. Los parches parciales
   * (tratamientos, curvas, etc.) no pasan opts y no tocan la unidad de los datos.
   */
  function updateSection(sectionName, patch, opts) {
    if (!['meta', 'room', 'timeWave', 'signalChain'].includes(sectionName)) {
      return loadState();
    }
    const current = loadState();
    const next = Object.assign({}, current[sectionName], patch);

    if (sectionName !== 'meta' && opts && (opts.lengthUnit === 'm' || opts.lengthUnit === 'ft')) {
      const prevUnit = dataUnitFor(current, sectionName);
      if (prevUnit !== opts.lengthUnit && Array.isArray(opts.lengthKeys)) {
        opts.lengthKeys.forEach((key) => {
          const written = patch && Object.prototype.hasOwnProperty.call(patch, key);
          const v = next[key];
          if (!written && v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v))) {
            next[key] = convertLength(v, prevUnit, opts.lengthUnit);
          }
        });
      }
      current.meta = Object.assign({}, current.meta, {
        _dataUnits: Object.assign({}, current.meta._dataUnits, { [sectionName]: opts.lengthUnit })
      });
    }

    current[sectionName] = next;
    return saveState(current);
  }

  function includeInReport(domain) {
    if (!['room', 'timeWave', 'signalChain'].includes(domain)) return loadState();
    const current = loadState();
    if (!current.report.includedDomains.includes(domain)) {
      current.report.includedDomains.push(domain);
    }
    return saveState(current);
  }

  function resetSession() {
    return saveState(deepMerge({}, DEFAULT_STATE));
  }

  function speedOfSoundMps(tempC = 20) {
    if (window.WavingCore) return window.WavingCore.speedOfSound(tempC);
    const t = Number.isFinite(Number(tempC)) ? Number(tempC) : 20;
    return 331.3 + 0.606 * t;
  }

  function convertLength(value, fromUnit, toUnit) {
    const num = Number(value);
    if (!Number.isFinite(num) || fromUnit === toUnit) return num;
    if (fromUnit === 'm' && toUnit === 'ft') return num / METERS_PER_FOOT;
    if (fromUnit === 'ft' && toUnit === 'm') return num * METERS_PER_FOOT;
    return num;
  }

  /**
   * Lee una sección y normaliza sus longitudes a la unidad activa de la sesión.
   */
  function getNormalizedSection(sectionName, lengthKeys = []) {
    const state = loadState();
    const targetUnit = state.meta.unit || 'm';
    const sourceUnit = dataUnitFor(state, sectionName);
    const section = Object.assign({}, state[sectionName] || {});

    lengthKeys.forEach((key) => {
      if (section[key] !== null && section[key] !== undefined && section[key] !== '') {
        section[key] = convertLength(section[key], sourceUnit, targetUnit);
      }
    });

    return {
      meta: state.meta,
      section,
      speedOfSound: speedOfSoundMps(state.meta.tempC)
    };
  }

  /**
   * Cambia la unidad que se ve en pantalla. Los datos guardados NO se tocan ni se les cambia la unidad
   * anotada: cada sección sigue en la suya y se convierte al leerla (getNormalizedSection).
   */
  function setActiveUnit(nextUnit) {
    if (!['m', 'ft'].includes(nextUnit)) return loadState();
    const current = loadState();
    current.meta.unit = nextUnit;
    return saveState(current);
  }

  /**
   * Envía datos desde una calculadora hacia su estación o el informe global.
   */
  function transferToStation(opts) {
    const { domain, data = {}, meta = {}, addToReport = true, redirectUrl } = opts || {};
    const state = loadState();

    if (meta && typeof meta === 'object') {
      state.meta = Object.assign({}, state.meta, meta);
      if (meta.unit) {
        state.meta._lastDataUnit = meta.unit;
        if (domain && state[domain]) {
          state.meta._dataUnits = Object.assign({}, state.meta._dataUnits, { [domain]: meta.unit });
        }
      }
    }
    if (domain && state[domain]) {
      state[domain] = Object.assign({}, state[domain], data);
    }
    if (addToReport && domain && !state.report.includedDomains.includes(domain)) {
      state.report.includedDomains.push(domain);
    }

    saveState(state);

    if (redirectUrl) {
      window.location.href = redirectUrl;
    }
    return state;
  }

  window.WavingBridge = {
    loadState,
    saveState,
    updateSection,
    includeInReport,
    resetSession,
    speedOfSoundMps,
    convertLength,
    getNormalizedSection,
    setActiveUnit,
    transferToStation
  };
})(window);
