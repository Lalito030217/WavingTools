/**
 * WavingTools - Conexión DOM para la Estación de Acústica de Sala.
 * Sincroniza inputs <-> WavingBridge <-> RoomStationEngine + Planos 2D interactivos.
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

  const SBIR_FIELD_MAP = {
    spkX: 'inp-spk-x',
    spkY: 'inp-spk-y',
    spkZ: 'inp-spk-z',
    lisX: 'inp-lis-x',
    lisY: 'inp-lis-y',
    lisZ: 'inp-lis-z',
    deskHeight: 'inp-desk-height',
    subMode: 'inp-sub-mode',
    xoFreq: 'inp-xo-freq',
    subX: 'inp-sub-x',
    subY: 'inp-sub-y',
    subDist: 'inp-sub-dist'
  };

  const SBIR_LENGTH_KEYS = [
    'spkX',
    'spkY',
    'spkZ',
    'lisX',
    'lisY',
    'lisZ',
    'deskHeight',
    'subX',
    'subY',
    'subDist'
  ];

  const LENGTH_KEYS = ['length', 'width', 'height', ...SBIR_LENGTH_KEYS];

  let isSyncing = false;
  let dragState = null; // { view: 'top' | 'side', target: 'spk' | 'lis' | 'sub' }
  let curveMode = 'all'; // 'all' | 'sbir' | 'modes'
  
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
    sbir: Object.fromEntries(
      Object.entries(SBIR_FIELD_MAP).map(([key, id]) => [key, document.getElementById(id)])
    ),
    lbirRear: document.getElementById('out-lbir-rear'),
    subNull: document.getElementById('out-sub-null'),
    subPeak: document.getElementById('out-sub-peak'),
    sbirF1: document.getElementById('out-sbir-f1'),
    sbirF2: document.getElementById('out-sbir-f2'),
    sbirPeak: document.getElementById('out-sbir-peak'),
    sbirDt: document.getElementById('out-sbir-dt'),
    sweetSpot: document.getElementById('out-sweet-spot'),
    badgeModes: document.getElementById('badge-modes'),
    badgeAlerts: document.getElementById('badge-alerts'),
    topCanvas: document.getElementById('planTopCanvas'),
    sideCanvas: document.getElementById('planSideCanvas'),
    curveCanvas: document.getElementById('combinedCurveCanvas'),
    btnCurveAll: document.getElementById('btn-curve-all'),
    btnCurveSbir: document.getElementById('btn-curve-sbir'),
    btnCurveModes: document.getElementById('btn-curve-modes'),
    planMetrics: document.getElementById('out-plan-metrics'),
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
    alerts: document.getElementById('out-alerts'),
    sbirCards: document.getElementById('out-sbir-cards'),
    sbirBoundariesBody: document.getElementById('out-sbir-boundaries-body'),
    sbirOrdersBody: document.getElementById('out-sbir-orders-body'),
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
  function computeSbirFromCoords(g, tempC) {
    const cMps = engine.speedOfSound(tempC, 'm');
    const lenM = toMeters(g.length, g.unit);
    const widM = toMeters(g.width, g.unit);
    const heiM = toMeters(g.height, g.unit);

    const spkXM = toMeters(g.spkX, g.unit);
    const spkYM = toMeters(g.spkY, g.unit);
    const spkZM = toMeters(g.spkZ, g.unit);
    const lisXM = toMeters(g.lisX, g.unit);
    const lisYM = toMeters(g.lisY, g.unit);

    const candidates = [];
    if (Number.isFinite(spkXM)) candidates.push({ name: 'front', dM: spkXM });
    if (Number.isFinite(spkYM) && Number.isFinite(widM)) {
      candidates.push({ name: 'side', dM: Math.min(spkYM, Math.max(0.01, widM - spkYM)) });
    }
    if (Number.isFinite(spkZM) && Number.isFinite(heiM)) {
      candidates.push({ name: 'floor_ceil', dM: Math.min(spkZM, Math.max(0.01, heiM - spkZM)) });
    }
    candidates.sort((a, b) => a.dM - b.dM);

    const primary = candidates[0]
      ? engine.computeBoundarySBIR(candidates[0].name, candidates[0].dM, cMps, 500)
      : null;

    // LBIR - Rear Wall Null (depende de lisX)
    let lbirRear = null;
    if (Number.isFinite(lenM) && Number.isFinite(lisXM)) {
      const rearDistM = Math.max(0.01, lenM - lisXM);
      lbirRear = {
        rearDistDisplay: fromMeters(rearDistM, g.unit),
        fNullHz: Number((cMps / (4 * rearDistM)).toFixed(1))
      };
    }

    // Sub: distancia a pared + diferencia de camino respecto al monitor/oyente
    let subWall = null;
    if (g.subActive) {
      const subDistM = toMeters(g.subDist, g.unit);
      const subXM = toMeters(g.subX, g.unit);
      const subYM = toMeters(g.subY, g.unit);
      const wallDistM = Number.isFinite(subDistM)
        ? subDistM
        : (Number.isFinite(subXM) && Number.isFinite(lenM)
            ? Math.min(subXM, Math.max(0.01, lenM - subXM))
            : null);

      let pathDiffM = null;
      if (
        Number.isFinite(subXM) && Number.isFinite(subYM) &&
        Number.isFinite(spkXM) && Number.isFinite(spkYM) &&
        Number.isFinite(lisXM) && Number.isFinite(lisYM)
      ) {
        const dSpkLis = Math.hypot(lisXM - spkXM, lisYM - spkYM);
        const dSubLis = Math.hypot(lisXM - subXM, lisYM - subYM);
        pathDiffM = Math.abs(dSubLis - dSpkLis);
      }

      if (wallDistM || pathDiffM) {
        const effDist = wallDistM || pathDiffM;
        const sbirSub = engine.computeBoundarySBIR('sub_wall', effDist, cMps, 300);
        const xoNullHz = pathDiffM && pathDiffM > 0.05
          ? Number((cMps / (2 * pathDiffM)).toFixed(1))
          : null;
        subWall = {
          fNullHz: sbirSub?.primaryNullHz ?? null,
          fPeakHz: sbirSub?.primaryPeakHz ?? null,
          delayMs: sbirSub?.delayMs ?? null,
          xoNullHz
        };
      }
    }

    return { primary, lbirRear, subWall };
  }
  function hydrateSbirFields(section = {}) {
    Object.keys(SBIR_FIELD_MAP).forEach((key) => {
      const inputEl = els.sbir[key];
      if (!inputEl) return;
      const val = section[key];

      if (key === 'subMode') {
        inputEl.value = val === null || val === undefined ? '' : String(val);
      } else {
        inputEl.value = formatNum(val, 2);
      }
    });
  }

  function collectSbirPatch() {
    const patch = {};
    Object.keys(SBIR_FIELD_MAP).forEach((key) => {
      const inputEl = els.sbir[key];
      if (!inputEl) return;

      if (key === 'subMode') {
        patch[key] = inputEl.value === '' ? null : inputEl.value;
      } else {
        patch[key] = parseOptionalNumber(inputEl);
      }
    });
    return patch;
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

    hydrateSbirFields(section);
  }

  function persistInputsToBridge(summary, sbirPatch) {
    const unit = els.unit && els.unit.value === 'ft' ? 'ft' : 'm';
    const tempRaw = els.temp ? Number(els.temp.value) : 20;
    const tempC = Number.isFinite(tempRaw) ? tempRaw : 20;

    const length = parseOptionalNumber(els.length);
    const width = parseOptionalNumber(els.width);
    const height = parseOptionalNumber(els.height);
    const roomType = els.roomType ? els.roomType.value : 'studio';
    const targetRt = parseOptionalNumber(els.targetRt);

    bridge.updateSection('meta', { unit, tempC });
    bridge.updateSection('room', Object.assign({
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
    }, sbirPatch));
    bridge.includeInReport('room');
  }

  function prepareHiDpiCanvas(canvas) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(240, Math.round(rect.width || canvas.clientWidth || 440));
    const cssH = Math.max(180, Math.round(rect.height || canvas.clientHeight || 280));
    const dpr = Math.min(window.devicePixelRatio || 1, 3);

    if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
      canvas.width = Math.round(cssW * dpr);
      canvas.height = Math.round(cssH * dpr);
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, w: cssW, h: cssH };
  }

  function getRoomGeometry(unit) {
    const num = (el) => {
      const v = parseOptionalNumber(el);
      return Number.isFinite(v) ? v : null;
    };

    const length = num(els.length);
    const width = num(els.width);
    const height = num(els.height);
    const spkX = num(els.sbir.spkX);
    const spkY = num(els.sbir.spkY);
    const spkZ = num(els.sbir.spkZ);
    const lisX = num(els.sbir.lisX);
    const lisY = num(els.sbir.lisY);
    const lisZ = num(els.sbir.lisZ);
    const deskHeight = num(els.sbir.deskHeight);
    const subMode = els.sbir.subMode ? els.sbir.subMode.value : '';
    const subActive = subMode === 'on';
    const subX = num(els.sbir.subX);
    const subY = num(els.sbir.subY);
    const subDist = num(els.sbir.subDist);

    return {
      unit,
      length,
      width,
      height,
      spkX,
      spkY,
      spkZ,
      lisX,
      lisY,
      lisZ,
      deskHeight,
      subActive,
      subX,
      subY,
      subDist
    };
  }

  // Vista superior (Planta): pared frontal en x = 0 (izquierda) -> trasera en x = length (derecha)
  // Eje vertical del plano: y = 0 (arriba) -> y = width (abajo)
  function getTopLayout(g, w, h) {
    const padX = 46;
    const padY = 34;
    const scale = Math.min((w - padX * 2) / g.length, (h - padY * 2) / g.width);
    const roomPxW = g.length * scale;
    const roomPxH = g.width * scale;
    const originX = (w - roomPxW) / 2;
    const originY = (h - roomPxH) / 2;

    const toPx = (x, y) => ({
      px: originX + x * scale,
      py: originY + y * scale
    });
    const toWorld = (px, py) => ({
      x: Math.max(0, Math.min(g.length, (px - originX) / scale)),
      y: Math.max(0, Math.min(g.width, (py - originY) / scale))
    });

    return { originX, originY, roomPxW, roomPxH, scale, toPx, toWorld };
  }

  // Vista lateral (Elevación): frente x = 0 (izquierda) -> fondo x = length (derecha)
  // Eje vertical: piso = 0 (abajo) -> techo = h / height (arriba)
  function getSideLayout(g, w, h) {
    const padX = 46;
    const padY = 34;
    const scale = Math.min((w - padX * 2) / g.length, (h - padY * 2) / g.height);
    const roomPxW = g.length * scale;
    const roomPxH = g.height * scale;
    const originX = (w - roomPxW) / 2;
    const floorPxY = (h - roomPxH) / 2 + roomPxH;

    const toPx = (x, z) => ({
      px: originX + x * scale,
      py: floorPxY - z * scale
    });
    const toWorld = (px, py) => ({
      x: Math.max(0, Math.min(g.length, (px - originX) / scale)),
      z: Math.max(0, Math.min(g.height, (floorPxY - py) / scale))
    });

    return { originX, floorPxY, roomPxW, roomPxH, scale, toPx, toWorld };
  }

  function renderPlanMetrics(g) {
    if (!els.planMetrics) return;
    const { unit, length, width, height, spkX, spkY, spkZ, lisX, lisY, lisZ, deskHeight, subActive, subX, subY, subDist } = g;

    if (!(length > 0 && width > 0)) {
      els.planMetrics.innerHTML = `
        <div class="plan-metric-box"><span class="muted">Simetría monitores (L/R)</span><strong>Completá Lx y Ly</strong></div>
        <div class="plan-metric-box"><span class="muted">Simetría escucha (eje central)</span><strong>—</strong></div>
        <div class="plan-metric-box"><span class="muted">Distancias reales y alturas</span><strong>—</strong></div>
        <div class="plan-metric-box"><span class="muted">Triángulo estéreo</span><strong>—</strong></div>
      `;
      return;
    }

    const centerY = width / 2;

    let spkSymText = 'Ingresá Monitor Y';
    if (Number.isFinite(spkY)) {
      const rightDistY = width - spkY;
      const diffLR = Math.abs(rightDistY - spkY);
      spkSymText = diffLR < 0.02
        ? `Simétrico (Δ ${formatNum(diffLR, 2)} ${unit})`
        : `Asimetría L/R: ${formatNum(diffLR, 2)} ${unit} (Izq ${formatNum(spkY, 2)} / Der ${formatNum(rightDistY, 2)} ${unit})`;
    }

    let lisSymText = 'Ingresá Oyente Y';
    if (Number.isFinite(lisY)) {
      const dev = lisY - centerY;
      const side = Math.abs(dev) < 0.02 ? 'Centrado' : dev < 0 ? 'Cargado a Izq.' : 'Cargado a Der.';
      lisSymText = `${side} (${formatNum(Math.abs(dev), 2)} ${unit} del eje)`;
    }

    const items = [];
    if (Number.isFinite(spkX)) {
      items.push(`Spk X: ${formatNum(spkX, 2)} · fondo: ${formatNum(Math.max(0, length - spkX), 2)} ${unit}`);
    }
    if (Number.isFinite(lisX)) {
      items.push(`Oyente X: ${formatNum(lisX, 2)} ${unit}`);
    }
    if (Number.isFinite(spkZ)) items.push(`Woofer Z: ${formatNum(spkZ, 2)} ${unit}`);
    if (Number.isFinite(lisZ)) items.push(`Oído Z: ${formatNum(lisZ, 2)} ${unit}`);
    if (Number.isFinite(deskHeight)) items.push(`Desk: ${formatNum(deskHeight, 2)} ${unit}`);
    if (Number.isFinite(height)) items.push(`Techo h: ${formatNum(height, 2)} ${unit}`);
    if (subActive) {
      if (Number.isFinite(subX) && Number.isFinite(subY)) {
        items.push(`Sub (${formatNum(subX, 2)}, ${formatNum(subY, 2)}) ${unit}`);
      }
      if (Number.isFinite(subDist)) {
        items.push(`Sub pared: ${formatNum(subDist, 2)} ${unit}`);
      }
    }
    const wallsText = items.length ? items.join(' · ') : 'Arrastrá puntos o completá campos';

    let triText = '—';
    if (Number.isFinite(spkX) && Number.isFinite(spkY) && Number.isFinite(lisX) && Number.isFinite(lisY)) {
      const rightY = width - spkY;
      const dL = Math.hypot(lisX - spkX, lisY - spkY);
      const dR = Math.hypot(lisX - spkX, lisY - rightY);
      const base = Math.abs(rightY - spkY);
      triText = `L: ${formatNum(dL, 2)} · R: ${formatNum(dR, 2)} · Base: ${formatNum(base, 2)} ${unit}`;
    }

    els.planMetrics.innerHTML = `
      <div class="plan-metric-box"><span class="muted">Simetría monitores (L/R)</span><strong>${spkSymText}</strong></div>
      <div class="plan-metric-box"><span class="muted">Simetría escucha (eje central)</span><strong>${lisSymText}</strong></div>
      <div class="plan-metric-box"><span class="muted">Distancias reales y alturas</span><strong>${wallsText}</strong></div>
      <div class="plan-metric-box"><span class="muted">Triángulo estéreo</span><strong>${triText}</strong></div>
    `;
  }

  function renderTopPlan(g) {
    const setup = prepareHiDpiCanvas(els.topCanvas);
    if (!setup) return;
    const { ctx, w, h } = setup;
    ctx.clearRect(0, 0, w, h);

    if (!(g.length > 0 && g.width > 0)) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Completá Largo (Lx) y Ancho (Ly) para la vista superior.', w / 2, h / 2);
      return;
    }

    const lay = getTopLayout(g, w, h);
    const centerY = lay.originY + (g.width / 2) * lay.scale;

    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(lay.originX, centerY);
    ctx.lineTo(lay.originX + lay.roomPxW, centerY);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(lay.originX, lay.originY, lay.roomPxW, lay.roomPxH);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Frente x = 0`, lay.originX + lay.roomPxW / 2, lay.originY - 10);
    ctx.fillText(`Fondo x = ${formatNum(g.length, 2)} ${g.unit}`, lay.originX + lay.roomPxW / 2, lay.originY + lay.roomPxH + 15);

    const hasSpk = Number.isFinite(g.spkX) && Number.isFinite(g.spkY);
    const hasLis = Number.isFinite(g.lisX) && Number.isFinite(g.lisY);
    const ptL = hasSpk ? lay.toPx(g.spkX, g.spkY) : null;
    const ptR = hasSpk ? lay.toPx(g.spkX, Math.max(0, g.width - g.spkY)) : null;
    const ptLis = hasLis ? lay.toPx(g.lisX, g.lisY) : null;

    if (ptL && ptR && ptLis) {
      ctx.save();
      ctx.fillStyle = 'rgba(56, 189, 248, 0.10)';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ptL.px, ptL.py);
      ctx.lineTo(ptR.px, ptR.py);
      ctx.lineTo(ptLis.px, ptLis.py);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Subwoofer activo (violeta)
    if (g.subActive && Number.isFinite(g.subX) && Number.isFinite(g.subY)) {
      const ptSub = lay.toPx(g.subX, g.subY);
      ctx.fillStyle = 'rgba(168, 85, 247, 0.35)';
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 2;
      ctx.fillRect(ptSub.px - 7, ptSub.py - 7, 14, 14);
      ctx.strokeRect(ptSub.px - 7, ptSub.py - 7, 14, 14);
      ctx.fillStyle = '#e9d5ff';
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.fillText('SUB', ptSub.px, ptSub.py - 11);
    }
    if (ptL && ptR) {
      [
        { pt: ptL, label: 'L' },
        { pt: ptR, label: 'R' }
      ].forEach(({ pt, label }) => {
        ctx.beginPath();
        ctx.arc(pt.px, pt.py, 7, 0, Math.PI * 2);
        ctx.fillStyle = '#38bdf8';
        ctx.fill();
        ctx.strokeStyle = '#082f49';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#e0f2fe';
        ctx.font = '700 10px system-ui, sans-serif';
        ctx.fillText(label, pt.px, pt.py - 10);
      });
    }

    // Punto de escucha (ámbar)
    if (ptLis) {
      ctx.beginPath();
      ctx.arc(ptLis.px, ptLis.py, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#f59e0b';
      ctx.fill();
      ctx.strokeStyle = '#451a03';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#fef3c7';
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.fillText('OÍDO', ptLis.px, ptLis.py + 18);
    }
  }

  function renderSidePlan(g) {
    const setup = prepareHiDpiCanvas(els.sideCanvas);
    if (!setup) return;
    const { ctx, w, h } = setup;
    ctx.clearRect(0, 0, w, h);

    if (!(g.length > 0 && g.height > 0)) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Completá Largo (Lx) y Alto (Lz) para la vista lateral (0 a h).', w / 2, h / 2);
      return;
    }

    const lay = getSideLayout(g, w, h);
    const topPxY = lay.floorPxY - lay.roomPxH;

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(lay.originX, topPxY, lay.roomPxW, lay.roomPxH);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Techo y = h (${formatNum(g.height, 2)} ${g.unit})`, lay.originX + lay.roomPxW / 2, topPxY - 10);
    ctx.fillText(`Piso y = 0 · Frente x = 0 → Fondo x = ${formatNum(g.length, 2)} ${g.unit}`, lay.originX + lay.roomPxW / 2, lay.floorPxY + 15);

    if (Number.isFinite(g.deskHeight) && g.deskHeight > 0 && g.deskHeight < g.height) {
      const deskPy = lay.floorPxY - g.deskHeight * lay.scale;
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = '#a855f7';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(lay.originX, deskPy);
      ctx.lineTo(lay.originX + lay.roomPxW, deskPy);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#d8b4fe';
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`Desk ${formatNum(g.deskHeight, 2)}`, lay.originX + lay.roomPxW - 6, deskPy - 4);
      ctx.textAlign = 'center';
    }

    if (Number.isFinite(g.spkX) && Number.isFinite(g.spkZ)) {
      const ptSpk = lay.toPx(g.spkX, g.spkZ);
      ctx.beginPath();
      ctx.arc(ptSpk.px, ptSpk.py, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#38bdf8';
      ctx.fill();
      ctx.strokeStyle = '#082f49';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#e0f2fe';
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.fillText(`SPK (${formatNum(g.spkX, 2)}, ${formatNum(g.spkZ, 2)})`, ptSpk.px, ptSpk.py - 11);
    }

    if (Number.isFinite(g.lisX) && Number.isFinite(g.lisZ)) {
      const ptLis = lay.toPx(g.lisX, g.lisZ);
      ctx.beginPath();
      ctx.arc(ptLis.px, ptLis.py, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#22c55e';
      ctx.fill();
      ctx.strokeStyle = '#052e16';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#bbf7d0';
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.fillText(`OÍDO (${formatNum(g.lisX, 2)}, ${formatNum(g.lisZ, 2)})`, ptLis.px, ptLis.py + 18);
    }
  }

  function renderBothPlans(unit) {
    const g = getRoomGeometry(unit);
    renderPlanMetrics(g);
    renderTopPlan(g);
    renderSidePlan(g);
  }

  function applyDragToInputs(view, target, clientX, clientY) {
    const unit = els.unit && els.unit.value === 'ft' ? 'ft' : 'm';
    const g = getRoomGeometry(unit);
    const canvas = view === 'top' ? els.topCanvas : els.sideCanvas;
    if (!canvas) return;

    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const roundCoord = (v) => Number(Math.max(0, v).toFixed(2));

    if (view === 'top' && g.length > 0 && g.width > 0) {
      const lay = getTopLayout(g, rect.width, rect.height);
      const wPos = lay.toWorld(px, py);
      const xStr = formatNum(roundCoord(wPos.x), 2);
      const yStr = formatNum(roundCoord(wPos.y), 2);

      if (target === 'spk') {
        if (els.sbir.spkX) els.sbir.spkX.value = xStr;
        if (els.sbir.spkY) els.sbir.spkY.value = yStr;
      } else if (target === 'lis') {
        if (els.sbir.lisX) els.sbir.lisX.value = xStr;
        if (els.sbir.lisY) els.sbir.lisY.value = yStr;
      } else if (target === 'sub') {
        if (els.sbir.subX) els.sbir.subX.value = xStr;
        if (els.sbir.subY) els.sbir.subY.value = yStr;
      }
      evaluateCurrent();
    }

    if (view === 'side' && g.length > 0 && g.height > 0) {
      const lay = getSideLayout(g, rect.width, rect.height);
      const wPos = lay.toWorld(px, py);
      const xStr = formatNum(roundCoord(wPos.x), 2);
      const zStr = formatNum(roundCoord(wPos.z), 2);

      if (target === 'spk') {
        if (els.sbir.spkX) els.sbir.spkX.value = xStr;
        if (els.sbir.spkZ) els.sbir.spkZ.value = zStr;
      } else if (target === 'lis') {
        if (els.sbir.lisX) els.sbir.lisX.value = xStr;
        if (els.sbir.lisZ) els.sbir.lisZ.value = zStr;
      }
      evaluateCurrent();
    }
  }

  function bindCanvasDrag(canvas, view) {
    if (!canvas) return;

    canvas.addEventListener('pointerdown', (e) => {
      const unit = els.unit && els.unit.value === 'ft' ? 'ft' : 'm';
      const g = getRoomGeometry(unit);
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      const candidates = [];

      if (view === 'top' && g.length > 0 && g.width > 0) {
        const lay = getTopLayout(g, rect.width, rect.height);
        if (Number.isFinite(g.spkX) && Number.isFinite(g.spkY)) {
          const p = lay.toPx(g.spkX, g.spkY);
          candidates.push({ target: 'spk', dist: Math.hypot(px - p.px, py - p.py) });
        }
        if (Number.isFinite(g.lisX) && Number.isFinite(g.lisY)) {
          const p = lay.toPx(g.lisX, g.lisY);
          candidates.push({ target: 'lis', dist: Math.hypot(px - p.px, py - p.py) });
        }
        if (g.subActive && Number.isFinite(g.subX) && Number.isFinite(g.subY)) {
          const p = lay.toPx(g.subX, g.subY);
          candidates.push({ target: 'sub', dist: Math.hypot(px - p.px, py - p.py) });
        }
      } else if (view === 'side' && g.length > 0 && g.height > 0) {
        const lay = getSideLayout(g, rect.width, rect.height);
        if (Number.isFinite(g.spkX) && Number.isFinite(g.spkZ)) {
          const p = lay.toPx(g.spkX, g.spkZ);
          candidates.push({ target: 'spk', dist: Math.hypot(px - p.px, py - p.py) });
        }
        if (Number.isFinite(g.lisX) && Number.isFinite(g.lisZ)) {
          const p = lay.toPx(g.lisX, g.lisZ);
          candidates.push({ target: 'lis', dist: Math.hypot(px - p.px, py - p.py) });
        }
      }

      candidates.sort((a, b) => a.dist - b.dist);
      if (candidates[0] && candidates[0].dist <= 22) {
        dragState = { view, target: candidates[0].target };
        canvas.setPointerCapture(e.pointerId);
        applyDragToInputs(view, candidates[0].target, e.clientX, e.clientY);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!dragState || dragState.view !== view) return;
      applyDragToInputs(view, dragState.target, e.clientX, e.clientY);
    });

    const stopDrag = () => {
      dragState = null;
    };
    canvas.addEventListener('pointerup', stopDrag);
    canvas.addEventListener('pointercancel', stopDrag);
  }
  function computeCombinedResponse(g, tempC, modes) {
    const cMps = engine.speedOfSound(tempC, 'm');
    const lenM = toMeters(g.length, g.unit);
    const widM = toMeters(g.width, g.unit);
    const heiM = toMeters(g.height, g.unit);

    const spkXM = toMeters(g.spkX, g.unit);
    const spkYM = toMeters(g.spkY, g.unit);
    const spkZM = toMeters(g.spkZ, g.unit);

    const distancesM = [];
    if (Number.isFinite(spkXM)) distancesM.push(spkXM);
    if (Number.isFinite(spkYM) && Number.isFinite(widM)) {
      distancesM.push(Math.min(spkYM, Math.max(0.05, widM - spkYM)));
    }
    if (Number.isFinite(spkZM) && Number.isFinite(heiM)) {
      distancesM.push(Math.min(spkZM, Math.max(0.05, heiM - spkZM)));
    }

    if (g.subActive) {
      const subDistM = toMeters(g.subDist, g.unit);
      const subXM = toMeters(g.subX, g.unit);
      const subWallM = Number.isFinite(subDistM)
        ? subDistM
        : (Number.isFinite(subXM) && Number.isFinite(lenM)
            ? Math.min(subXM, Math.max(0.05, lenM - subXM))
            : null);
      if (subWallM) distancesM.push(subWallM);
    }

    const fMin = 20;
    const fMax = 500;
    const bins = 240;
    const points = [];
    const modeList = Array.isArray(modes) ? modes : [];

    for (let i = 0; i <= bins; i++) {
      const ratio = i / bins;
      const f = fMin * Math.pow(fMax / fMin, ratio);
      const k = (2 * Math.PI * f) / cMps;

      // 1. Suma fasorial SBIR (onda directa + reflexiones con amortiguación leve)
      let re = 1;
      let im = 0;
      for (let dIdx = 0; dIdx < distancesM.length; dIdx++) {
        const weight = dIdx === distancesM.length - 1 && g.subActive ? 0.65 : 0.75;
        const phase = k * 2 * distancesM[dIdx];
        re += weight * Math.cos(phase);
        im -= weight * Math.sin(phase);
      }
      const magSbir = Math.max(0.05, Math.hypot(re, im) / (1 + distancesM.length * 0.45));
      const sbirDb = 20 * Math.log10(magSbir);

      // 2. Aporte modal simplificado (resonadores de 2.º orden)
      let modeGain = 0;
      for (let mIdx = 0; mIdx < modeList.length; mIdx++) {
        const m = modeList[mIdx];
        if (!m || m.freqHz > fMax) continue;
        const f0 = m.freqHz;
        const q = m.type === 'axial' ? 14 : m.type === 'tangential' ? 9 : 6;
        const weight = m.type === 'axial' ? 1.0 : m.type === 'tangential' ? 0.55 : 0.3;
        const denom = Math.sqrt(
          Math.pow(f * f - f0 * f0, 2) + Math.pow((f * f0) / q, 2)
        );
        modeGain += weight * ((f0 * f0) / Math.max(1, denom));
      }
      const modesDb = 20 * Math.log10(1 + modeGain * 0.22);

      const combinedDb = sbirDb + modesDb;
      points.push({ f, sbirDb, modesDb, combinedDb });
    }

    return points;
  }

  function renderCombinedCurve(g, tempC, modes) {
    const setup = prepareHiDpiCanvas(els.curveCanvas);
    if (!setup) return;
    const { ctx, w, h } = setup;
    ctx.clearRect(0, 0, w, h);

    // Sincronizar estado visual de los botones
    if (els.btnCurveAll) els.btnCurveAll.classList.toggle('is-active', curveMode === 'all');
    if (els.btnCurveSbir) els.btnCurveSbir.classList.toggle('is-active', curveMode === 'sbir');
    if (els.btnCurveModes) els.btnCurveModes.classList.toggle('is-active', curveMode === 'modes');

    const padL = 48;
    const padR = 16;
    const padT = 16;
    const padB = 34;
    const plotW = Math.max(60, w - padL - padR);
    const plotH = Math.max(60, h - padT - padB);
    const fMin = 20;
    const fMax = 500;
    const dbMin = -18;
    const dbMax = 18;

    const xOfFreq = (f) => padL + (Math.log(f / fMin) / Math.log(fMax / fMin)) * plotW;
    const yOfDb = (db) => padT + ((dbMax - Math.max(dbMin, Math.min(dbMax, db))) / (dbMax - dbMin)) * plotH;
    const yZero = yOfDb(0);

    // Grilla dB
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textAlign = 'right';
    [-12, -6, 0, 6, 12].forEach((db) => {
      const y = yOfDb(db);
      ctx.strokeStyle = db === 0 ? 'rgba(148,163,184,0.45)' : 'rgba(148,163,184,0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(padL + plotW, y);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`${db > 0 ? '+' : ''}${db} dB`, padL - 6, y + 3);
    });

    // Grilla frecuencia logarítmica + unidad Hz
    ctx.textAlign = 'center';
    [20, 30, 50, 80, 100, 150, 200, 300, 500].forEach((f) => {
      const x = xOfFreq(f);
      ctx.strokeStyle = 'rgba(148,163,184,0.14)';
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`${f}`, x, padT + plotH + 14);
    });
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('Frecuencia (Hz)', padL + plotW / 2, h - 4);

    const modeList = Array.isArray(modes) ? modes.filter((m) => m && m.freqHz >= fMin && m.freqHz <= fMax) : [];

    // 1. Barras verticales de modos propios (siempre visibles en 'all' y 'modes', tenues en 'sbir')
    if (curveMode !== 'sbir' && modeList.length) {
      ctx.save();
      modeList.forEach((m) => {
        const x = xOfFreq(m.freqHz);
        const heightFactor = m.type === 'axial' ? 1.0 : m.type === 'tangential' ? 0.62 : 0.36;
        const barTop = yOfDb(14 * heightFactor);
        ctx.strokeStyle = m.type === 'axial'
          ? 'rgba(168, 85, 247, 0.72)'
          : m.type === 'tangential'
            ? 'rgba(192, 132, 252, 0.42)'
            : 'rgba(148, 163, 184, 0.25)';
        ctx.lineWidth = m.type === 'axial' ? 2 : 1.2;
        ctx.beginPath();
        ctx.moveTo(x, yZero);
        ctx.lineTo(x, barTop);
        ctx.stroke();
      });
      ctx.restore();
    }

     const cMps = engine.speedOfSound(tempC, 'm');
    const lenM = toMeters(g.length, g.unit);
    const widM = toMeters(g.width, g.unit);
    const heiM = toMeters(g.height, g.unit);

    const spkXM = toMeters(g.spkX, g.unit);
    const spkYM = toMeters(g.spkY, g.unit);
    const spkZM = toMeters(g.spkZ, g.unit);
    const lisXM = toMeters(g.lisX, g.unit);
    const lisYM = toMeters(g.lisY, g.unit);

    const distancesM = [];
    if (Number.isFinite(spkXM)) distancesM.push({ d: spkXM, w: 0.65 });
    if (Number.isFinite(spkYM) && Number.isFinite(widM)) {
      distancesM.push({ d: Math.min(spkYM, Math.max(0.05, widM - spkYM)), w: 0.55 });
    }
    if (Number.isFinite(spkZM) && Number.isFinite(heiM)) {
      distancesM.push({ d: Math.min(spkZM, Math.max(0.05, heiM - spkZM)), w: 0.55 });
    }
    if (Number.isFinite(lenM) && Number.isFinite(lisXM)) {
      distancesM.push({ d: Math.max(0.05, lenM - lisXM), w: 0.35 });
    }

    let subDeltaM = null;
    if (g.subActive) {
      const subXM = toMeters(g.subX, g.unit);
      const subYM = toMeters(g.subY, g.unit);
      const subDistM = toMeters(g.subDist, g.unit);
      const wallM = Number.isFinite(subDistM)
        ? subDistM
        : (Number.isFinite(subXM) && Number.isFinite(lenM)
            ? Math.min(subXM, Math.max(0.05, lenM - subXM))
            : null);
      if (wallM) distancesM.push({ d: wallM, w: 0.55 });

      if (
        Number.isFinite(subXM) && Number.isFinite(subYM) &&
        Number.isFinite(spkXM) && Number.isFinite(spkYM) &&
        Number.isFinite(lisXM) && Number.isFinite(lisYM)
      ) {
        const dSpkLis = Math.hypot(lisXM - spkXM, lisYM - spkYM);
        const dSubLis = Math.hypot(lisXM - subXM, lisYM - subYM);
        subDeltaM = Math.abs(dSubLis - dSpkLis);
      }
    }

    const bins = 240;
    const points = [];
    for (let i = 0; i <= bins; i++) {
      const f = fMin * Math.pow(fMax / fMin, i / bins);
      const k = (2 * Math.PI * f) / cMps;

      let re = 1;
      let im = 0;
      for (let dIdx = 0; dIdx < distancesM.length; dIdx++) {
        const item = distancesM[dIdx];
        const phase = k * 2 * item.d;
        re += item.w * Math.cos(phase);
        im -= item.w * Math.sin(phase);
      }

      // Interacción sub vs. monitor en la zona de cruce (ponderada hasta ~160 Hz)
      if (subDeltaM && f <= 180) {
        const xoFade = 1 / (1 + Math.pow(f / 100, 4));
        const subPhase = k * subDeltaM;
        re += 0.45 * xoFade * Math.cos(subPhase);
        im -= 0.45 * xoFade * Math.sin(subPhase);
      }

      const norm = 1 + distancesM.reduce((acc, item) => acc + item.w * 0.5, 0);
      const sbirDb = 20 * Math.log10(Math.max(0.08, Math.hypot(re, im) / norm));

      let env = 0;
      for (let mIdx = 0; mIdx < modeList.length; mIdx++) {
        const m = modeList[mIdx];
        const f0 = m.freqHz;
        const bw = f0 / (m.type === 'axial' ? 18 : 12);
        const wMode = m.type === 'axial' ? 6.5 : m.type === 'tangential' ? 3.2 : 1.5;
        env += wMode / (1 + Math.pow((f - f0) / Math.max(1.5, bw), 2));
      }
      const modeEnvelopeDb = Math.min(13, env * 0.55);

      points.push({ f, sbirDb, combinedDb: sbirDb + modeEnvelopeDb });
    }
    const drawCurve = (getter, color, width, dash = []) => {
      ctx.save();
      ctx.setLineDash(dash);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      points.forEach((pt, idx) => {
        const x = xOfFreq(pt.f);
        const y = yOfDb(getter(pt));
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.restore();
    };

    if (curveMode === 'all') {
      drawCurve((p) => p.sbirDb, '#f59e0b', 1.3, [4, 3]);
      drawCurve((p) => p.combinedDb, '#38bdf8', 2.2);
    } else if (curveMode === 'sbir') {
      drawCurve((p) => p.sbirDb, '#f59e0b', 2.2);
    }
  function renderSbirModal(g, tempC) {
    if (!els.sbirBoundariesBody || !els.sbirOrdersBody || !els.sbirCards) return;

    const unit = g.unit || 'm';
    const cMps = engine.speedOfSound(tempC, 'm');
    const len = g.length;
    const wid = g.width;
    const hei = g.height;

    const spkX = g.spkX;
    const spkY = g.spkY;
    const spkZ = g.spkZ;
    const lisX = g.lisX;
    const lisY = g.lisY;
    const lisZ = g.lisZ;

    const hasSpk = Number.isFinite(spkX) && Number.isFinite(spkY) && Number.isFinite(spkZ);
    const hasLis = Number.isFinite(lisX) && Number.isFinite(lisY) && Number.isFinite(lisZ);

    const dDirect = (hasSpk && hasLis)
      ? Math.hypot(lisX - spkX, lisY - spkY, lisZ - spkZ)
      : null;

    const wallDefs = [
      {
        name: 'Front Wall',
        d: Number.isFinite(spkX) ? spkX : null,
        img: (hasSpk && hasLis) ? Math.hypot(lisX - (-spkX), lisY - spkY, lisZ - spkZ) : null
      },
      {
        name: 'Left Wall',
        d: Number.isFinite(spkY) ? spkY : null,
        img: (hasSpk && hasLis) ? Math.hypot(lisX - spkX, lisY - (-spkY), lisZ - spkZ) : null
      },
      {
        name: 'Right Wall',
        d: (Number.isFinite(wid) && Number.isFinite(spkY)) ? Math.max(0.01, wid - spkY) : null,
        img: (hasSpk && hasLis && Number.isFinite(wid))
          ? Math.hypot(lisX - spkX, lisY - (2 * wid - spkY), lisZ - spkZ)
          : null
      },
      {
        name: 'Rear Wall',
        d: (Number.isFinite(len) && Number.isFinite(spkX)) ? Math.max(0.01, len - spkX) : null,
        img: (hasSpk && hasLis && Number.isFinite(len))
          ? Math.hypot(lisX - (2 * len - spkX), lisY - spkY, lisZ - spkZ)
          : null
      },
      {
        name: 'Floor',
        d: Number.isFinite(spkZ) ? spkZ : null,
        img: (hasSpk && hasLis) ? Math.hypot(lisX - spkX, lisY - spkY, lisZ - (-spkZ)) : null
      },
      {
        name: 'Ceiling',
        d: (Number.isFinite(hei) && Number.isFinite(spkZ)) ? Math.max(0.01, hei - spkZ) : null,
        img: (hasSpk && hasLis && Number.isFinite(hei))
          ? Math.hypot(lisX - spkX, lisY - spkY, lisZ - (2 * hei - spkZ))
          : null
      }
    ];

    const rows = wallDefs.map((w) => {
      const dM = toMeters(w.d, unit);
      const deltaM = (dDirect != null && w.img != null)
        ? Math.max(0.01, toMeters(Math.abs(w.img - dDirect), unit))
        : null;
      const nullF = dM ? cMps / (4 * dM) : null;
      const null3F = nullF ? nullF * 3 : null;
      const boostF = dM ? cMps / (2 * dM) : null;
      const minTrapDisplay = deltaM ? fromMeters(deltaM, unit) : null;

      return {
        name: w.name,
        dDisplay: w.d != null ? `${formatNum(w.d, 2)} ${unit}` : '—',
        deltaDisplay: deltaM != null ? `${formatNum(fromMeters(deltaM, unit), 2)} ${unit}` : '—',
        nullF: nullF ? `${nullF.toFixed(1)} Hz` : '—',
        null3F: null3F ? `${null3F.toFixed(1)} Hz` : '—',
        boostF: boostF ? `${boostF.toFixed(1)} Hz` : '—',
        minTrap: minTrapDisplay != null ? `${formatNum(minTrapDisplay, 2)} ${unit}` : '—',
        nullRaw: nullF
      };
    });

    els.sbirBoundariesBody.innerHTML = rows.map((r) => `
      <tr style="border-top:1px solid var(--border);">
        <td style="padding:0.35rem;font-weight:600;">${r.name}</td>
        <td style="padding:0.35rem;text-align:right;">${r.dDisplay}</td>
        <td style="padding:0.35rem;text-align:right;">${r.deltaDisplay}</td>
        <td style="padding:0.35rem;text-align:right;">${r.nullF}</td>
        <td style="padding:0.35rem;text-align:right;">${r.null3F}</td>
        <td style="padding:0.35rem;text-align:right;">${r.boostF}</td>
        <td style="padding:0.35rem;text-align:right;">${r.minTrap}</td>
      </tr>
    `).join('');

    // Frontera dominante para órdenes #1–#4 (usa la menor distancia activa)
    const validD = wallDefs.map((w) => toMeters(w.d, unit)).filter((v) => Number.isFinite(v) && v > 0);
    const dDom = validD.length ? Math.min(...validD) : null;

    if (!dDom) {
      els.sbirOrdersBody.innerHTML = '<tr><td colspan="4" class="muted" style="padding:0.4rem;">Completá geometría y coordenadas para calcular órdenes.</td></tr>';
    } else {
      const f1 = cMps / (4 * dDom);
      const b1 = cMps / (2 * dDom);
      const orders = [1, 2, 3, 4].map((n) => ({
        order: `#${n}`,
        dip: `${((2 * n - 1) * f1).toFixed(1)} Hz`,
        boost: `${(n * b1).toFixed(1)} Hz`,
        effect: 'Phase cancellation dip & sum peak'
      }));
      els.sbirOrdersBody.innerHTML = orders.map((o) => `
        <tr style="border-top:1px solid var(--border);">
          <td style="padding:0.35rem;font-weight:600;">${o.order}</td>
          <td style="padding:0.35rem;text-align:right;">${o.dip}</td>
          <td style="padding:0.35rem;text-align:right;">${o.boost}</td>
          <td style="padding:0.35rem;" class="muted">${o.effect}</td>
        </tr>
      `).join('');
    }

    // Tarjetas de aviso (Critical Dip + Sweet Spot 38%)
    const cards = [];
    const validNulls = rows.map((r) => r.nullRaw).filter((v) => Number.isFinite(v) && v > 20);
    if (validNulls.length) {
      const fCrit = Math.min(...validNulls);
      cards.push(`
        <div class="sbir-callout crit">
          <div><span class="dot"></span><strong>Critical Dip (${fCrit.toFixed(1)} Hz):</strong> Move monitor closer to wall (&lt; ${formatNum(fromMeters(0.4, unit), 2)} ${unit}) or cross over to subwoofer at 80 Hz.</div>
        </div>
      `);
    }
    if (len > 0 && wid > 0) {
      const sweetX = len * 0.38;
      const sweetY = wid * 0.5;
      cards.push(`
        <div class="sbir-callout good">
          <div><span class="dot"></span><strong>Sweet Spot Reference (38% Rule):</strong> 38% room length places listener near ${formatNum(sweetX, 2)} ${unit} from front wall, centered laterally at ${formatNum(sweetY, 2)} ${unit}.</div>
        </div>
      `);
    }
    els.sbirCards.innerHTML = cards.join('') || '<div class="muted">Sin avisos con los datos actuales.</div>';
  }
  }
  function renderResults(evaluation, summary) {
    const unit = evaluation.unit;
    const speedUnit = unit === 'ft' ? 'ft/s' : 'm/s';
    const volUnit = unit === 'ft' ? 'ft³' : 'm³';
    const areaUnit = unit === 'ft' ? 'ft²' : 'm²';
    const g = getRoomGeometry(unit);
    const sbirLive = computeSbirFromCoords(g, evaluation.tempC);
    const primary = sbirLive.primary;

    if (els.sbirF1) els.sbirF1.textContent = primary?.nulls?.[0] != null ? `${primary.nulls[0]} Hz` : '—';
    if (els.sbirF2) els.sbirF2.textContent = primary?.nulls?.[1] != null ? `${primary.nulls[1]} Hz` : '—';
    if (els.sbirPeak) els.sbirPeak.textContent = primary?.primaryPeakHz != null ? `${primary.primaryPeakHz} Hz` : '—';
    if (els.sbirDt) els.sbirDt.textContent = primary?.delayMs != null ? `${primary.delayMs} ms` : '—';

    if (els.lbirRear) {
      els.lbirRear.textContent = sbirLive.lbirRear
        ? `${sbirLive.lbirRear.fNullHz} Hz (${formatNum(sbirLive.lbirRear.rearDistDisplay, 2)} ${unit})`
        : '—';
    }
    if (els.subNull) {
      els.subNull.textContent = (g.subActive && sbirLive.subWall?.fNullHz != null)
        ? `${sbirLive.subWall.fNullHz} Hz`
        : (g.subActive ? 'Cargá X/Y/dist' : 'Off');
    }
    if (els.subPeak) {
      els.subPeak.textContent = (g.subActive && sbirLive.subWall?.fPeakHz != null)
        ? `${sbirLive.subWall.fPeakHz} Hz · ${sbirLive.subWall.delayMs} ms`
        : '—';
    }
    const len = parseOptionalNumber(els.length);
    const wid = parseOptionalNumber(els.width);
    if (els.sweetSpot) {
    els.sweetSpot.textContent = len > 0 && wid > 0
    ? `${formatNum(len * 0.38, 2)} · ${formatNum(wid * 0.5, 2)} ${unit}`
    : '—';
}
    if (els.badgeModes) els.badgeModes.textContent = String(evaluation.modes.length);
    if (els.badgeAlerts) els.badgeAlerts.textContent = String(evaluation.alerts.length);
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

    renderBothPlans(unit);
    renderCombinedCurve(g, evaluation.tempC, evaluation.modes);
  }

  function evaluateCurrent() {
    const unit = els.unit && els.unit.value === 'ft' ? 'ft' : 'm';
    const tempRaw = els.temp ? Number(els.temp.value) : 20;
    const tempC = Number.isFinite(tempRaw) ? tempRaw : 20;

    const length = parseOptionalNumber(els.length);
    const width = parseOptionalNumber(els.width);
    const height = parseOptionalNumber(els.height);
    const sbirPatch = collectSbirPatch();

    const summary = computeSurfaceSummary({
      lengthM: toMeters(length, unit),
      widthM: toMeters(width, unit),
      heightM: toMeters(height, unit),
      wallsMatId: els.wallsMat ? els.wallsMat.value : 'drywall',
      ceilMatId: els.ceilMat ? els.ceilMat.value : 'carpet',
      floorMatId: els.floorMat ? els.floorMat.value : 'wood'
    });

    persistInputsToBridge(summary, sbirPatch);

    const evaluation = engine.evaluateRoomStation({
      unit,
      tempC,
      room: Object.assign({
        length,
        width,
        height,
        meanAlpha: summary.meanAlpha
      }, sbirPatch)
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
      const sbirPatch = collectSbirPatch();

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
        room: Object.assign({
          length,
          width,
          height,
          meanAlpha: summary.meanAlpha
        }, sbirPatch)
      });

      renderResults(evaluation, summary);
    } finally {
      isSyncing = false;
    }
  }

function bindEvents() {
    document.querySelectorAll('[data-modal-open]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const modal = document.getElementById(btn.getAttribute('data-modal-open'));
        if (modal) modal.classList.add('open');
      });
    });

    const setCurveMode = (nextMode) => {
      curveMode = nextMode;
      const unit = els.unit && els.unit.value === 'ft' ? 'ft' : 'm';
      const tempRaw = els.temp ? Number(els.temp.value) : 20;
      const tempC = Number.isFinite(tempRaw) ? tempRaw : 20;
      const evalNow = engine.evaluateRoomStation({
        unit,
        tempC,
        room: {
          length: parseOptionalNumber(els.length),
          width: parseOptionalNumber(els.width),
          height: parseOptionalNumber(els.height)
        }
      });
      renderCombinedCurve(getRoomGeometry(unit), tempC, evalNow.modes);
    };

    if (els.btnCurveAll) els.btnCurveAll.addEventListener('click', () => setCurveMode('all'));
    if (els.btnCurveSbir) els.btnCurveSbir.addEventListener('click', () => setCurveMode('sbir'));
    if (els.btnCurveModes) els.btnCurveModes.addEventListener('click', () => setCurveMode('modes'));
  

document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || e.target.closest('[data-modal-close]')) {
      backdrop.classList.remove('open');
    }
  });
});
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
      els.floorMat,
      ...Object.values(els.sbir)
    ].filter(Boolean);

    inputs.forEach((el) => {
      el.addEventListener('input', evaluateCurrent);
      el.addEventListener('change', evaluateCurrent);
    });

    bindCanvasDrag(els.topCanvas, 'top');
    bindCanvasDrag(els.sideCanvas, 'side');

    if (els.clearBtn) {
      els.clearBtn.addEventListener('click', () => {
        const clearedSbir = Object.fromEntries(
          Object.keys(SBIR_FIELD_MAP).map((key) => [key, null])
        );
        bridge.updateSection('room', Object.assign({
          length: null,
          width: null,
          height: null,
          totalArea: null,
          meanAlpha: null
        }, clearedSbir));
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

    window.addEventListener('resize', () => {
      const unit = els.unit && els.unit.value === 'ft' ? 'ft' : 'm';
      renderBothPlans(unit);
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
