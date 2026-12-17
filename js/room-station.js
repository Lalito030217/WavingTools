/**
 * WavingTools - Conexión DOM para la Estación de Acústica de Sala.
 * Sincroniza inputs <-> WavingBridge <-> RoomStationEngine.
 */
(function (window, document) {
  'use strict';

  const bridge = window.WavingBridge;
  const engine = window.RoomStationEngine;

  if (!bridge || !engine) return;

  const STORAGE_KEY = 'wavingtools_session_v1';
  const METERS_PER_FOOT = 0.3048;

  const MATERIALS = [
    { id: 'drywall', alpha: 0.05, label: 'Yeso / Durlock pintado (α ≈ 0,05)' },
    { id: 'concrete', alpha: 0.03, label: 'Hormigón / Ladrillo visto (α ≈ 0,03)' },
    { id: 'glass', alpha: 0.04, label: 'Vidrio / Ventanal (α ≈ 0,04)' },
    { id: 'wood', alpha: 0.10, label: 'Madera / Parquet (α ≈ 0,10)' },
    { id: 'carpet', alpha: 0.25, label: 'Alfombra / Moqueta (α ≈ 0,25)' },
    { id: 'act_ceil', alpha: 0.55, label: 'Cielorraso acústico (α ≈ 0,55)' },
    { id: 'foam_50', alpha: 0.65, label: 'Espuma / Lana 50 mm (α ≈ 0,65)' },
    { id: 'bass_100', alpha: 0.85, label: 'Absorbente / Trampa 100 mm (α ≈ 0,85)' }
  ];

  const ROOM_TARGETS = {
    studio: 0.35,
    cinema: 0.45,
    office: 0.60,
    classroom: 0.75,
    rehearsal: 0.65
  };

  const LENGTH_KEYS = ['length', 'width', 'height'];

  let isSyncing = false;

  const els = {
    unit: document.getElementById('station-unit'),
    temp: document.getElementById('station-temp'),
    clearBtn: document.getElementById('btn-clear-room'),
    length: document.getElementById('inp-length'),
    width: document.getElementById('inp-width'),
    height: document.getElementById('inp-height'),
    roomType: document.getElementById('inp-room-type'),
    targetRt: document.getElementById('inp-target-rt'),
    wallsMat: document.getElementById('sel-walls-mat'),
    ceilMat: document.getElementById('sel-ceil-mat'),
    floorMat: document.getElementById('sel-floor-mat'),
    wallsAlphaHint: document.getElementById('hint-walls-alpha'),
    ceilAlphaHint: document.getElementById('hint-ceil-alpha'),
    floorAlphaHint: document.getElementById('hint-floor-alpha'),
    speed: document.getElementById('out-speed'),
    volume: document.getElementById('out-volume'),
    areaTotal: document.getElementById('out-area-total'),
    absTotal: document.getElementById('out-abs-total'),
    alphaWeighted: document.getElementById('out-alpha-weighted'),
    sabine: document.getElementById('out-sabine'),
    eyring: document.getElementById('out-eyring'),
    targetStatus: document.getElementById('out-target-status'),
    rt60Note: document.getElementById('out-rt60-note'),
    modes: document.getElementById('out-modes'),
    alerts: document.getElementById('out-alerts')
  };

  function getMaterialById(matId) {
    return MATERIALS.find((m) => m.id === matId) || MATERIALS[0];
  }

  function populateMaterialSelect(selectEl, defaultId) {
    if (!selectEl) return;
    selectEl.innerHTML = MATERIALS.map(
      (m) => `<option value="${m.id}">${m.label}</option>`
    ).join('');
    selectEl.value = getMaterialById(defaultId).id;
  }

  function formatNum(val, decimals = 2) {
    if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) return '';
    return Number(val).toFixed(decimals).replace(/\.?0+$/, '');
  }

  function parseOptionalNumber(inputEl) {
    if (!inputEl) return null;
    const raw = String(inputEl.value ?? '').trim().replace(',', '.');
    if (raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  }

  function toMeters(val, unit) {
    const num = Number(val);
    if (!Number.isFinite(num) || num <= 0) return null;
    return unit === 'ft' ? num * METERS_PER_FOOT : num;
  }

  function fromMeters(meters, unit) {
    if (!Number.isFinite(meters)) return null;
    return unit === 'ft' ? meters / METERS_PER_FOOT : meters;
  }

  function setUnitLabels(unit) {
    document.querySelectorAll('.unit-label').forEach((span) => {
      span.textContent = unit;
    });
  }

  function computeSurfaceSummary({ lengthM, widthM, heightM, wallsMatId, ceilMatId, floorMatId }) {
    const wMat = getMaterialById(wallsMatId);
    const cMat = getMaterialById(ceilMatId);
    const fMat = getMaterialById(floorMatId);

    if (!(lengthM > 0 && widthM > 0 && heightM > 0)) {
      return {
        hasGeometry: false,
        wallsMatId: wMat.id,
        ceilMatId: cMat.id,
        floorMatId: fMat.id,
        aWalls: wMat.alpha,
        aCeil: cMat.alpha,
        aFloor: fMat.alpha,
        meanAlpha: null,
        totalAreaM2: null,
        totalSabins: null
      };
    }

    const areaFloorM2 = lengthM * widthM;
    const areaCeilM2 = lengthM * widthM;
    const areaWallsM2 = 2 * (lengthM + widthM) * heightM;
    const totalAreaM2 = areaWallsM2 + areaCeilM2 + areaFloorM2;

    const sabinsWalls = areaWallsM2 * wMat.alpha;
    const sabinsCeil = areaCeilM2 * cMat.alpha;
    const sabinsFloor = areaFloorM2 * fMat.alpha;
    const totalSabins = sabinsWalls + sabinsCeil + sabinsFloor;
    const meanAlpha = totalAreaM2 > 0 ? totalSabins / totalAreaM2 : null;

    return {
      hasGeometry: true,
      wallsMatId: wMat.id,
      ceilMatId: cMat.id,
      floorMatId: fMat.id,
      aWalls: wMat.alpha,
      aCeil: cMat.alpha,
      aFloor: fMat.alpha,
      meanAlpha: meanAlpha != null ? Number(meanAlpha.toFixed(3)) : null,
      totalAreaM2: Number(totalAreaM2.toFixed(2)),
      totalSabins: Number(totalSabins.toFixed(2))
    };
  }

  function hydrateFromBridge() {
    const { meta, section } = bridge.getNormalizedSection('room', LENGTH_KEYS);
    const unit = meta.unit || 'm';

    if (els.unit) els.unit.value = unit;
    if (els.temp) els.temp.value = meta.tempC ?? 20;
    setUnitLabels(unit);

    if (els.length) els.length.value = formatNum(section.length, 2);
    if (els.width) els.width.value = formatNum(section.width, 2);
    if (els.height) els.height.value = formatNum(section.height, 2);

    const roomType = section.roomType && ROOM_TARGETS[section.roomType] !== undefined
      ? section.roomType
      : (section.roomType === 'custom' ? 'custom' : 'studio');
    if (els.roomType) els.roomType.value = roomType;

    const targetVal = Number.isFinite(Number(section.targetRt))
      ? Number(section.targetRt)
      : (ROOM_TARGETS[roomType] ?? 0.35);
    if (els.targetRt) els.targetRt.value = formatNum(targetVal, 2);

    if (els.wallsMat) els.wallsMat.value = getMaterialById(section.wallsMat || 'drywall').id;
    if (els.ceilMat) els.ceilMat.value = getMaterialById(section.ceilMat || 'carpet').id;
    if (els.floorMat) els.floorMat.value = getMaterialById(section.floorMat || 'wood').id;
  }

  function persistInputsToBridge(summary) {
    const unit = els.unit && els.unit.value === 'ft' ? 'ft' : 'm';
    const tempRaw = els.temp ? Number(els.temp.value) : 20;
    const tempC = Number.isFinite(tempRaw) ? tempRaw : 20;

    const length = parseOptionalNumber(els.length);
    const width = parseOptionalNumber(els.width);
    const height = parseOptionalNumber(els.height);
    const roomType = els.roomType ? els.roomType.value : 'studio';
    const targetRt = parseOptionalNumber(els.targetRt);

    bridge.updateSection('meta', { unit, tempC });
    bridge.updateSection('room', {
      length,
      width,
      height,
      roomType,
      targetRt,
      wallsMat: summary.wallsMatId,
      ceilMat: summary.ceilMatId,
      floorMat: summary.floorMatId,
      totalArea: summary.totalAreaM2,
      meanAlpha: summary.meanAlpha
    });
    bridge.includeInReport('room');
  }

  function renderResults(evaluation, summary) {
    const unit = evaluation.unit;
    const speedUnit = unit === 'ft' ? 'ft/s' : 'm/s';
    const volUnit = unit === 'ft' ? 'ft³' : 'm³';
    const areaUnit = unit === 'ft' ? 'ft²' : 'm²';

    if (els.wallsAlphaHint) els.wallsAlphaHint.textContent = `α = ${summary.aWalls.toFixed(2)}`;
    if (els.ceilAlphaHint) els.ceilAlphaHint.textContent = `α = ${summary.aCeil.toFixed(2)}`;
    if (els.floorAlphaHint) els.floorAlphaHint.textContent = `α = ${summary.aFloor.toFixed(2)}`;

    if (els.speed) els.speed.textContent = `${evaluation.speedOfSound} ${speedUnit}`;

    if (summary.hasGeometry && evaluation.rt60) {
      const volDisplay = fromMeters(evaluation.rt60.volumeM3, unit);
      const areaDisplay = fromMeters(summary.totalAreaM2, unit);
      const sabineVal = evaluation.rt60.sabineSec;
      const eyringVal = evaluation.rt60.eyringSec;
      const targetVal = parseOptionalNumber(els.targetRt);

      if (els.volume) els.volume.textContent = `${formatNum(volDisplay, 1)} ${volUnit}`;
      if (els.areaTotal) els.areaTotal.textContent = `${formatNum(areaDisplay, 1)} ${areaUnit}`;
      if (els.absTotal) els.absTotal.textContent = `${formatNum(summary.totalSabins, 2)} sabins`;
      if (els.alphaWeighted) {
        els.alphaWeighted.textContent = summary.meanAlpha != null ? summary.meanAlpha.toFixed(3) : '—';
      }
      if (els.sabine) els.sabine.textContent = sabineVal != null ? `${sabineVal} s` : '—';
      if (els.eyring) els.eyring.textContent = eyringVal != null ? `${eyringVal} s` : '—';

      if (els.targetStatus) {
        if (targetVal && sabineVal != null) {
          const diff = sabineVal - targetVal;
          const sign = diff > 0 ? '+' : '';
          els.targetStatus.textContent = `${formatNum(targetVal, 2)} s (${sign}${formatNum(diff, 2)} s vs Sabine)`;
        } else {
          els.targetStatus.textContent = '—';
        }
      }

      if (els.rt60Note) {
        els.rt60Note.textContent = `ᾱ ponderado por área calculado automáticamente (${summary.meanAlpha.toFixed(3)}) sobre ${formatNum(areaDisplay, 1)} ${areaUnit}.`;
      }
    } else {
      if (els.volume) els.volume.textContent = '—';
      if (els.areaTotal) els.areaTotal.textContent = '—';
      if (els.absTotal) els.absTotal.textContent = '—';
      if (els.alphaWeighted) els.alphaWeighted.textContent = '—';
      if (els.sabine) els.sabine.textContent = '—';
      if (els.eyring) els.eyring.textContent = '—';
      if (els.targetStatus) els.targetStatus.textContent = '—';
      if (els.rt60Note) {
        els.rt60Note.textContent = 'Completá largo, ancho y alto para calcular áreas, ᾱ ponderado y tiempos RT60.';
      }
    }

    if (els.modes) {
      if (!evaluation.modes.length) {
        els.modes.innerHTML = '<div class="muted">Completá largo, ancho y alto para listar modos.</div>';
      } else {
        els.modes.innerHTML = evaluation.modes
          .slice(0, 15)
          .map(
            (m) => `
            <div class="mode-item">
              <strong>${m.freqHz} Hz</strong> — Modo ${m.label} <span class="muted">(${m.type})</span>
            </div>
          `
          )
          .join('');
      }
    }

    if (els.alerts) {
      if (!evaluation.alerts.length) {
        els.alerts.innerHTML = '<div class="muted">Sin alertas activas con los datos actuales.</div>';
      } else {
        els.alerts.innerHTML = evaluation.alerts
          .map(
            (a) => `
            <div class="alert-item ${a.severity}">
              <div><strong>${a.title}</strong></div>
              <div class="muted">${a.detail}</div>
            </div>
          `
          )
          .join('');
      }
    }
  }

  function evaluateCurrent() {
    const unit = els.unit && els.unit.value === 'ft' ? 'ft' : 'm';
    const tempRaw = els.temp ? Number(els.temp.value) : 20;
    const tempC = Number.isFinite(tempRaw) ? tempRaw : 20;

    const length = parseOptionalNumber(els.length);
    const width = parseOptionalNumber(els.width);
    const height = parseOptionalNumber(els.height);

    const summary = computeSurfaceSummary({
      lengthM: toMeters(length, unit),
      widthM: toMeters(width, unit),
      heightM: toMeters(height, unit),
      wallsMatId: els.wallsMat ? els.wallsMat.value : 'drywall',
      ceilMatId: els.ceilMat ? els.ceilMat.value : 'carpet',
      floorMatId: els.floorMat ? els.floorMat.value : 'wood'
    });

    persistInputsToBridge(summary);

    const evaluation = engine.evaluateRoomStation({
      unit,
      tempC,
      room: {
        length,
        width,
        height,
        meanAlpha: summary.meanAlpha
      }
    });

    renderResults(evaluation, summary);
  }

  function syncFromBridge() {
    if (isSyncing) return;
    isSyncing = true;
    try {
      hydrateFromBridge();
      const unit = els.unit && els.unit.value === 'ft' ? 'ft' : 'm';
      const tempRaw = els.temp ? Number(els.temp.value) : 20;
      const tempC = Number.isFinite(tempRaw) ? tempRaw : 20;
      const length = parseOptionalNumber(els.length);
      const width = parseOptionalNumber(els.width);
      const height = parseOptionalNumber(els.height);

      const summary = computeSurfaceSummary({
        lengthM: toMeters(length, unit),
        widthM: toMeters(width, unit),
        heightM: toMeters(height, unit),
        wallsMatId: els.wallsMat ? els.wallsMat.value : 'drywall',
        ceilMatId: els.ceilMat ? els.ceilMat.value : 'carpet',
        floorMatId: els.floorMat ? els.floorMat.value : 'wood'
      });

      const evaluation = engine.evaluateRoomStation({
        unit,
        tempC,
        room: {
          length,
          width,
          height,
          meanAlpha: summary.meanAlpha
        }
      });

      renderResults(evaluation, summary);
    } finally {
      isSyncing = false;
    }
  }

  function bindEvents() {
    if (els.unit) {
      els.unit.addEventListener('change', () => {
        const nextUnit = els.unit.value === 'ft' ? 'ft' : 'm';
        bridge.setActiveUnit(nextUnit);
        syncFromBridge();
      });
    }

    if (els.roomType && els.targetRt) {
      els.roomType.addEventListener('change', () => {
        const preset = ROOM_TARGETS[els.roomType.value];
        if (preset !== undefined) {
          els.targetRt.value = formatNum(preset, 2);
        }
        evaluateCurrent();
      });
    }

    const inputs = [
      els.temp,
      els.length,
      els.width,
      els.height,
      els.targetRt,
      els.wallsMat,
      els.ceilMat,
      els.floorMat
    ].filter(Boolean);

    inputs.forEach((el) => {
      el.addEventListener('input', evaluateCurrent);
      el.addEventListener('change', evaluateCurrent);
    });

    if (els.clearBtn) {
      els.clearBtn.addEventListener('click', () => {
        bridge.updateSection('room', {
          length: null,
          width: null,
          height: null,
          totalArea: null,
          meanAlpha: null
        });
        syncFromBridge();
      });
    }

    window.addEventListener('storage', (event) => {
      if (event.key === STORAGE_KEY) {
        syncFromBridge();
      }
    });

    window.addEventListener('focus', syncFromBridge);

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        syncFromBridge();
      }
    });
  }

  function initStation() {
    populateMaterialSelect(els.wallsMat, 'drywall');
    populateMaterialSelect(els.ceilMat, 'carpet');
    populateMaterialSelect(els.floorMat, 'wood');
    hydrateFromBridge();
    bindEvents();
    evaluateCurrent();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initStation);
  } else {
    initStation();
  }
})(window, document);
