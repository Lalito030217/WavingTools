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
  const I18N = window.WavingI18N;
  const tr = (key, vars) => (I18N ? I18N.tr(key, vars) : key);
  // Separador decimal según idioma (es/pt/it usan coma)
  const decComma = () => ['es', 'pt', 'it'].includes(I18N ? I18N.getLang() : 'en');
  const decStr = (str) => (decComma() ? String(str).replace('.', ',') : String(str));
  const METERS_PER_FOOT = 0.3048;

  const MATERIALS = [
    { id: 'drywall', alpha: 0.05 },
    { id: 'concrete', alpha: 0.03 },
    { id: 'glass', alpha: 0.04 },
    { id: 'wood', alpha: 0.10 },
    { id: 'carpet', alpha: 0.25 },
    { id: 'act_ceil', alpha: 0.55 },
    { id: 'foam_50', alpha: 0.65 },
    { id: 'bass_100', alpha: 0.85 }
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
  const CURVE_F_MIN = 20;
  const CURVE_F_MAX = 500;
  const CURVE_PAD_L = 48;
  const CURVE_PAD_R = 16;
  let curveView = { min: CURVE_F_MIN, max: CURVE_F_MAX }; // rango de frecuencia visible (zoom)
  let lastCurveArgs = null;

  /** Marcas del eje de frecuencia según cuánto zoom hay (siempre números "redondos"). */
  function curveTicks(a, b) {
    const span = b / a;
    if (span >= 6) return [20, 30, 50, 80, 100, 150, 200, 300, 500].filter((f) => f >= a && f <= b);
    if (span >= 2.2) {
      return [20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 120, 150, 200, 250, 300, 350, 400, 450, 500].filter((f) => f >= a && f <= b);
    }
    const steps = [0.5, 1, 2, 5, 10, 20, 50];
    const step = steps.find((st) => (b - a) / st <= 12) || 50;
    const out = [];
    for (let f = Math.ceil(a / step) * step; f <= b + 1e-9; f += step) out.push(Number(f.toFixed(2)));
    return out;
  }
  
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
    schroeder: document.getElementById('out-schroeder'),
    modalBw: document.getElementById('out-modal-bw'),
    ratioItu: document.getElementById('out-ratio-itu'),
    ratioNearest: document.getElementById('out-ratio-nearest'),
    bonello: document.getElementById('out-bonello'),
    ratioNote: document.getElementById('out-ratio-note'),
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
      (m) => `<option value="${m.id}">${tr('mat.' + m.id)}</option>`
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

    // Planta no rectangular: piso, techo y paredes de la forma real
    const plan = engine.currentPlan ? engine.currentPlan(heightM) : null;
    const areaFloorM2 = plan ? plan.geometry.areaM2 : lengthM * widthM;
    const areaCeilM2 = areaFloorM2;
    const areaWallsM2 = plan ? plan.geometry.wallAreaM2 : 2 * (lengthM + widthM) * heightM;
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
  /**
   * Fronteras más cercanas al monitor (frontal, lateral, piso/techo) con su diferencia de camino
   * exacta hacia el oyente (método de fuentes imagen). Sin oyente cae a Δ = 2d.
   * Devuelve null si faltan dimensiones de sala o coordenadas del monitor.
   */
  function nearestBoundaryPaths(g) {
    const core = window.WavingCore;
    if (!core) return null;
    const room = {
      length: toMeters(g.length, g.unit),
      width: toMeters(g.width, g.unit),
      height: toMeters(g.height, g.unit)
    };
    const spk = { x: toMeters(g.spkX, g.unit), y: toMeters(g.spkY, g.unit), z: toMeters(g.spkZ, g.unit) };
    const lis = { x: toMeters(g.lisX, g.unit), y: toMeters(g.lisY, g.unit), z: toMeters(g.lisZ, g.unit) };
    if (![room.length, room.width, room.height].every(Number.isFinite)) return null;
    if (![spk.x, spk.y, spk.z].every(Number.isFinite)) return null;
    const hasLis = [lis.x, lis.y, lis.z].every(Number.isFinite);
    const plan = engine.currentPlan ? engine.currentPlan(room.height) : null;
    if (plan) {
      const WPR = window.WavingPolyReflections;
      const fit = (p) => { const q = WPR.nearestInside(plan.polygon, p.x, p.y); return { x: q.x, y: q.y, z: p.z }; };
      return WPR.nearestBoundariesPoly({ polygon: plan.polygon, heightM: room.height, src: fit(spk), lis: hasLis ? fit(lis) : null });
    }
    return core.nearestBoundaries(room, spk, hasLis ? lis : null);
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
    const planNow = engine.currentPlan ? engine.currentPlan(heiM) : null;
    const paths = nearestBoundaryPaths(g);
    if (planNow) {
      // distancias a las paredes reales de la forma (las que dan un rebote que existe)
      if (paths) ['front', 'side', 'floor_ceil'].forEach((k) => { if (paths[k]) candidates.push({ name: k, dM: paths[k].distanceM }); });
    } else {
      if (Number.isFinite(spkXM)) candidates.push({ name: 'front', dM: spkXM });
      if (Number.isFinite(spkYM) && Number.isFinite(widM)) {
        candidates.push({ name: 'side', dM: Math.min(spkYM, Math.max(0.01, widM - spkYM)) });
      }
      if (Number.isFinite(spkZM) && Number.isFinite(heiM)) {
        candidates.push({ name: 'floor_ceil', dM: Math.min(spkZM, Math.max(0.01, heiM - spkZM)) });
      }
    }
    if (paths) {
      candidates.forEach((c) => {
        const p = paths[c.name];
        if (p && p.exact) c.deltaM = p.deltaM;
      });
    }
    candidates.sort((a, b) => a.dM - b.dM);

    const primary = candidates[0]
      ? engine.computeBoundarySBIR(candidates[0].name, candidates[0].dM, cMps, 500, { deltaM: candidates[0].deltaM })
      : null;

    // LBIR - Rear Wall Null (depende de lisX)
    let lbirRear = null;
    if (Number.isFinite(lenM) && Number.isFinite(lisXM)) {
      let rearDistM = Math.max(0.01, lenM - lisXM);
      if (planNow && Number.isFinite(lisYM)) {
        const WPR = window.WavingPolyReflections;
        const q = WPR.nearestInside(planNow.polygon, lisXM, lisYM);
        const rd = WPR.rayDistance(planNow.polygon, q.x, q.y, 1, 0); // hasta la pared que queda detrás del oyente
        if (rd) rearDistM = Math.max(0.01, rd);
      }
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
      let subWallFallback = Number.isFinite(subXM) && Number.isFinite(lenM)
        ? Math.min(subXM, Math.max(0.01, lenM - subXM))
        : null;
      if (planNow && Number.isFinite(subXM) && Number.isFinite(subYM)) {
        const WPR = window.WavingPolyReflections;
        const q = WPR.nearestInside(planNow.polygon, subXM, subYM);
        const ds = [WPR.rayDistance(planNow.polygon, q.x, q.y, 1, 0), WPR.rayDistance(planNow.polygon, q.x, q.y, -1, 0)].filter((v) => v);
        if (ds.length) subWallFallback = Math.max(0.01, Math.min(...ds));
      }
      const wallDistM = Number.isFinite(subDistM) ? subDistM : subWallFallback;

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
    }, sbirPatch), { lengthUnit: unit, lengthKeys: LENGTH_KEYS });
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
    const xoFreq = num(els.sbir.xoFreq);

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
      subDist,
      xoFreq
    };
  }

  // Vista superior (Planta): pared frontal en x = 0 (izquierda) -> trasera en x = length (derecha)
  // Eje vertical del plano: y = 0 (arriba) -> y = width (abajo)
  /** Planta personalizada vigente (en la unidad que se muestra) o null si la sala es un rectángulo. */
  function activePlan(g) {
    const PR = window.__polyRoom;
    if (!PR || !PR.state || PR.state.kind === 'rectangle') return null;
    const poly = PR.state.invalid ? PR.state.lastValid : PR.state.poly;
    if (!Array.isArray(poly) || poly.length < 3) return null;
    const k = g && g.unit === 'ft' ? 1 / 0.3048 : 1;
    return poly.map((v) => [v[0] * k, v[1] * k]);
  }

  /** Dimensiones que abarca la vista en planta: las de la sala o, si la forma las supera, las de la forma. */
  function planExtent(g) {
    const plan = activePlan(g);
    let L = g.length, W = g.width;
    if (plan) {
      plan.forEach((v) => { L = Math.max(L, v[0]); W = Math.max(W, v[1]); });
    }
    return { length: L, width: W, plan };
  }

  function getTopLayout(g, w, h) {
    const padX = 46;
    const padY = 34;
    const ext = planExtent(g);
    const scale = Math.min((w - padX * 2) / ext.length, (h - padY * 2) / ext.width);
    const roomPxW = ext.length * scale;
    const roomPxH = ext.width * scale;
    const originX = (w - roomPxW) / 2;
    const originY = (h - roomPxH) / 2;

    const toPx = (x, y) => ({
      px: originX + x * scale,
      py: originY + y * scale
    });
    const toWorld = (px, py) => ({
      x: Math.max(0, Math.min(ext.length, (px - originX) / scale)),
      y: Math.max(0, Math.min(ext.width, (py - originY) / scale))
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
        <div class="plan-metric-box"><span class="muted">${tr('pm.sym_monitors')}</span><strong>${tr('pm.enter_lx_ly')}</strong></div>
        <div class="plan-metric-box"><span class="muted">${tr('pm.sym_listener')}</span><strong>—</strong></div>
        <div class="plan-metric-box"><span class="muted">${tr('pm.distances')}</span><strong>—</strong></div>
        <div class="plan-metric-box"><span class="muted">${tr('pm.stereo')}</span><strong>—</strong></div>
      `;
      return;
    }

    const centerY = width / 2;

    let spkSymText = tr('pm.enter_spk_y');
    if (Number.isFinite(spkY)) {
      const rightDistY = width - spkY;
      const diffLR = Math.abs(rightDistY - spkY);
      spkSymText = diffLR < 0.02
        ? tr('pm.symmetric', { d: formatNum(diffLR, 2), u: unit })
        : tr('pm.asymmetry', { d: formatNum(diffLR, 2), u: unit, l: formatNum(spkY, 2), r: formatNum(rightDistY, 2) });
    }

    let lisSymText = tr('pm.enter_lis_y');
    if (Number.isFinite(lisY)) {
      const dev = lisY - centerY;
      const side = Math.abs(dev) < 0.02 ? tr('pm.centered') : dev < 0 ? tr('pm.shift_left') : tr('pm.shift_right');
      lisSymText = tr('pm.off_axis', { side, d: formatNum(Math.abs(dev), 2), u: unit });
    }

    const items = [];
    if (Number.isFinite(spkX)) {
      items.push(tr('pm.spk_x', { x: formatNum(spkX, 2), back: formatNum(Math.max(0, length - spkX), 2), u: unit }));
    }
    if (Number.isFinite(lisX)) {
      items.push(tr('pm.lis_x', { x: formatNum(lisX, 2), u: unit }));
    }
    if (Number.isFinite(spkZ)) items.push(tr('pm.woofer_z', { x: formatNum(spkZ, 2), u: unit }));
    if (Number.isFinite(lisZ)) items.push(tr('pm.ear_z', { x: formatNum(lisZ, 2), u: unit }));
    if (Number.isFinite(deskHeight)) items.push(tr('pm.desk', { x: formatNum(deskHeight, 2), u: unit }));
    if (Number.isFinite(height)) items.push(tr('pm.ceiling_h', { x: formatNum(height, 2), u: unit }));
    if (subActive) {
      if (Number.isFinite(subX) && Number.isFinite(subY)) {
        items.push(tr('pm.sub_pos', { x: formatNum(subX, 2), y: formatNum(subY, 2), u: unit }));
      }
      if (Number.isFinite(subDist)) {
        items.push(tr('pm.sub_wall', { x: formatNum(subDist, 2), u: unit }));
      }
    }
    const wallsText = items.length ? items.join(' · ') : tr('pm.drag_hint');

    let triText = '—';
    if (Number.isFinite(spkX) && Number.isFinite(spkY) && Number.isFinite(lisX) && Number.isFinite(lisY)) {
      const rightY = width - spkY;
      const dL = Math.hypot(lisX - spkX, lisY - spkY);
      const dR = Math.hypot(lisX - spkX, lisY - rightY);
      const base = Math.abs(rightY - spkY);
      triText = tr('pm.triangle', { l: formatNum(dL, 2), r: formatNum(dR, 2), b: formatNum(base, 2), u: unit });
    }

    els.planMetrics.innerHTML = `
      <div class="plan-metric-box"><span class="muted">${tr('pm.sym_monitors')}</span><strong>${spkSymText}</strong></div>
      <div class="plan-metric-box"><span class="muted">${tr('pm.sym_listener')}</span><strong>${lisSymText}</strong></div>
      <div class="plan-metric-box"><span class="muted">${tr('pm.distances')}</span><strong>${wallsText}</strong></div>
      <div class="plan-metric-box"><span class="muted">${tr('pm.stereo')}</span><strong>${triText}</strong></div>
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
      ctx.fillText(tr('plan.need_top'), w / 2, h / 2);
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

    const plan = activePlan(g);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.8;
    if (plan) {
      ctx.beginPath();
      plan.forEach((v, i) => {
        const q = lay.toPx(v[0], v[1]);
        if (i === 0) ctx.moveTo(q.px, q.py); else ctx.lineTo(q.px, q.py);
      });
      ctx.closePath();
      ctx.fillStyle = 'rgba(148, 163, 184, 0.06)';
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeRect(lay.originX, lay.originY, lay.roomPxW, lay.roomPxH);
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(tr('plan.front'), lay.originX + lay.roomPxW / 2, lay.originY - 10);
    ctx.fillText(tr('plan.back', { x: formatNum(g.length, 2), u: g.unit }), lay.originX + lay.roomPxW / 2, lay.originY + lay.roomPxH + 15);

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
      ctx.fillText(tr('plan.ear'), ptLis.px, ptLis.py + 18);
    }

    // Puntos fuera de la forma personalizada: aro rojo (el cálculo los lleva al punto más cercano dentro)
    if (plan) {
      const WPR = window.WavingPolyReflections;
      const inside = (x, y) => !WPR || WPR.pointInPolygon(x, y, plan);
      const flag = (pt, x, y) => {
        if (!pt || inside(x, y)) return;
        ctx.save();
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(pt.px, pt.py, 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      };
      flag(ptL, g.spkX, g.spkY);
      flag(ptR, g.spkX, Math.max(0, g.width - g.spkY));
      flag(ptLis, g.lisX, g.lisY);
      if (g.subActive && Number.isFinite(g.subX) && Number.isFinite(g.subY)) flag(lay.toPx(g.subX, g.subY), g.subX, g.subY);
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
      ctx.fillText(tr('plan.need_side'), w / 2, h / 2);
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
    ctx.fillText(tr('plan.ceiling', { h: formatNum(g.height, 2), u: g.unit }), lay.originX + lay.roomPxW / 2, topPxY - 10);
    ctx.fillText(tr('plan.floor_front_back', { x: formatNum(g.length, 2), u: g.unit }), lay.originX + lay.roomPxW / 2, lay.floorPxY + 15);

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
      ctx.fillText(tr('plan.ear_pos', { x: formatNum(g.lisX, 2), z: formatNum(g.lisZ, 2) }), ptLis.px, ptLis.py + 18);
    }
  }

  function renderBothPlans(unit) {
    const g = getRoomGeometry(unit);
    renderPlanMetrics(g);
    renderTopPlan(g);
    renderSidePlan(g);
    // Visor 3D (se carga aparte): le pasamos la geometría vigente
    const tRaw = els.temp ? Number(els.temp.value) : 20;
    const detail = { g, unit, tempC: Number.isFinite(tRaw) ? tRaw : 20 };
    window.__roomGeom = detail;
    window.dispatchEvent(new CustomEvent('waving:room-geometry', { detail }));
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

  // --- Diagnóstico cruzado (Pro): recomendaciones con números antes/después ---
  let diagTimer = null;
  let diagKey = '';
  let lastDiag = null;
  let diagRenderedSig = '';

  function diagReadyInput(g, evaluation) {
    const diagnosis = window.WavingDiagnosis;
    const physics = window.WavingRoom;
    if (!diagnosis || !physics) return null;
    const room = { length: toMeters(g.length, g.unit), width: toMeters(g.width, g.unit), height: toMeters(g.height, g.unit) };
    const spk = { x: toMeters(g.spkX, g.unit), y: toMeters(g.spkY, g.unit), z: toMeters(g.spkZ, g.unit) };
    const lis = { x: toMeters(g.lisX, g.unit), y: toMeters(g.lisY, g.unit), z: toMeters(g.lisZ, g.unit) };
    const all = [room.length, room.width, room.height, spk.x, spk.y, spk.z, lis.x, lis.y, lis.z];
    if (!all.every((v) => Number.isFinite(v) && v >= 0) || !(room.length > 0 && room.width > 0 && room.height > 0)) return null;
    const inside = (v, max) => Math.min(max - 0.01, Math.max(0.01, v));
    const clampP = (p) => ({ x: inside(p.x, room.length), y: inside(p.y, room.width), z: inside(p.z, room.height) });
    const subXM = toMeters(g.subX, g.unit);
    const subYM = toMeters(g.subY, g.unit);
    const useSub = g.subActive && Number.isFinite(subXM) && Number.isFinite(subYM);
    return {
      room,
      spk: clampP(spk),
      lis: clampP(lis),
      sub: useSub ? { x: inside(subXM, room.length), y: inside(subYM, room.width), z: 0.3 } : null,
      xoHz: Number.isFinite(g.xoFreq) && g.xoFreq > 0 ? g.xoFreq : 80,
      cMps: engine.speedOfSound(evaluation.tempC, 'm'),
      rt60Sec: evaluation && evaluation.rt60Used ? evaluation.rt60Used : 0.5,
      schroederHz: evaluation ? evaluation.schroederHz : null
    };
  }

  function scheduleDiagnosis(g, evaluation) {
    const box = document.getElementById('diag-list');
    if (!box) return;
    const input = diagReadyInput(g, evaluation);
    clearTimeout(diagTimer);
    if (!input) {
      diagKey = '';
      lastDiag = null;
      document.getElementById('diag-summary').textContent = tr('dg.need');
      box.innerHTML = '';
      document.getElementById('diag-rate').textContent = '';
      return;
    }
    const key = JSON.stringify(input);
    if (key === diagKey && lastDiag) {
      // Mismo cálculo: solo se vuelve a dibujar si cambió el idioma o la unidad. Re-dibujar en cada
      // 'change' reemplaza los botones entre mousedown y mouseup y el primer clic en "Aplicar" se pierde.
      if (diagRenderedSig !== `${diagKey}|${I18N ? I18N.getLang() : 'en'}|${g.unit}`) renderDiagnosis(lastDiag.result, g.unit);
      return;
    }
    document.getElementById('diag-summary').textContent = tr('dg.computing');
    diagTimer = setTimeout(() => {
      const result = window.WavingDiagnosis.diagnose(input);
      diagKey = key;
      lastDiag = { result };
      renderDiagnosis(result, g.unit);
    }, 300);
  }

  function diagLen(moveM, unit) {
    const a = Math.abs(moveM);
    return unit === 'ft' ? tr('dg.len_in', { v: Math.round(a / 0.0254) }) : tr('dg.len_cm', { v: Math.round(a * 100) });
  }

  function diagText(rec, unit) {
    const num = (m) => decStr(formatNum(fromMeters(m, unit), 2));
    const d1 = (v) => decStr(v.toFixed(1));
    const dirOf = (axis, moveM) => (axis === 'x' ? (moveM < 0 ? 'dg.dir_front' : 'dg.dir_back') : (moveM < 0 ? 'dg.dir_left' : 'dg.dir_right'));
    const moveDetail = (r) => tr('dg.move_detail', {
      s0: d1(r.before.sigmaDb), s1: d1(r.after.sigmaDb), c0: r.before.criticalCount, c1: r.after.criticalCount,
      ax: tr(r.axis === 'x' ? 'dg.ax_x' : 'dg.ax_y'), from: num(r.fromM), to: num(r.toM), u: unit
    });
    switch (rec.kind) {
      case 'move-monitor':
        return { sev: 'good', title: tr('dg.move_monitor', { len: diagLen(rec.moveM, unit), dir: tr(dirOf(rec.axis, rec.moveM)) }), detail: moveDetail(rec),
          apply: [[rec.axis === 'x' ? 'inp-spk-x' : 'inp-spk-y', formatNum(fromMeters(rec.toM, unit), 2)]] };
      case 'move-listener':
        return { sev: 'good', title: tr('dg.move_listener', { len: diagLen(rec.moveM, unit), dir: tr(dirOf(rec.axis, rec.moveM)) }), detail: moveDetail(rec),
          apply: [[rec.axis === 'x' ? 'inp-lis-x' : 'inp-lis-y', formatNum(fromMeters(rec.toM, unit), 2)]] };
      case 'listener-node':
        return { sev: 'warning',
          title: tr('dg.node_title', { mode: `${rec.mode.nx},${rec.mode.ny},${rec.mode.nz}`, f: decStr(rec.mode.freqHz.toFixed(1)) }),
          detail: tr('dg.node_detail', { f: decStr(rec.mode.freqHz.toFixed(0)), axis: tr('dg.axn_' + rec.axis) })
            + (rec.others && rec.others.length ? ' ' + tr('dg.node_more', { list: rec.others.map((o) => `${o.mode.nx},${o.mode.ny},${o.mode.nz} (${decStr(o.mode.freqHz.toFixed(0))} Hz)`).join(', ') }) : '') };
      case 'sub-effect': {
        const better = rec.withSub.sigmaDb <= rec.withoutSub.sigmaDb;
        return { sev: better ? 'good' : 'warning',
          title: tr(better ? 'dg.sub_better' : 'dg.sub_worse', { s1: d1(rec.withSub.sigmaDb), s0: d1(rec.withoutSub.sigmaDb) }),
          detail: tr('dg.sub_effect_detail', { a: lastBand.fLo, b: Math.round(lastBand.fHi), xo: lastXo }) };
      }
      case 'move-sub':
        return { sev: 'good', title: tr('dg.move_sub', { x: num(rec.toX), y: num(rec.toY), u: unit }),
          detail: tr('dg.move_sub_detail', { s0: d1(rec.before.sigmaDb), s1: d1(rec.after.sigmaDb), xo: lastXo, fx: num(rec.fromX), fy: num(rec.fromY), u: unit }),
          apply: [['inp-sub-x', formatNum(fromMeters(rec.toX, unit), 2)], ['inp-sub-y', formatNum(fromMeters(rec.toY, unit), 2)]] };
      case 'set-xo':
        return { sev: 'good', title: tr('dg.set_xo', { xo: rec.toHz }),
          detail: tr('dg.set_xo_detail', { s0: d1(rec.before.sigmaDb), s1: d1(rec.after.sigmaDb), cur: rec.fromHz }),
          apply: [['inp-xo-freq', String(rec.toHz)]] };
      case 'try-sub':
        return { sev: 'info', title: tr('dg.try_sub'),
          detail: tr('dg.try_sub_detail', { x: num(rec.toX), y: num(rec.toY), u: unit, xo: rec.xoHz, s0: d1(rec.before.sigmaDb), s1: d1(rec.after.sigmaDb) }) };
      case 'sub-align':
        return { sev: 'info', title: tr('dg.sub_align'), detail: tr('dg.sub_align_detail'), link: { href: 'time-wave.html', label: tr('dg.open_tw') } };
      default:
        return null;
    }
  }

  let lastBand = { fLo: 25, fHi: 150 };
  let lastXo = 80;

  function renderDiagnosis(result, unit) {
    const box = document.getElementById('diag-list');
    const sum = document.getElementById('diag-summary');
    const rate = document.getElementById('diag-rate');
    if (!box || !sum || !result) return;
    const b = result.baseline;
    lastBand = result.band;
    diagRenderedSig = `${diagKey}|${I18N ? I18N.getLang() : 'en'}|${unit}`;
    const g = getRoomGeometry(unit);
    lastXo = Number.isFinite(g.xoFreq) && g.xoFreq > 0 ? g.xoFreq : 80;
    sum.textContent = tr('dg.summary', {
      s: decStr(b.sigmaDb.toFixed(1)), a: result.band.fLo, b: Math.round(result.band.fHi),
      d: decStr(b.worstDipDb.toFixed(1)), f: Math.round(b.worstDipHz), n: b.criticalCount
    });
    const level = b.sigmaDb <= 3 ? 'good' : b.sigmaDb <= 5 ? 'ok' : 'work';
    rate.textContent = tr('dg.rate_' + level);
    rate.dataset.state = level === 'good' ? 'ok' : level === 'ok' ? 'idle' : 'warn';

    // Varios nodos del mismo eje dan la misma situación: una sola tarjeta con el modo más bajo y los demás en el detalle
    const nodeRecs = result.recommendations.filter((r) => r.kind === 'listener-node');
    const recs = result.recommendations.filter((r) => r.kind !== 'listener-node');
    if (nodeRecs.length) {
      const idx = recs.findIndex((r) => ['sub-effect', 'move-sub', 'set-xo', 'try-sub', 'sub-align'].includes(r.kind));
      const merged = Object.assign({}, nodeRecs[0], { others: nodeRecs.slice(1) });
      if (idx === -1) recs.push(merged); else recs.splice(idx, 0, merged);
    }
    const cards = recs.map((r) => diagText(r, unit)).filter(Boolean);
    const actionable = result.recommendations.some((r) => ['move-monitor', 'move-listener', 'move-sub', 'set-xo', 'try-sub'].includes(r.kind));
    const html = cards.map((c, i) => `
      <div class="diag-item sev-${c.sev}">
        <div>
          <strong>${c.title}</strong>
          <div class="muted">${c.detail}</div>
          ${c.link ? `<a href="${c.link.href}">${c.link.label} →</a>` : ''}
        </div>
        ${c.apply ? `<button class="diag-apply" data-diag-apply="${i}" type="button">${tr('dg.apply')}</button>` : ''}
      </div>`).join('');
    box.innerHTML = html + (actionable ? '' : `<div class="muted">${tr('dg.none')}</div>`);
    box.querySelectorAll('[data-diag-apply]').forEach((btn) => {
      btn.addEventListener('click', () => {
        (cards[Number(btn.dataset.diagApply)].apply || []).forEach(([id, value]) => {
          const el = document.getElementById(id);
          if (!el) return;
          el.value = value;
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        });
      });
    });
  }

  function renderCriticalList(critical, unit) {
    const box = document.getElementById('curve-critical');
    if (!box) return;
    // Se muestran como máximo 8: los que caen más cerca de un nulo, ordenados por frecuencia
    const shown = critical.slice().sort((a, b) => Math.abs(a.offsetOct) - Math.abs(b.offsetOct)).slice(0, 8).sort((a, b) => a.mode.freqHz - b.mode.freqHz);
    const items = shown.map((c) => {
      const m = c.mode;
      return `<li><i class="lf-dot" style="background:#f87171"></i>${tr('lf.crit_item', {
        mode: `${m.nx},${m.ny},${m.nz}`,
        f: decStr(m.freqHz.toFixed(1)),
        k: c.k,
        b: tr('lf.b_' + c.boundary),
        n: decStr(c.nullHz.toFixed(1))
      })}</li>`;
    });
    box.innerHTML = `<h3>${tr('lf.crit_title')}</h3>`
      + (items.length ? `<ul>${items.join('')}</ul>` : `<div class="muted">${tr('lf.crit_none')}</div>`)
      + `<div class="muted">${tr('lf.crit_hint')}</div>`;
  }

  /**
   * ¿La curva usa la forma personalizada? Sí si hay una planta no rectangular ya resuelta y el monitor, el
   * subwoofer (si está activo) y el oyente caen dentro. Si no, se usa la sala rectangular (con aviso si había forma).
   */
  function polyCurveContext(g) {
    const none = { use: false, note: '' };
    const PR = window.__polyRoom;
    const WPR = window.WavingPolyReflections;
    const WPM = window.WavingPolyModes;
    if (!PR || !WPR || !WPM || !PR.state || PR.state.kind === 'rectangle') return none;
    const result = PR.state.result;
    if (!result || !result._polygon || !result.modes || !result.modes.length) return none;
    const H = toMeters(g.height, g.unit);
    if (!Number.isFinite(H) || Math.abs(H - result.heightM) > 1e-6) return none; // resultado de otra altura: esperar al nuevo
    const pts = [
      { x: toMeters(g.spkX, g.unit), y: toMeters(g.spkY, g.unit) },
      { x: toMeters(g.lisX, g.unit), y: toMeters(g.lisY, g.unit) }
    ];
    if (g.subActive) pts.push({ x: toMeters(g.subX, g.unit), y: toMeters(g.subY, g.unit) });
    if (!pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))) return none;
    // Los puntos que caen fuera de la forma se llevan a la pared más cercana, adentro; así la curva siempre
    // refleja la forma y el aviso dice que hay puntos que conviene mover (en la vista en planta salen con aro rojo).
    const poly = result._polygon;
    const outside = pts.some((p) => !WPR.pointInPolygon(p.x, p.y, poly));
    const fit = (p) => {
      const q = WPR.nearestInside(poly, p.x, p.y);
      return { x: q.x, y: q.y, z: p.z };
    };
    return {
      use: true,
      fit,
      outside,
      result,
      maxHz: PR.maxHz || 250,
      modes: result.modes.map((m, i) => ({ freqHz: m.freqHz, type: m.nz === 0 ? 'tangential' : 'oblique', nz: m.nz, label: `#${i + 1}` })),
      note: outside ? tr('pr.curve_outside') : tr('pr.curve_note', { f: PR.maxHz || 250 })
    };
  }

  function renderCombinedCurve(g, tempC, modes, evaluation) {
    const setup = prepareHiDpiCanvas(els.curveCanvas);
    if (!setup) return;
    const { ctx, w, h } = setup;
    ctx.clearRect(0, 0, w, h);

    // Sincronizar estado visual de los botones
    if (els.btnCurveAll) els.btnCurveAll.classList.toggle('is-active', curveMode === 'all');
    if (els.btnCurveSbir) els.btnCurveSbir.classList.toggle('is-active', curveMode === 'sbir');
    if (els.btnCurveModes) els.btnCurveModes.classList.toggle('is-active', curveMode === 'modes');

    lastCurveArgs = [g, tempC, modes, evaluation];
    const padL = CURVE_PAD_L;
    const padR = CURVE_PAD_R;
    const padT = 16;
    const padB = 34;
    const plotW = Math.max(60, w - padL - padR);
    const plotH = Math.max(60, h - padT - padB);
    const fMin = curveView.min;
    const fMax = curveView.max;
    const dbMin = -24;
    const dbMax = 18;

    const xOfFreq = (f) => padL + (Math.log(f / fMin) / Math.log(fMax / fMin)) * plotW;
    const yOfDb = (db) => padT + ((dbMax - Math.max(dbMin, Math.min(dbMax, db))) / (dbMax - dbMin)) * plotH;
    const yZero = yOfDb(0);

    // Grilla dB
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textAlign = 'right';
    [-18, -12, -6, 0, 6, 12].forEach((db) => {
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

    // Grilla frecuencia logarítmica + unidad Hz (las marcas se adaptan al zoom)
    ctx.textAlign = 'center';
    let lastLabelX = -Infinity;
    curveTicks(fMin, fMax).forEach((f) => {
      const x = xOfFreq(f);
      ctx.strokeStyle = 'rgba(148,163,184,0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, padT);
      ctx.lineTo(x, padT + plotH);
      ctx.stroke();
      if (x - lastLabelX >= 26) {
        ctx.fillStyle = '#94a3b8';
        ctx.fillText(`${f}`, x, padT + plotH + 14);
        lastLabelX = x;
      }
    });
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(tr('curve.freq_axis'), padL + plotW / 2, h - 4);

    const polyEarly = polyCurveContext(g);
    const barModes = polyEarly.use ? polyEarly.modes : modes;
    const modeList = Array.isArray(barModes) ? barModes.filter((m) => m && m.freqHz >= fMin && m.freqHz <= fMax) : [];

    // 1. Barras verticales de modos propios (vectoriales y alineadas al píxel: nítidas a cualquier zoom)
    if (curveMode !== 'sbir' && modeList.length) {
      const snap = (x, lw) => (lw % 2 === 1 ? Math.floor(x) + 0.5 : Math.round(x));
      const drawn = [];
      ctx.save();
      // oblicuos primero y axiales al final, para que los axiales queden arriba
      const order = { oblique: 0, tangential: 1, axial: 2 };
      modeList.slice().sort((p, q) => order[p.type] - order[q.type]).forEach((m) => {
        const heightFactor = m.type === 'axial' ? 1.0 : m.type === 'tangential' ? 0.62 : 0.36;
        const lw = m.type === 'axial' ? 2 : 1;
        const x = snap(xOfFreq(m.freqHz), lw);
        const barTop = yOfDb(14 * heightFactor);
        ctx.strokeStyle = m.type === 'axial'
          ? 'rgba(168, 85, 247, 0.95)'
          : m.type === 'tangential'
            ? 'rgba(192, 132, 252, 0.60)'
            : 'rgba(148, 163, 184, 0.38)';
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(x, yZero);
        ctx.lineTo(x, barTop);
        ctx.stroke();
        if (m.type !== 'oblique') drawn.push({ m, x, barTop });
      });
      // Con zoom suficiente, etiquetar cada modo con su índice y frecuencia
      if (drawn.length && drawn.length <= 18) {
        ctx.fillStyle = '#e9d5ff';
        ctx.font = '600 9px system-ui, sans-serif';
        ctx.textAlign = 'left';
        drawn.forEach(({ m, x, barTop }) => {
          ctx.save();
          ctx.translate(x + 3, barTop - 3);
          ctx.rotate(-Math.PI / 2);
          ctx.fillText(`${m.label || `${m.nx},${m.ny},${m.nz}`} · ${m.freqHz.toFixed(1).replace('.', ',')} Hz`, 0, 0);
          ctx.restore();
        });
      }
      ctx.restore();
    }

    const physics = window.WavingRoom;
    const cMps = engine.speedOfSound(tempC, 'm');
    const room = {
      length: toMeters(g.length, g.unit),
      width: toMeters(g.width, g.unit),
      height: toMeters(g.height, g.unit)
    };
    const spkRaw = { x: toMeters(g.spkX, g.unit), y: toMeters(g.spkY, g.unit), z: toMeters(g.spkZ, g.unit) };
    const lisRaw = { x: toMeters(g.lisX, g.unit), y: toMeters(g.lisY, g.unit), z: toMeters(g.lisZ, g.unit) };
    const ready = physics
      && [room.length, room.width, room.height, spkRaw.x, spkRaw.y, spkRaw.z, lisRaw.x, lisRaw.y, lisRaw.z].every(Number.isFinite);
    if (!ready) {
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'center';
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillText(tr('curve.need_inputs'), padL + plotW / 2, padT + plotH / 2);
      return;
    }
    const keepInside = (v, max) => Math.min(max - 0.01, Math.max(0.01, v));
    const spk = { x: keepInside(spkRaw.x, room.length), y: keepInside(spkRaw.y, room.width), z: keepInside(spkRaw.z, room.height) };
    const lis = { x: keepInside(lisRaw.x, room.length), y: keepInside(lisRaw.y, room.width), z: keepInside(lisRaw.z, room.height) };

    // Amortiguamiento: RT60 del cálculo (Eyring/Sabine); sin dato se supone 0,5 s y se avisa en el gráfico.
    const rt60Known = evaluation && evaluation.rt60Used ? evaluation.rt60Used : null;
    const t60 = rt60Known || 0.5;
    const alphaMean = evaluation && evaluation.rt60 ? evaluation.rt60.meanAlpha : null;
    const reflection = Number.isFinite(alphaMean) ? Math.sqrt(Math.max(0, 1 - alphaMean)) : 0.9;

    // Fuentes: monitor, y subwoofer (a 0,3 m del piso) con cruce Linkwitz-Riley de 4.º orden si está activo.
    const subXM = toMeters(g.subX, g.unit);
    const subYM = toMeters(g.subY, g.unit);
    const useSub = g.subActive && Number.isFinite(subXM) && Number.isFinite(subYM);
    const xoHz = Number.isFinite(g.xoFreq) && g.xoFreq > 0 ? g.xoFreq : 80;
    const sources = [{ pos: spk, gain: useSub ? (f) => physics.linkwitzRiley4(f, xoHz, 'high') : () => 1 }];
    if (useSub) {
      sources.push({
        pos: { x: keepInside(subXM, room.length), y: keepInside(subYM, room.width), z: 0.3 },
        gain: (f) => physics.linkwitzRiley4(f, xoHz, 'low')
      });
    }

    const bins = Math.round(Math.min(900, Math.max(240, plotW * 1.5)));
    const freqs = [];
    for (let i = 0; i <= bins; i++) freqs.push(fMin * Math.pow(fMax / fMin, i / bins));
    // Forma personalizada: modos de la planta + reflexiones por pared (si hay resultado y todo cae dentro)
    const polyCtx = polyEarly;
    let sbirDbArr, roomDbArr, monitorOnlyArr, bNulls, critical;
    if (polyCtx.use) {
      const WPR = window.WavingPolyReflections;
      const WPM = window.WavingPolyModes;
      const poly = polyCtx.result._polygon;
      const lisP = polyCtx.fit(lis);
      const spkP = polyCtx.fit(spk);
      const srcP = sources.map((s) => ({ pos: polyCtx.fit(s.pos), gain: s.gain }));
      const geo = { polygon: poly, heightM: room.height, lis: lisP };
      sbirDbArr = WPR.responseDb(Object.assign({ src: srcP }, geo), freqs, cMps, { reflection });
      monitorOnlyArr = useSub
        ? WPR.responseDb(Object.assign({ src: [{ pos: spkP, gain: () => 1 }] }, geo), freqs, cMps, { reflection })
        : null;
      // Los modos calculados llegan hasta polyCtx.maxHz: por encima se pasa gradualmente a la curva de rebotes.
      const modal = WPM.modalResponseDb(polyCtx.result, srcP, lisP, cMps, physics.dampingConstant(t60), freqs);
      const f0 = polyCtx.maxHz * 0.8;
      roomDbArr = modal.map((v, i) => {
        const t = Math.min(1, Math.max(0, (freqs[i] - f0) / (polyCtx.maxHz - f0)));
        const w = t * t * (3 - 2 * t);
        return (1 - w) * v + w * sbirDbArr[i];
      });
      bNulls = WPR.sbirCandidates(Object.assign({ src: spkP }, geo), cMps, { maxHz: 500, max: 6 }).flatMap((c) => {
        let boundary = 'floor_ceil';
        if (c.surface === 'wall') {
          const a = poly[c.wall], b = poly[(c.wall + 1) % poly.length];
          boundary = Math.abs(b[1] - a[1]) >= Math.abs(b[0] - a[0]) ? 'front' : 'side';
        }
        return c.nulls.map((freqHz, i) => ({ boundary, k: i + 1, freqHz }));
      }).sort((a, b) => a.freqHz - b.freqHz);
      critical = [];
    } else {
      sbirDbArr = physics.boundaryResponseDb(room, sources, lis, cMps, freqs, reflection);
      roomDbArr = physics.modalResponseDb(room, sources, lis, cMps, t60, freqs, {});
      monitorOnlyArr = useSub
        ? physics.boundaryResponseDb(room, [{ pos: spk, gain: () => 1 }], lis, cMps, freqs, reflection)
        : null;
      // Nulos SBIR por frontera y modos axiales críticos (los que coinciden con un nulo)
      const nullPaths = nearestBoundaryPaths(g);
      bNulls = physics.boundaryNulls(nullPaths, cMps, 500, 3);
      const schroederForCrit = evaluation && evaluation.schroederHz ? evaluation.schroederHz : Infinity;
      critical = physics.criticalAxialModes(modes || [], bNulls, { schroederHz: schroederForCrit });
    }
    renderCriticalList(critical, g.unit);
    if (polyCtx.note) {
      ctx.save();
      ctx.fillStyle = polyCtx.outside ? '#fbbf24' : '#94a3b8';
      ctx.textAlign = 'left';
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.fillText(polyCtx.note, padL + 4, padT + 11);
      ctx.restore();
    }

    const points = freqs.map((f, i) => ({ f, sbirDb: sbirDbArr[i], monDb: monitorOnlyArr ? monitorOnlyArr[i] : null, combinedDb: roomDbArr[i] }));

    // Indicador de zoom
    if (fMin > CURVE_F_MIN + 0.01 || fMax < CURVE_F_MAX - 0.01) {
      ctx.save();
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'right';
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.fillText(tr('curve.zoom_label', { a: decStr(fMin.toFixed(1)), b: decStr(fMax.toFixed(1)) }), padL + plotW - 4, padT + 11);
      ctx.restore();
    }

    // Marcador de la frecuencia de Schroeder y aviso de RT60 supuesto
    const fS = evaluation ? evaluation.schroederHz : null;
    if (fS && fS > fMin && fS < fMax) {
      const xS = xOfFreq(fS);
      ctx.save();
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.beginPath();
      ctx.moveTo(xS, padT);
      ctx.lineTo(xS, padT + plotH);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#e2e8f0';
      ctx.textAlign = 'left';
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.fillText(tr('curve.schroeder_label', { f: Math.round(fS) }), xS + 4, padT + 11);
      ctx.restore();
    }
    if (!rt60Known) {
      ctx.save();
      ctx.fillStyle = '#fbbf24';
      ctx.textAlign = 'right';
      ctx.font = '600 10px system-ui, sans-serif';
      ctx.fillText(tr('curve.rt60_assumed'), padL + plotW - 4, padT + plotH - 6);
      ctx.restore();
    }

    // Nulos por frontera: triángulos sobre el eje + línea punteada tenue (solo donde se muestra el SBIR)
    if (curveMode !== 'modes') {
      const NULL_COLORS = { front: '#f472b6', side: '#34d399', floor_ceil: '#fb923c' };
      ctx.save();
      ctx.font = '600 9px system-ui, sans-serif';
      ctx.textAlign = 'left';
      bNulls.forEach((n) => {
        if (n.freqHz < fMin || n.freqHz > fMax) return;
        const x = Math.round(xOfFreq(n.freqHz)) + 0.5;
        const yb = padT + plotH;
        ctx.strokeStyle = NULL_COLORS[n.boundary];
        ctx.globalAlpha = 0.32;
        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        ctx.moveTo(x, padT);
        ctx.lineTo(x, yb);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.fillStyle = NULL_COLORS[n.boundary];
        ctx.beginPath();
        ctx.moveTo(x - 4, yb);
        ctx.lineTo(x + 4, yb);
        ctx.lineTo(x, yb - 7);
        ctx.closePath();
        ctx.fill();
        if (n.k === 1) {
          ctx.save();
          ctx.translate(x + 3, yb - 10);
          ctx.rotate(-Math.PI / 2);
          ctx.fillText(`${tr('lf.s_' + n.boundary)} ${decStr(n.freqHz.toFixed(0))} Hz`, 0, 0);
          ctx.restore();
        }
      });
      ctx.restore();
    }

    // Modos axiales críticos: anillo rojo en la barra del modo
    if (curveMode !== 'sbir') {
      ctx.save();
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 2;
      critical.forEach(({ mode }) => {
        if (mode.freqHz < fMin || mode.freqHz > fMax) return;
        ctx.beginPath();
        ctx.arc(xOfFreq(mode.freqHz), yOfDb(14) - 1, 5, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.restore();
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
      if (monitorOnlyArr) drawCurve((p) => p.monDb, 'rgba(245, 158, 11, 0.6)', 1.5, [5, 4]);
      drawCurve((p) => p.sbirDb, '#f59e0b', 2.2);
      if (monitorOnlyArr) {
        ctx.save();
        ctx.font = '600 10px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.fillStyle = '#f59e0b';
        ctx.fillText(tr('curve.legend_mon_sub'), padL + 8, padT + plotH - 22);
        ctx.fillStyle = 'rgba(245, 158, 11, 0.75)';
        ctx.fillText(tr('curve.legend_mon_only'), padL + 8, padT + plotH - 8);
        ctx.restore();
      }
    } else if (curveMode === 'modes') {
      drawCurve((p) => p.combinedDb, '#38bdf8', 2.2);
    }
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
        name: tr('wall.front'),
        d: Number.isFinite(spkX) ? spkX : null,
        img: (hasSpk && hasLis) ? Math.hypot(lisX - (-spkX), lisY - spkY, lisZ - spkZ) : null
      },
      {
        name: tr('wall.left'),
        d: Number.isFinite(spkY) ? spkY : null,
        img: (hasSpk && hasLis) ? Math.hypot(lisX - spkX, lisY - (-spkY), lisZ - spkZ) : null
      },
      {
        name: tr('wall.right'),
        d: (Number.isFinite(wid) && Number.isFinite(spkY)) ? Math.max(0.01, wid - spkY) : null,
        img: (hasSpk && hasLis && Number.isFinite(wid))
          ? Math.hypot(lisX - spkX, lisY - (2 * wid - spkY), lisZ - spkZ)
          : null
      },
      {
        name: tr('wall.rear'),
        d: (Number.isFinite(len) && Number.isFinite(spkX)) ? Math.max(0.01, len - spkX) : null,
        img: (hasSpk && hasLis && Number.isFinite(len))
          ? Math.hypot(lisX - (2 * len - spkX), lisY - spkY, lisZ - spkZ)
          : null
      },
      {
        name: tr('wall.floor'),
        d: Number.isFinite(spkZ) ? spkZ : null,
        img: (hasSpk && hasLis) ? Math.hypot(lisX - spkX, lisY - spkY, lisZ - (-spkZ)) : null
      },
      {
        name: tr('wall.ceiling'),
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
      // Con oyente: Δ exacto -> valle c/(2Δ), pico c/Δ. Sin oyente: en eje, Δ = 2d (c/(4d), c/(2d)).
      const nullF = deltaM ? cMps / (2 * deltaM) : (dM ? cMps / (4 * dM) : null);
      const null3F = nullF ? nullF * 3 : null;
      const boostF = deltaM ? cMps / deltaM : (dM ? cMps / (2 * dM) : null);
      // Espesor mínimo de trampa ≈ λ/4 en el primer valle; como Δ = λ/2 ahí, λ/4 = Δ/2 (igual que sbir/index.html)
      const minTrapDisplay = deltaM ? fromMeters(deltaM / 2, unit) : null;

      return {
        name: w.name,
        dDisplay: w.d != null ? `${formatNum(w.d, 2)} ${unit}` : '—',
        deltaDisplay: deltaM != null ? `${formatNum(fromMeters(deltaM, unit), 2)} ${unit}` : '—',
        nullF: nullF ? `${nullF.toFixed(1)} Hz` : '—',
        null3F: null3F ? `${null3F.toFixed(1)} Hz` : '—',
        boostF: boostF ? `${boostF.toFixed(1)} Hz` : '—',
        minTrap: minTrapDisplay != null ? `${formatNum(minTrapDisplay, 2)} ${unit}` : '—',
        nullRaw: nullF,
        deltaRaw: deltaM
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
    const domRow = rows.find((r, i) => toMeters(wallDefs[i].d, unit) === dDom);
    const deltaDom = domRow && domRow.deltaRaw ? domRow.deltaRaw : null;

    if (!dDom) {
      els.sbirOrdersBody.innerHTML = `<tr><td colspan="4" class="muted" style="padding:0.4rem;">${tr('sbir.orders_need')}</td></tr>`;
    } else {
      // Δ exacto de la frontera dominante si hay oyente; si no, Δ = 2d (en eje).
      const dEff = deltaDom || 2 * dDom;
      const f1 = cMps / (2 * dEff);
      const b1 = cMps / dEff;
      const orders = [1, 2, 3, 4].map((n) => ({
        order: `#${n}`,
        dip: `${((2 * n - 1) * f1).toFixed(1)} Hz`,
        boost: `${(n * b1).toFixed(1)} Hz`,
        effect: tr('sbir.effect')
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
    const frontRow = rows[0];
    const frontNull = frontRow && frontRow.nullRaw;
    const frontDistM = toMeters(wallDefs[0].d, unit);
    const zone = window.WavingRoom.sbirZone(frontNull, frontDistM);
    if (zone) {
      const xo = Number.isFinite(g.xoFreq) && g.xoFreq > 0 ? Math.round(g.xoFreq) : 80;
      const deskF = window.WavingRoom.deskBounceHz(cMps, toMeters(spkZ, unit), toMeters(g.deskHeight, unit));
      const distBand = window.WavingRoom.sbirDistanceBand(frontDistM);
      const cls = zone === 'red' ? 'crit' : zone === 'amber' ? 'warn' : 'good';
      const vars = { f: frontNull.toFixed(1), close: formatNum(fromMeters(0.4, unit), 2), u: unit, xo, deskF: deskF == null ? '—' : deskF };
      cards.push(`
        <div class="sbir-callout ${cls}">
          <div><span class="dot"></span>${tr('sbd.' + zone, vars)}</div>
        </div>
      `);
      if (distBand) {
        cards.push(`
        <div class="sbir-callout ${cls === 'good' ? 'good' : 'warn'}">
          <div><span class="dot"></span>${tr('sbd.advice_' + distBand)}</div>
        </div>
      `);
      }
      if (deskF != null) {
        cards.push(`
        <div class="sbir-callout warn">
          <div><span class="dot"></span>${tr('sbd.desk', { f: deskF })}</div>
        </div>
      `);
      }
    }
    if (len > 0 && wid > 0) {
      const sweetX = len * 0.38;
      const sweetY = wid * 0.5;
      cards.push(`
        <div class="sbir-callout good">
          <div><span class="dot"></span>${tr('sbir.sweet', { x: formatNum(sweetX, 2), y: formatNum(sweetY, 2), u: unit })}</div>
        </div>
      `);
    }
    const badgeSbir = document.getElementById('badge-sbir');
    if (badgeSbir) badgeSbir.textContent = String(cards.length);
    els.sbirCards.innerHTML = cards.join('') || `<div class="muted">${tr('sbir.no_cards')}</div>`;
  }

  function setChip(id, value, state) {
    const chip = document.getElementById(id);
    const val = document.getElementById(`${id}-val`);
    if (val) val.textContent = value;
    if (chip) chip.setAttribute('data-state', state || 'idle');
  }

  /** Barra fija con los resultados clave: visible mientras se editan los datos. */
  function renderSummaryBar(evaluation, summary, primary) {
    const rt = evaluation.rt60Used;
    const target = parseOptionalNumber(els.targetRt);
    if (rt) {
      let st = 'idle';
      if (Number.isFinite(target) && target > 0) st = Math.abs(rt - target) <= 0.1 ? 'ok' : (Math.abs(rt - target) <= 0.25 ? 'warn' : 'bad');
      setChip('sum-rt60', Number.isFinite(target) && target > 0 ? tr('sum.rt60_obj', { v: decStr(rt.toFixed(2)), t: decStr(target.toFixed(2)) }) : tr('sum.rt60', { v: decStr(rt.toFixed(2)) }), st);
    } else setChip('sum-rt60', '—', 'idle');

    setChip('sum-schroeder', evaluation.schroederHz ? `${Math.round(evaluation.schroederHz)} Hz` : '—', 'idle');
    const r = evaluation.ratios;
    setChip('sum-itu', r ? (r.itu.passes ? tr('sum.itu_ok') : tr('sum.itu_no')) : '—', r ? (r.itu.passes ? 'ok' : 'warn') : 'idle');
    const n1 = primary && primary.nulls ? primary.nulls[0] : null;
    setChip('sum-sbir', n1 != null ? `${n1} Hz` : '—', 'idle');
    const warns = evaluation.alerts.filter((a) => a.severity === 'warning').length;
    setChip('sum-alerts', evaluation.alerts.length ? (warns ? tr(warns > 1 ? 'sum.alerts_warn_many' : 'sum.alerts_warn_one', { n: evaluation.alerts.length, w: warns }) : String(evaluation.alerts.length)) : '0', warns ? 'warn' : (evaluation.alerts.length ? 'idle' : 'ok'));
  }

  function renderRoomQuality(evaluation) {
    const dash = '—';
    const r = evaluation.ratios;
    const num = (v, d = 2) => decStr(Number(v).toFixed(d));
    if (els.schroeder) els.schroeder.textContent = evaluation.schroederHz ? `${Math.round(evaluation.schroederHz)} Hz` : dash;
    if (els.modalBw) els.modalBw.textContent = evaluation.modalBandwidthHz ? `${num(evaluation.modalBandwidthHz, 1)} Hz` : dash;
    if (els.ratioItu) els.ratioItu.textContent = r ? (r.itu.passes ? tr('q.pass') : tr('q.fail')) : dash;
    if (els.ratioNearest) {
      els.ratioNearest.textContent = r
        ? (r.nearest.distance <= 0.15 ? r.nearest.name : tr('q.none_close'))
        : dash;
    }
    if (els.bonello) els.bonello.textContent = evaluation.bonello ? (evaluation.bonello.passes ? tr('q.pass') : tr('q.fail')) : dash;
    if (els.ratioNote) {
      if (!r) {
        els.ratioNote.textContent = evaluation.plan ? tr('pr.ratio_na') : tr('q.need_dims');
      } else {
        const n = r.normalized;
        const bits = [tr('q.ratio', { a: num(n[1]), b: num(n[2]) })];
        if (r.nearest.distance <= 0.15) bits.push(tr('q.similar', { name: r.nearest.name, src: r.nearest.source, ratio: r.nearest.ratio.map((v) => num(v)).join(' : ') }));
        bits.push(tr('q.itu_lhwh', { lh: num(r.itu.lh), wh: num(r.itu.wh) }));
        if (evaluation.schroederHz) bits.push(tr('q.modal_rules'));
        els.ratioNote.textContent = bits.join(' ');
      }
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
        : (g.subActive ? tr('res.sub_load') : tr('res.off'));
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
          els.targetStatus.textContent = tr('res.target_vs_sabine', { t: formatNum(targetVal, 2), sign, d: formatNum(diff, 2) });
        } else {
          els.targetStatus.textContent = '—';
        }
      }

      if (els.rt60Note) {
        els.rt60Note.textContent = tr('res.rt60_note', { a: summary.meanAlpha.toFixed(3), area: formatNum(areaDisplay, 1), u: areaUnit });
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
        els.rt60Note.textContent = tr('res.rt60_need');
      }
    }

    renderRoomQuality(evaluation);
    renderSummaryBar(evaluation, summary, primary);

    if (els.modes) {
      if (!evaluation.modes.length) {
        els.modes.innerHTML = `<div class="muted">${tr('res.modes_need')}</div>`;
      } else {
        els.modes.innerHTML = evaluation.modes
          .slice(0, 15)
          .map(
            (m) => `
            <div class="mode-item">
              <strong>${m.freqHz} Hz</strong> — ${tr('res.mode_item', { label: m.label })} <span class="muted">(${tr('res.type_' + m.type)})</span>
            </div>
          `
          )
          .join('');
      }
    }

    if (els.alerts) {
      if (!evaluation.alerts.length) {
        els.alerts.innerHTML = `<div class="muted">${tr('res.no_alerts')}</div>`;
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
    renderCombinedCurve(g, evaluation.tempC, evaluation.modes, evaluation);
    scheduleDiagnosis(g, evaluation);
    renderSbirModal(g, evaluation.tempC);
    renderRt60Bands(evaluation, summary, unit);
  }


  // ---------------------------------------------------------------------------------------
  // RT60 por frecuencia (bandas de octava)
  // ---------------------------------------------------------------------------------------
  const RTB_TOL = 0.2; // tolerancia ±20 % alrededor del objetivo (constante documentada)
  const RTB_GROUPS = [
    { key: 'walls', label: 'rtb.walls', matEl: () => els.wallsMat },
    { key: 'ceil', label: 'rtb.ceiling', matEl: () => els.ceilMat },
    { key: 'floor', label: 'rtb.floor', matEl: () => els.floorMat }
  ];
  let rtbAlphaTableKey = '';
  let rtbLast = null;

  function rtbTypicalBands(matId) {
    const W = window.WavingRoom;
    const m = W && W.MATERIAL_BANDS && W.MATERIAL_BANDS[matId];
    const base = getMaterialById(matId).alpha;
    return m ? m.bands.slice() : Array(6).fill(base);
  }

  function rtbLoadOverride() {
    try {
      const room = (bridge.loadState().room) || {};
      return room.alphaOverride && typeof room.alphaOverride === 'object' ? room.alphaOverride : {};
    } catch (e) {
      return {};
    }
  }

  /** α por banda de un grupo: la edición del usuario si corresponde al material elegido, o los valores típicos. */
  function rtbBandsFor(groupKey, matId, override) {
    const ov = override[groupKey];
    if (ov && ov.mat === matId && Array.isArray(ov.a) && ov.a.length === 6 && ov.a.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) {
      return ov.a.slice();
    }
    return rtbTypicalBands(matId);
  }

  function rtbFmt(v, d = 2) {
    return Number.isFinite(v) ? decStr(v.toFixed(d)) : '—';
  }

  function renderRt60Bands(evaluation, summary, unit) {
    const W = window.WavingRoom;
    const canvas = document.getElementById('rt60BandsCanvas');
    if (!W || !W.rt60ByBand || !canvas) return;

    const tbody = document.getElementById('out-rtb-body');
    const note = document.getElementById('out-rtb-note');
    const legendTarget = document.getElementById('rtb-legend-target');
    const targetSec = parseOptionalNumber(els.targetRt);
    const tolPct = Math.round(RTB_TOL * 100);
    if (legendTarget) legendTarget.textContent = tr('rtb.legend_target', { tol: tolPct });

    rtbLast = null;
    if (!summary.hasGeometry || !evaluation.rt60) {
      if (tbody) tbody.innerHTML = '';
      if (note) note.textContent = tr('rtb.note_enter');
      trtRenderList(unit, trtLoad());
      rtbDrawChart(canvas, null);
      rtbBuildAlphaTable(summary, true);
      return;
    }

    const override = rtbLoadOverride();
    const L = toMeters(parseOptionalNumber(els.length), unit);
    const Wd = toMeters(parseOptionalNumber(els.width), unit);
    const H = toMeters(parseOptionalNumber(els.height), unit);
    const plan = engine.currentPlan ? engine.currentPlan(H) : null;
    const volumeM3 = plan ? plan.geometry.volumeM3 : L * Wd * H;
    const areas = plan
      ? { walls: plan.geometry.wallAreaM2, ceil: plan.geometry.areaM2, floor: plan.geometry.areaM2 }
      : { walls: 2 * (L + Wd) * H, ceil: L * Wd, floor: L * Wd };
    const surfaces = RTB_GROUPS.map((g) => ({
      key: g.key,
      areaM2: areas[g.key],
      alphas: rtbBandsFor(g.key, g.matEl() ? g.matEl().value : 'drywall', override)
    }));

    const rows = W.rt60ByBand({ volumeM3, surfaces, tempC: evaluation.tempC, rhPercent: 50, includeAir: true });
    const schroeder = evaluation.schroederHz || null;
    const areaFactor = unit === 'ft' ? 1 / (METERS_PER_FOOT * METERS_PER_FOOT) : 1;
    const areaUnit = unit === 'ft' ? 'ft²' : 'm²';
    const bandLabel = (f) => (f >= 1000 ? `${f / 1000}k` : String(f));

    const treatments = trtLoad();
    const treated = treatments.length ? W.applyTreatments(surfaces, treatments) : null;
    const afterRows = treated ? W.rt60ByBand({ volumeM3, surfaces: treated.surfaces, tempC: evaluation.tempC, rhPercent: 50, includeAir: true }) : null;
    trtRenderList(unit, treatments);
    trtUpdateFeedback(treated, rows, afterRows, unit);

    rows.forEach((r, i) => {
      r.afterSec = afterRows ? afterRows[i].sabineSec : null;
      r.modal = schroeder != null && r.freqHz < schroeder;
      r.deltaSec = targetSec ? r.sabineSec - targetSec : null;
      r.onTarget = targetSec ? Math.abs(r.sabineSec / targetSec - 1) <= RTB_TOL : false;
      r.absToAdjust = targetSec ? W.absorptionToReachTarget(volumeM3, targetSec, r.totalSabins) : null;
    });
    rtbLast = { rows, targetSec, schroeder, hasAfter: !!afterRows };
    const legAfter = document.getElementById('rtb-legend-after');
    if (legAfter) legAfter.hidden = !afterRows;

    if (tbody) {
      tbody.innerHTML = rows.map((r) => {
        let deltaTxt = '—';
        let absTxt = '—';
        let cls = '';
        let afterTxt = '—';
        let afterCls = '';
        if (r.afterSec != null) {
          afterTxt = rtbFmt(r.afterSec, 2);
          if (targetSec && Math.abs(r.afterSec / targetSec - 1) <= RTB_TOL) afterCls = 'ok';
        }
        if (targetSec) {
          deltaTxt = `${r.deltaSec > 0 ? '+' : ''}${rtbFmt(r.deltaSec, 2)} s`;
          if (r.onTarget) {
            absTxt = tr('rtb.ok');
            cls = 'ok';
          } else if (r.absToAdjust > 0) {
            absTxt = tr('rtb.add', { v: rtbFmt(r.absToAdjust * areaFactor, 1) });
            cls = 'add';
          } else {
            absTxt = tr('rtb.remove', { v: rtbFmt(-r.absToAdjust * areaFactor, 1) });
            cls = 'remove';
          }
        }
        return `<tr class="${r.modal ? 'is-modal' : ''}"><td>${bandLabel(r.freqHz)} Hz</td><td>${rtbFmt(r.alphaMean, 2)}</td><td>${rtbFmt(r.sabineSec, 2)}</td><td>${rtbFmt(r.eyringSec, 2)}</td><td class="${afterCls}">${afterTxt}</td><td>${deltaTxt}</td><td class="${cls}">${absTxt}</td></tr>`;
      }).join('');
    }

    if (note) {
      const bits = [];
      if (schroeder != null && rows.some((r) => r.modal)) bits.push(tr('rtb.note_modal', { f: Math.round(schroeder) }));
      bits.push(tr('rtb.note_air', { t: decStr(String(Math.round(evaluation.tempC * 10) / 10)) }));
      bits.push(tr('rtb.unit_note', { u: areaUnit }));
      note.textContent = bits.join(' ');
    }

    rtbDrawChart(canvas, rtbLast);
    rtbBuildAlphaTable(summary, false);
  }

  function rtbDrawChart(canvas, data) {
    const prep = prepareHiDpiCanvas(canvas);
    if (!prep) return;
    const { ctx, w, h } = prep;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0, 0, w, h);

    const padL = 44, padR = 14, padT = 14, padB = 30;
    const plotW = w - padL - padR, plotH = h - padT - padB;
    const fMin = 125 / Math.SQRT2, fMax = 4000 * Math.SQRT2;
    const xOf = (f) => padL + (Math.log(f / fMin) / Math.log(fMax / fMin)) * plotW;

    let yMax = 1;
    if (data) {
      const vals = data.rows.flatMap((r) => [r.sabineSec, r.eyringSec].concat(r.afterSec != null ? [r.afterSec] : []));
      if (data.targetSec) vals.push(data.targetSec * (1 + RTB_TOL));
      yMax = Math.max(...vals) * 1.15;
    }
    const step = yMax > 4 ? 1 : yMax > 2 ? 0.5 : yMax > 1 ? 0.25 : 0.1;
    yMax = Math.ceil(yMax / step) * step;
    const yOf = (v) => padT + plotH - (v / yMax) * plotH;

    // rejilla y ejes
    ctx.font = '11px system-ui, sans-serif';
    ctx.strokeStyle = 'rgba(148,163,184,0.18)';
    ctx.fillStyle = '#94a3b8';
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    for (let v = 0; v <= yMax + 1e-9; v += step) {
      const y = Math.round(yOf(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(w - padR, y); ctx.stroke();
      ctx.fillText(decStr(v.toFixed(step < 0.25 ? 2 : 1)), padL - 6, y + 4);
    }
    ctx.textAlign = 'center';
    [125, 250, 500, 1000, 2000, 4000].forEach((f) => {
      const x = Math.round(xOf(f)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + plotH); ctx.stroke();
      ctx.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x, h - padB + 15);
    });
    ctx.save();
    ctx.translate(11, padT + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.fillText(tr('rtb.axis_y'), 0, 0);
    ctx.restore();

    if (!data) return;

    // región modal (por debajo de Schroeder)
    if (data.schroeder && data.schroeder > fMin) {
      const xs = Math.min(xOf(Math.min(data.schroeder, fMax)), padL + plotW);
      ctx.fillStyle = 'rgba(148,163,184,0.16)';
      ctx.fillRect(padL, padT, xs - padL, plotH);
      ctx.strokeStyle = 'rgba(148,163,184,0.7)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(xs, padT); ctx.lineTo(xs, padT + plotH); ctx.stroke();
      ctx.setLineDash([]);
    }

    // banda de tolerancia y línea del objetivo
    if (data.targetSec) {
      const yTop = yOf(data.targetSec * (1 + RTB_TOL)), yBot = yOf(data.targetSec * (1 - RTB_TOL));
      ctx.fillStyle = 'rgba(250,204,21,0.14)';
      ctx.fillRect(padL, yTop, plotW, yBot - yTop);
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(padL, yOf(data.targetSec)); ctx.lineTo(w - padR, yOf(data.targetSec)); ctx.stroke();
      ctx.setLineDash([]);
    }

    const drawLine = (key, color) => {
      ctx.strokeStyle = color;
      ctx.fillStyle = color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      data.rows.forEach((r, i) => {
        const x = xOf(r.freqHz), y = yOf(r[key]);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      });
      ctx.stroke();
      data.rows.forEach((r) => {
        ctx.beginPath(); ctx.arc(xOf(r.freqHz), yOf(r[key]), 3.2, 0, Math.PI * 2); ctx.fill();
      });
    };
    drawLine('eyringSec', '#34d399');
    drawLine('sabineSec', '#38bdf8');
    if (data.hasAfter) {
      ctx.setLineDash([7, 4]);
      drawLine('afterSec', '#fb923c');
      ctx.setLineDash([]);
    }
  }

  /** Tabla editable de α por banda (3 superficies × 6 bandas). Se reconstruye solo si cambian materiales, idioma o geometría. */
  function rtbBuildAlphaTable(summary, empty) {
    const body = document.getElementById('rtb-alpha-body');
    if (!body) return;
    const mats = RTB_GROUPS.map((g) => (g.matEl() ? g.matEl().value : '')).join('|');
    const lang = I18N ? I18N.getLang() : 'en';
    const override = rtbLoadOverride();
    const key = `${mats}|${lang}|${JSON.stringify(override)}`;
    if (key === rtbAlphaTableKey) return;
    rtbAlphaTableKey = key;

    body.innerHTML = RTB_GROUPS.map((g) => {
      const matId = g.matEl() ? g.matEl().value : 'drywall';
      const bands = rtbBandsFor(g.key, matId, override);
      const custom = !!(override[g.key] && override[g.key].mat === matId);
      const matName = tr('mat.' + matId);
      return `<tr><td>${tr(g.label)} · <span class="muted">${matName}${custom ? ' · ' + tr('rtb.custom') : ''}</span></td>${bands.map((a, i) => `<td><input type="number" inputmode="decimal" min="0" max="1" step="0.01" class="${custom ? 'is-custom' : ''}" data-rtb-group="${g.key}" data-rtb-band="${i}" value="${a}"></td>`).join('')}</tr>`;
    }).join('');
  }


  // ---------------------------------------------------------------------------------------
  // Simulador de tratamiento (RT60 antes/después)
  // ---------------------------------------------------------------------------------------
  const TRT_MATS = ['foam_50', 'bass_100', 'act_ceil', 'carpet', 'wood'];
  const TRT_GROUPS = ['walls', 'ceil', 'floor', 'free'];
  const TRT_MAX = 12;
  let trtListSig = '';

  function trtLoad() {
    try {
      const room = bridge.loadState().room || {};
      const list = Array.isArray(room.treatments) ? room.treatments : [];
      return list
        .filter((t) => t && TRT_GROUPS.includes(t.group) && TRT_MATS.includes(t.mat) && Number(t.areaM2) > 0)
        .slice(0, TRT_MAX)
        .map((t) => ({ group: t.group, mat: t.mat, areaM2: Number(t.areaM2) }));
    } catch (e) {
      return [];
    }
  }

  function trtSave(list) {
    bridge.updateSection('room', { treatments: list });
  }

  function trtAreaFactor(unit) {
    return unit === 'ft' ? 1 / (METERS_PER_FOOT * METERS_PER_FOOT) : 1;
  }

  function trtGroupLabel(g) {
    return g === 'free' ? tr('trt.free') : tr(g === 'walls' ? 'rtb.walls' : g === 'ceil' ? 'rtb.ceiling' : 'rtb.floor');
  }

  /** Reconstruye las filas solo si cambia su estructura (no al tipear el área), para no perder clics en "Quitar". */
  function trtRenderList(unit, list) {
    const box = document.getElementById('trt-list');
    if (!box) return;
    const lang = I18N ? I18N.getLang() : 'en';
    const sig = `${lang}|${unit}|${JSON.stringify(list.map((t) => [t.group, t.mat]))}`;
    if (sig === trtListSig) return;
    trtListSig = sig;
    const f = trtAreaFactor(unit);
    const u = unit === 'ft' ? 'ft²' : 'm²';
    if (!list.length) {
      box.innerHTML = `<p class="muted" style="margin:0 0 0.5rem;">${tr('trt.empty')}</p>`;
      return;
    }
    box.innerHTML = list.map((t, i) => `
      <div class="trt-row" data-trt="${i}">
        <label>${tr('trt.where')}<select data-trt-field="group">${TRT_GROUPS.map((g) => `<option value="${g}" ${g === t.group ? 'selected' : ''}>${trtGroupLabel(g)}</option>`).join('')}</select></label>
        <label>${tr('trt.material')}<select data-trt-field="mat">${TRT_MATS.map((m) => `<option value="${m}" ${m === t.mat ? 'selected' : ''}>${tr('mat.' + m)}</option>`).join('')}</select></label>
        <label>${tr('trt.area', { u })}<input type="number" inputmode="decimal" min="0" step="0.5" data-trt-field="area" value="${Number((t.areaM2 * f).toFixed(2))}"></label>
        <button type="button" data-trt-remove="${i}">${tr('trt.remove')}</button>
        <div class="trt-warn" data-trt-warn="${i}" hidden></div>
      </div>`).join('');
  }

  function trtUpdateFeedback(treated, rows, afterRows, unit) {
    const summary = document.getElementById('trt-summary');
    document.querySelectorAll('[data-trt-warn]').forEach((el) => { el.hidden = true; });
    if (!treated || !afterRows) {
      if (summary) summary.textContent = '';
      return;
    }
    const f = trtAreaFactor(unit);
    const u = unit === 'ft' ? 'ft²' : 'm²';
    let total = 0;
    treated.applied.forEach((a) => {
      total += a.appliedM2;
      if (a.appliedM2 < a.requestedM2 - 1e-9) {
        const w = document.querySelector(`[data-trt-warn="${a.index}"]`);
        if (w) {
          w.textContent = tr('trt.capped', { v: rtbFmt(a.appliedM2 * f, 1), u });
          w.hidden = false;
        }
      }
    });
    const mid = (arr) => (arr[2].sabineSec + arr[3].sabineSec) / 2;
    if (summary) {
      summary.textContent = tr('trt.summary', { a: rtbFmt(total * f, 1), u, b: rtbFmt(mid(rows), 2), c: rtbFmt(mid(afterRows), 2) });
    }
  }

  function bindTreatments() {
    const box = document.getElementById('trt-list');
    const add = document.getElementById('btn-trt-add');
    const reset = document.getElementById('btn-trt-reset');
    if (add) {
      add.addEventListener('click', () => {
        const list = trtLoad();
        if (list.length >= TRT_MAX) return;
        list.push({ group: 'walls', mat: 'foam_50', areaM2: 5 });
        trtSave(list);
        evaluateCurrent();
      });
    }
    if (reset) {
      reset.addEventListener('click', () => {
        trtSave([]);
        evaluateCurrent();
      });
    }
    if (!box) return;
    box.addEventListener('change', (ev) => {
      const row = ev.target.closest('[data-trt]');
      const field = ev.target.getAttribute('data-trt-field');
      if (!row || !field) return;
      const list = trtLoad();
      const i = Number(row.getAttribute('data-trt'));
      if (!list[i]) return;
      if (field === 'area') {
        const unit = els.unit && els.unit.value === 'ft' ? 'ft' : 'm';
        const v = Number(String(ev.target.value).replace(',', '.'));
        if (!Number.isFinite(v) || v <= 0) {
          ev.target.value = Number((list[i].areaM2 * trtAreaFactor(unit)).toFixed(2));
          return;
        }
        list[i].areaM2 = v / trtAreaFactor(unit);
      } else {
        list[i][field] = ev.target.value;
      }
      trtSave(list);
      evaluateCurrent();
    });
    box.addEventListener('click', (ev) => {
      const btn = ev.target.closest('[data-trt-remove]');
      if (!btn) return;
      const list = trtLoad();
      list.splice(Number(btn.getAttribute('data-trt-remove')), 1);
      trtSave(list);
      evaluateCurrent();
    });
  }

  function bindRt60Bands() {
    const body = document.getElementById('rtb-alpha-body');
    if (body) {
      body.addEventListener('change', (ev) => {
        const input = ev.target.closest('input[data-rtb-group]');
        if (!input) return;
        const group = RTB_GROUPS.find((g) => g.key === input.getAttribute('data-rtb-group'));
        if (!group) return;
        const matId = group.matEl() ? group.matEl().value : 'drywall';
        const override = rtbLoadOverride();
        const next = rtbBandsFor(group.key, matId, override);
        const band = Number(input.getAttribute('data-rtb-band'));
        const val = Number(String(input.value).replace(',', '.'));
        if (!Number.isFinite(val)) { input.value = next[band]; return; }
        next[band] = Math.min(1, Math.max(0, val));
        const updated = Object.assign({}, override, { [group.key]: { mat: matId, a: next } });
        bridge.updateSection('room', { alphaOverride: updated });
        evaluateCurrent();
      });
    }
    const reset = document.getElementById('btn-rtb-reset');
    if (reset) {
      reset.addEventListener('click', () => {
        bridge.updateSection('room', { alphaOverride: {} });
        evaluateCurrent();
      });
    }
    let t = null;
    window.addEventListener('resize', () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const c = document.getElementById('rt60BandsCanvas');
        if (c) rtbDrawChart(c, rtbLast);
      }, 120);
    });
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
      renderCombinedCurve(getRoomGeometry(unit), tempC, evalNow.modes, evalNow);
    };

    // ---- Zoom (rueda), desplazamiento (arrastrar) y reinicio (doble clic) de la curva ----
    const redrawCurve = () => { if (lastCurveArgs) renderCombinedCurve.apply(null, lastCurveArgs); };
    document.addEventListener('waving:poly-solved', redrawCurve);
    // la forma cambió: redibujar las vistas en planta (y avisar al 3D) sin rehacer todo a cada movimiento del mouse
    let planTimer = 0;
    document.addEventListener('waving:poly-shape', () => {
      clearTimeout(planTimer);
      planTimer = setTimeout(() => evaluateCurrent(), 90);
    });
    // al terminar el solver ya hay modos propios de la planta para las listas, los agrupamientos y las alertas
    let evalTimer = 0;
    document.addEventListener('waving:poly-solved', () => {
      clearTimeout(evalTimer);
      evalTimer = setTimeout(() => evaluateCurrent(), 60);
    });
    let curveRaf = 0;
    const scheduleCurve = () => {
      if (curveRaf) return;
      curveRaf = requestAnimationFrame(() => { curveRaf = 0; redrawCurve(); });
    };
    const LOG_MIN = Math.log(CURVE_F_MIN);
    const LOG_MAX = Math.log(CURVE_F_MAX);
    const setCurveLogRange = (lo, span) => {
      const sp = Math.min(LOG_MAX - LOG_MIN, Math.max(Math.log(1.04), span));
      const a = Math.min(LOG_MAX - sp, Math.max(LOG_MIN, lo));
      curveView = { min: Math.exp(a), max: Math.exp(a + sp) };
    };
    const resetCurveZoom = () => { curveView = { min: CURVE_F_MIN, max: CURVE_F_MAX }; redrawCurve(); };
    const curveCv = els.curveCanvas;
    if (curveCv) {
      curveCv.style.cursor = 'zoom-in';
      curveCv.addEventListener('wheel', (e) => {
        e.preventDefault();
        const rect = curveCv.getBoundingClientRect();
        const plotW = Math.max(60, rect.width - CURVE_PAD_L - CURVE_PAD_R);
        const t = Math.min(1, Math.max(0, (e.clientX - rect.left - CURVE_PAD_L) / plotW));
        const lo = Math.log(curveView.min);
        const span = Math.log(curveView.max) - lo;
        const focus = lo + t * span;
        const newSpan = span * (e.deltaY < 0 ? 0.8 : 1.25);
        setCurveLogRange(focus - t * Math.min(LOG_MAX - LOG_MIN, Math.max(Math.log(1.04), newSpan)), newSpan);
        scheduleCurve();
      }, { passive: false });
      let curvePan = null;
      curveCv.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        curvePan = { x: e.clientX, lo: Math.log(curveView.min), span: Math.log(curveView.max) - Math.log(curveView.min) };
        curveCv.style.cursor = 'grabbing';
        if (curveCv.setPointerCapture) curveCv.setPointerCapture(e.pointerId);
      });
      curveCv.addEventListener('pointermove', (e) => {
        if (!curvePan) return;
        const rect = curveCv.getBoundingClientRect();
        const plotW = Math.max(60, rect.width - CURVE_PAD_L - CURVE_PAD_R);
        setCurveLogRange(curvePan.lo - ((e.clientX - curvePan.x) / plotW) * curvePan.span, curvePan.span);
        scheduleCurve();
      });
      const endPan = () => { curvePan = null; curveCv.style.cursor = 'zoom-in'; };
      curveCv.addEventListener('pointerup', endPan);
      curveCv.addEventListener('pointercancel', endPan);
      curveCv.addEventListener('dblclick', resetCurveZoom);
    }
    const btnReset = document.getElementById('btn-curve-reset');
    if (btnReset) btnReset.addEventListener('click', resetCurveZoom);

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
        }, clearedSbir), { lengthUnit: els.unit && els.unit.value === 'ft' ? 'ft' : 'm', lengthKeys: LENGTH_KEYS });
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
    bindRt60Bands();
    bindTreatments();
    evaluateCurrent();

    // Al cambiar de idioma: reescribir las listas generadas por JS y volver a calcular los textos
    window.addEventListener('waving:langchange', () => {
      [els.wallsMat, els.ceilMat, els.floorMat].forEach((sel) => {
        if (!sel) return;
        const keep = sel.value;
        populateMaterialSelect(sel, keep);
      });
      evaluateCurrent();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initStation);
  } else {
    initStation();
  }
})(window, document);
