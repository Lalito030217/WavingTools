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

  const LENGTH_KEYS = [
    'length',
    'width',
    'height',
    'dFront',
    'dSide',
    'dFloorCeil',
    'listenDist',
    ...SBIR_LENGTH_KEYS
  ];

  let isSyncing = false;

  const els = {
    unit: document.getElementById('station-unit'),
    temp: document.getElementById('station-temp'),
    clearBtn: document.getElementById('btn-clear-room'),
    length: document.getElementById('inp-length'),
    width: document.getElementById('inp-width'),
    height: document.getElementById('inp-height'),
    alpha: document.getElementById('inp-alpha'),
    dFront: document.getElementById('inp-d-front'),
    dSide: document.getElementById('inp-d-side'),
    dFloorCeil: document.getElementById('inp-d-floor-ceil'),
    listenDist: document.getElementById('inp-listen-dist'),
    sbir: Object.fromEntries(
      Object.entries(SBIR_FIELD_MAP).map(([key, id]) => [key, document.getElementById(id)])
    ),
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

  function getMaterialAlpha(matId, fallback = 0.05) {
    const found = MATERIALS.find((m) => m.id === matId);
    return found ? found.alpha : fallback;
  }

  function populateMaterialSelect(selectEl, defaultId) {
    if (!selectEl) return;
    selectEl.innerHTML = MATERIALS.map(
      (m) => `<option value="${m.id}">${m.label}</option>`
    ).join('');
    selectEl.value = defaultId;
  }

  function computeRt60FromSurfaces({ lengthM, widthM, heightM, wallsMat, ceilMat, floorMat }) {
    if (!(lengthM > 0 && widthM > 0 && heightM > 0)) {
      return null;
    }

    const volumeM3 = lengthM * widthM * heightM;
    const areaFloorM2 = lengthM * widthM;
    const areaCeilM2 = lengthM * widthM;
    const areaWallsM2 = 2 * (lengthM + widthM) * heightM;
    const totalAreaM2 = areaWallsM2 + areaCeilM2 + areaFloorM2;

    const aWalls = getMaterialAlpha(wallsMat, 0.05);
    const aCeil = getMaterialAlpha(ceilMat, 0.25);
    const aFloor = getMaterialAlpha(floorMat, 0.10);

    const sabinsWalls = areaWallsM2 * aWalls;
    const sabinsCeil = areaCeilM2 * aCeil;
    const sabinsFloor = areaFloorM2 * aFloor;
    const totalSabins = sabinsWalls + sabinsCeil + sabinsFloor;

    const meanAlpha = totalAreaM2 > 0 ? totalSabins / totalAreaM2 : 0;
    const sabineSec = totalSabins > 0 ? (0.161 * volumeM3) / totalSabins : null;
    const eyringDenom = -totalAreaM2 * Math.log(Math.max(0.0001, 1 - Math.min(0.9999, meanAlpha)));
    const eyringSec = eyringDenom > 0 ? (0.161 * volumeM3) / eyringDenom : null;

    return {
      volumeM3,
      totalAreaM2,
      areaWallsM2,
      areaCeilM2,
      areaFloorM2,
      aWalls,
      aCeil,
      aFloor,
      totalSabins,
      meanAlpha,
      sabineSec,
      eyringSec
    };
  }
    elevCanvas: document.getElementById('room-elev-canvas')
    planCanvas: document.getElementById('room-plan-canvas'),
    planMetrics: document.getElementById('out-plan-metrics'),
    speed: document.getElementById('out-speed'),
    volume: document.getElementById('out-volume'),
    sabine: document.getElementById('out-sabine'),
    eyring: document.getElementById('out-eyring'),
    rt60Note: document.getElementById('out-rt60-note'),
    alerts: document.getElementById('out-alerts'),
    modes: document.getElementById('out-modes'),
    sbirOut: document.getElementById('out-sbir')
  };

  function formatNum(val, decimals = 2) {
    if (val === null || val === undefined || val === '' || Number.isNaN(Number(val))) return '';
    return Number(val).toFixed(decimals).replace(/\.?0+$/, '');
  }

  function setUnitLabels(unit) {
    document.querySelectorAll('.unit-label').forEach((span) => {
      span.textContent = unit;
    });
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

  function hydrateFromBridge() {
    const { meta, section } = bridge.getNormalizedSection('room', LENGTH_KEYS);
    const unit = meta.unit || 'm';

    if (els.unit) els.unit.value = unit;
    if (els.temp) els.temp.value = meta.tempC ?? 20;
    setUnitLabels(unit);

    if (els.length) els.length.value = formatNum(section.length, 2);
    if (els.width) els.width.value = formatNum(section.width, 2);
    if (els.height) els.height.value = formatNum(section.height, 2);
    if (els.alpha) els.alpha.value = section.meanAlpha != null ? formatNum(section.meanAlpha, 2) : '';
    if (els.dFront) els.dFront.value = formatNum(section.dFront, 2);
    if (els.dSide) els.dSide.value = formatNum(section.dSide, 2);
    if (els.dFloorCeil) els.dFloorCeil.value = formatNum(section.dFloorCeil, 2);
    if (els.listenDist) els.listenDist.value = formatNum(section.listenDist, 2);

    hydrateSbirFields(section);
  }

  function parseOptionalNumber(inputEl) {
    if (!inputEl) return null;
    const raw = String(inputEl.value ?? '').trim().replace(',', '.');
    if (raw === '') return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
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

  function persistInputsToBridge() {
    const unit = els.unit && els.unit.value === 'ft' ? 'ft' : 'm';
    const tempVal = els.temp ? Number(els.temp.value) : 20;
    const tempC = Number.isFinite(tempVal) ? tempVal : 20;

    bridge.updateSection('meta', { unit, tempC });
    bridge.updateSection('room', {
      length: parseOptionalNumber(els.length),
      width: parseOptionalNumber(els.width),
      height: parseOptionalNumber(els.height),
      meanAlpha: parseOptionalNumber(els.alpha),
      dFront: parseOptionalNumber(els.dFront),
      dSide: parseOptionalNumber(els.dSide),
      dFloorCeil: parseOptionalNumber(els.dFloorCeil),
      listenDist: parseOptionalNumber(els.listenDist),
      ...collectSbirPatch()
    });
    bridge.includeInReport('room');
  }

  const dragState = {
    active: null // { view: 'plan' | 'elev', target: 'spk' | 'lis' | 'sub' }
  };

  function prepareHiDpiCanvas(canvas) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(280, Math.round(rect.width || canvas.clientWidth || 600));
    const cssH = Math.max(220, Math.round(rect.height || canvas.clientHeight || 360));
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

  function getRoomGeometry() {
    const { meta, section } = bridge.getNormalizedSection('room', LENGTH_KEYS);
    const unit = meta.unit || 'm';
    const numOrNull = (v) => {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    };

    const length = numOrNull(section.length);
    const width = numOrNull(section.width);
    const height = numOrNull(section.height);
    const spkX = numOrNull(section.spkX) ?? numOrNull(section.dFront);
    const spkY = numOrNull(section.spkY) ?? numOrNull(section.dSide);
    const spkZ = numOrNull(section.spkZ);
    const lisX = numOrNull(section.lisX);
    const lisY = numOrNull(section.lisY);
    const lisZ = numOrNull(section.lisZ);
    const deskHeight = numOrNull(section.deskHeight);
    const subActive = section.subMode === 'on';
    const subX = numOrNull(section.subX);
    const subY = numOrNull(section.subY);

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
      subY
    };
  }

  function getPlanLayout(geom, w, h) {
    const padX = 56;
    const padY = 42;
    const scale = Math.min((w - padX * 2) / geom.length, (h - padY * 2) / geom.width);
    const roomPxW = geom.length * scale;
    const roomPxH = geom.width * scale;
    const originX = (w - roomPxW) / 2;
    const originY = (h - roomPxH) / 2;

    // x = 0 (frente) a la izquierda, x = L (fondo) a la derecha; y = 0 a y = Ly de arriba a abajo
    const toPx = (x, y) => ({
      px: originX + x * scale,
      py: originY + y * scale
    });
    const toWorld = (px, py) => ({
      x: Math.max(0, Math.min(geom.length, (px - originX) / scale)),
      y: Math.max(0, Math.min(geom.width, (py - originY) / scale))
    });

    return { originX, originY, roomPxW, roomPxH, scale, toPx, toWorld };
  }

  function getElevLayout(geom, w, h) {
    const padX = 56;
    const padY = 42;
    const scale = Math.min((w - padX * 2) / geom.length, (h - padY * 2) / geom.height);
    const roomPxW = geom.length * scale;
    const roomPxH = geom.height * scale;
    const originX = (w - roomPxW) / 2;
    const floorPxY = (h - roomPxH) / 2 + roomPxH; // y = 0 es el piso, y = h es el techo hacia arriba

    const toPx = (x, z) => ({
      px: originX + x * scale,
      py: floorPxY - z * scale
    });
    const toWorld = (px, py) => ({
      x: Math.max(0, Math.min(geom.length, (px - originX) / scale)),
      z: Math.max(0, Math.min(geom.height, (floorPxY - py) / scale))
    });

    return { originX, floorPxY, roomPxW, roomPxH, scale, toPx, toWorld };
  }

  function renderPlanMetrics(geom) {
    if (!els.planMetrics) return;
    const { unit, length, width, height, spkX, spkY, spkZ, lisX, lisY, lisZ, deskHeight } = geom;
    const hasRoom = Number.isFinite(length) && length > 0 && Number.isFinite(width) && width > 0;

    if (!hasRoom) {
      els.planMetrics.innerHTML = `
        <div class="plan-metric-box"><span class="muted">Simetría monitores (L/R)</span><strong>Completá Lx y Ly</strong></div>
        <div class="plan-metric-box"><span class="muted">Simetría escucha (eje central)</span><strong>—</strong></div>
        <div class="plan-metric-box"><span class="muted">Alturas (Woofer / Oído / Desk)</span><strong>—</strong></div>
        <div class="plan-metric-box"><span class="muted">Triángulo estéreo</span><strong>—</strong></div>
      `;
      return;
    }

    const centerY = width / 2;
    let spkSymText = 'Sin datos de monitor';
    if (Number.isFinite(spkY)) {
      const rightY = width - spkY;
      const diffLR = Math.abs(rightY - spkY);
      spkSymText =
        diffLR < 0.02
          ? `Simétrico (Δ ${formatNum(diffLR, 2)} ${unit})`
          : `Asimetría L/R: ${formatNum(diffLR, 2)} ${unit}`;
    }

    let lisSymText = 'Sin datos de escucha';
    if (Number.isFinite(lisY)) {
      const devCenter = lisY - centerY;
      const side = Math.abs(devCenter) < 0.02 ? 'Centrado' : devCenter < 0 ? 'Cargado Izq.' : 'Cargado Der.';
      lisSymText = `${side} (${formatNum(Math.abs(devCenter), 2)} ${unit})`;
    }

    const hParts = [];
    if (Number.isFinite(spkZ)) hParts.push(`Spk: ${formatNum(spkZ, 2)}`);
    if (Number.isFinite(lisZ)) hParts.push(`Oído: ${formatNum(lisZ, 2)}`);
    if (Number.isFinite(deskHeight)) hParts.push(`Desk: ${formatNum(deskHeight, 2)}`);
    if (Number.isFinite(height)) hParts.push(`Techo: ${formatNum(height, 2)}`);
    const heightsText = hParts.length ? `${hParts.join(' · ')} ${unit}` : '—';

    let triText = '—';
    if (Number.isFinite(spkX) && Number.isFinite(spkY) && Number.isFinite(lisX) && Number.isFinite(lisY)) {
      const dL = Math.hypot(lisX - spkX, lisY - spkY);
      const dR = Math.hypot(lisX - spkX, lisY - (width - spkY));
      const base = Math.abs(width - 2 * spkY);
      triText = `L: ${formatNum(dL, 2)} · R: ${formatNum(dR, 2)} · Base: ${formatNum(base, 2)} ${unit}`;
    }

    els.planMetrics.innerHTML = `
      <div class="plan-metric-box"><span class="muted">Simetría monitores (L/R)</span><strong>${spkSymText}</strong></div>
      <div class="plan-metric-box"><span class="muted">Simetría escucha (eje central)</span><strong>${lisSymText}</strong></div>
      <div class="plan-metric-box"><span class="muted">Alturas (Woofer / Oído / Desk)</span><strong>${heightsText}</strong></div>
      <div class="plan-metric-box"><span class="muted">Triángulo estéreo</span><strong>${triText}</strong></div>
    `;
  }

  function renderRoomPlan() {
    const geom = getRoomGeometry();
    renderPlanMetrics(geom);

    // 1) PLANTA 2D (x = 0 frente -> x = L fondo)
    const planSetup = prepareHiDpiCanvas(els.planCanvas);
    if (planSetup) {
      const { ctx, w, h } = planSetup;
      ctx.clearRect(0, 0, w, h);

      if (!(geom.length > 0 && geom.width > 0)) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Completá Largo (Lx) y Ancho (Ly) para ver la planta 2D.', w / 2, h / 2);
      } else {
        const lay = getPlanLayout(geom, w, h);
        const centerY = lay.originY + (geom.width / 2) * lay.scale;

        // Eje central
        ctx.save();
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.beginPath();
        ctx.moveTo(lay.originX, centerY);
        ctx.lineTo(lay.originX + lay.roomPxW, centerY);
        ctx.stroke();
        ctx.restore();

        // Sala
        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(lay.originX, lay.originY, lay.roomPxW, lay.roomPxH);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`Frente x = 0`, lay.originX + lay.roomPxW / 2, lay.originY - 10);
        ctx.fillText(`Fondo x = ${formatNum(geom.length, 2)} ${geom.unit}`, lay.originX + lay.roomPxW / 2, lay.originY + lay.roomPxH + 16);

        const hasSpk = Number.isFinite(geom.spkX) && Number.isFinite(geom.spkY);
        const hasLis = Number.isFinite(geom.lisX) && Number.isFinite(geom.lisY);
        const ptL = hasSpk ? lay.toPx(geom.spkX, geom.spkY) : null;
        const ptR = hasSpk ? lay.toPx(geom.spkX, geom.width - geom.spkY) : null;
        const ptLis = hasLis ? lay.toPx(geom.lisX, geom.lisY) : null;

        if (ptL && ptR && ptLis) {
          ctx.save();
          ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
          ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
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

        if (geom.subActive && Number.isFinite(geom.subX) && Number.isFinite(geom.subY)) {
          const ptSub = lay.toPx(geom.subX, geom.subY);
          ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 2;
          ctx.fillRect(ptSub.px - 7, ptSub.py - 7, 14, 14);
          ctx.strokeRect(ptSub.px - 7, ptSub.py - 7, 14, 14);
          ctx.fillStyle = '#fbbf24';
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

        if (ptLis) {
          ctx.beginPath();
          ctx.arc(ptLis.px, ptLis.py, 7, 0, Math.PI * 2);
          ctx.fillStyle = '#22c55e';
          ctx.fill();
          ctx.strokeStyle = '#052e16';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = '#bbf7d0';
          ctx.font = '700 10px system-ui, sans-serif';
          ctx.fillText('OÍDO', ptLis.px, ptLis.py + 18);
        }
      }
    }

    // 2) ELEVACIÓN 2D (piso y = 0 -> techo y = h)
    const elevSetup = prepareHiDpiCanvas(els.elevCanvas);
    if (elevSetup) {
      const { ctx, w, h } = elevSetup;
      ctx.clearRect(0, 0, w, h);

      if (!(geom.length > 0 && geom.height > 0)) {
        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 13px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('Completá Largo (Lx) y Alto (Lz) para ver piso (y = 0) y techo (y = h).', w / 2, h / 2);
      } else {
        const lay = getElevLayout(geom, w, h);
        const topPxY = lay.floorPxY - lay.roomPxH;

        ctx.strokeStyle = '#cbd5e1';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(lay.originX, topPxY, lay.roomPxW, lay.roomPxH);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '600 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`Techo y = h (${formatNum(geom.height, 2)} ${geom.unit})`, lay.originX + lay.roomPxW / 2, topPxY - 10);
        ctx.fillText(`Piso y = 0 · Frente x = 0`, lay.originX + lay.roomPxW / 2, lay.floorPxY + 16);

        if (Number.isFinite(geom.deskHeight) && geom.deskHeight > 0 && geom.deskHeight < geom.height) {
          const deskPy = lay.floorPxY - geom.deskHeight * lay.scale;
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
          ctx.fillText(`Desk ${formatNum(geom.deskHeight, 2)}`, lay.originX + lay.roomPxW - 6, deskPy - 4);
          ctx.textAlign = 'center';
        }

        if (Number.isFinite(geom.spkX) && Number.isFinite(geom.spkZ)) {
          const ptSpk = lay.toPx(geom.spkX, geom.spkZ);
          ctx.beginPath();
          ctx.arc(ptSpk.px, ptSpk.py, 7, 0, Math.PI * 2);
          ctx.fillStyle = '#38bdf8';
          ctx.fill();
          ctx.strokeStyle = '#082f49';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = '#e0f2fe';
          ctx.font = '700 10px system-ui, sans-serif';
          ctx.fillText(`SPK (${formatNum(geom.spkZ, 2)})`, ptSpk.px, ptSpk.py - 11);
        }

        if (Number.isFinite(geom.lisX) && Number.isFinite(geom.lisZ)) {
          const ptLis = lay.toPx(geom.lisX, geom.lisZ);
          ctx.beginPath();
          ctx.arc(ptLis.px, ptLis.py, 7, 0, Math.PI * 2);
          ctx.fillStyle = '#22c55e';
          ctx.fill();
          ctx.strokeStyle = '#052e16';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.fillStyle = '#bbf7d0';
          ctx.font = '700 10px system-ui, sans-serif';
          ctx.fillText(`OÍDO (${formatNum(geom.lisZ, 2)})`, ptLis.px, ptLis.py + 18);
        }
      }
    }
  }

  function applyDraggedPoint(view, target, clientX, clientY) {
    const geom = getRoomGeometry();
    const canvas = view === 'plan' ? els.planCanvas : els.elevCanvas;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const roundStep = (v) => Number(Math.max(0, v).toFixed(2));

    if (view === 'plan' && geom.length > 0 && geom.width > 0) {
      const lay = getPlanLayout(geom, rect.width, rect.height);
      const wPos = lay.toWorld(px, py);
      const x = roundStep(wPos.x);
      const y = roundStep(wPos.y);

      if (target === 'spk') {
        if (els.sbir.spkX) els.sbir.spkX.value = x;
        if (els.sbir.spkY) els.sbir.spkY.value = y;
      } else if (target === 'lis') {
        if (els.sbir.lisX) els.sbir.lisX.value = x;
        if (els.sbir.lisY) els.sbir.lisY.value = y;
      } else if (target === 'sub') {
        if (els.sbir.subX) els.sbir.subX.value = x;
        if (els.sbir.subY) els.sbir.subY.value = y;
      }
      recalculateAndRender();
    }

    if (view === 'elev' && geom.length > 0 && geom.height > 0) {
      const lay = getElevLayout(geom, rect.width, rect.height);
      const wPos = lay.toWorld(px, py);
      const x = roundStep(wPos.x);
      const z = roundStep(wPos.z);

      if (target === 'spk') {
        if (els.sbir.spkX) els.sbir.spkX.value = x;
        if (els.sbir.spkZ) els.sbir.spkZ.value = z;
      } else if (target === 'lis') {
        if (els.sbir.lisX) els.sbir.lisX.value = x;
        if (els.sbir.lisZ) els.sbir.lisZ.value = z;
      }
      recalculateAndRender();
    }
  }

  function bindCanvasDrag(canvas, view) {
    if (!canvas) return;

    canvas.addEventListener('pointerdown', (e) => {
      const geom = getRoomGeometry();
      const rect = canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      const candidates = [];
      if (view === 'plan' && geom.length > 0 && geom.width > 0) {
        const lay = getPlanLayout(geom, rect.width, rect.height);
        if (Number.isFinite(geom.spkX) && Number.isFinite(geom.spkY)) {
          const p = lay.toPx(geom.spkX, geom.spkY);
          candidates.push({ target: 'spk', dist: Math.hypot(px - p.px, py - p.py) });
        }
        if (Number.isFinite(geom.lisX) && Number.isFinite(geom.lisY)) {
          const p = lay.toPx(geom.lisX, geom.lisY);
          candidates.push({ target: 'lis', dist: Math.hypot(px - p.px, py - p.py) });
        }
        if (geom.subActive && Number.isFinite(geom.subX) && Number.isFinite(geom.subY)) {
          const p = lay.toPx(geom.subX, geom.subY);
          candidates.push({ target: 'sub', dist: Math.hypot(px - p.px, py - p.py) });
        }
      } else if (view === 'elev' && geom.length > 0 && geom.height > 0) {
        const lay = getElevLayout(geom, rect.width, rect.height);
        if (Number.isFinite(geom.spkX) && Number.isFinite(geom.spkZ)) {
          const p = lay.toPx(geom.spkX, geom.spkZ);
          candidates.push({ target: 'spk', dist: Math.hypot(px - p.px, py - p.py) });
        }
        if (Number.isFinite(geom.lisX) && Number.isFinite(geom.lisZ)) {
          const p = lay.toPx(geom.lisX, geom.lisZ);
          candidates.push({ target: 'lis', dist: Math.hypot(px - p.px, py - p.py) });
        }
      }

      candidates.sort((a, b) => a.dist - b.dist);
      if (candidates[0] && candidates[0].dist <= 22) {
        dragState.active = { view, target: candidates[0].target };
        canvas.setPointerCapture(e.pointerId);
        applyDraggedPoint(view, candidates[0].target, e.clientX, e.clientY);
      }
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!dragState.active || dragState.active.view !== view) return;
      applyDraggedPoint(view, dragState.active.target, e.clientX, e.clientY);
    });

    const endDrag = () => {
      dragState.active = null;
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
  } 
    
  function renderResults(evaluation) {
    const unit = evaluation.unit;
    const speedUnit = unit === 'ft' ? 'ft/s' : 'm/s';
    const volUnit = unit === 'ft' ? 'ft³' : 'm³';

    if (els.speed) els.speed.textContent = `${evaluation.speedOfSound} ${speedUnit}`;

    if (evaluation.rt60) {
      const volDisplay =
        unit === 'ft'
          ? (evaluation.rt60.volumeM3 / 0.028316846592).toFixed(1)
          : evaluation.rt60.volumeM3;
      if (els.volume) els.volume.textContent = `${volDisplay} ${volUnit}`;
      if (els.sabine) els.sabine.textContent = evaluation.rt60.sabineSec != null ? `${evaluation.rt60.sabineSec} s` : '—';
      if (els.eyring) els.eyring.textContent = evaluation.rt60.eyringSec != null ? `${evaluation.rt60.eyringSec} s` : '—';
      if (els.rt60Note) {
        els.rt60Note.textContent =
          evaluation.rt60.meanAlpha != null
            ? `Coeficiente medio considerado: ᾱ = ${evaluation.rt60.meanAlpha}.`
            : 'Completá ᾱ para obtener los tiempos Sabine y Eyring.';
      }
    } else {
      if (els.volume) els.volume.textContent = '—';
      if (els.sabine) els.sabine.textContent = '—';
      if (els.eyring) els.eyring.textContent = '—';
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

    if (els.sbirOut) {
      if (!evaluation.boundaries.length) {
        els.sbirOut.innerHTML = '<div class="muted">Ingresá distancias a fronteras para ver cancelaciones y refuerzos.</div>';
      } else {
        els.sbirOut.innerHTML = evaluation.boundaries
          .map((b) => {
            const nullsText = b.nulls.length ? b.nulls.slice(0, 4).join(' Hz, ') + ' Hz' : '—';
            const peaksText = b.peaks.length ? b.peaks.slice(0, 4).join(' Hz, ') + ' Hz' : '—';
            return `
              <div class="sbir-item">
                <div><strong>${b.boundary}</strong> (retardo ${b.delayMs} ms)</div>
                <div class="muted">Valles (cancelación): ${nullsText}</div>
                <div class="muted">Picos (refuerzo): ${peaksText}</div>
              </div>
            `;
          })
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

    renderRoomPlan();
  }

  function recalculateAndRender() {
    if (isSyncing) return;
    persistInputsToBridge();
    const evaluation = engine.evaluateRoomStation();
    renderResults(evaluation);
  }

  function syncFromBridge() {
    if (isSyncing) return;
    isSyncing = true;
    try {
      hydrateFromBridge();
      renderResults(engine.evaluateRoomStation());
    } finally {
      isSyncing = false;
    }
  }

  function bindEvents() {
    bindCanvasDrag(els.planCanvas, 'plan');
    bindCanvasDrag(els.elevCanvas, 'elev');
    if (els.unit) {
      els.unit.addEventListener('change', () => {
        const nextUnit = els.unit.value === 'ft' ? 'ft' : 'm';
        bridge.setActiveUnit(nextUnit);
        syncFromBridge();
      });
    }

    const allInputs = [
      els.temp,
      els.length,
      els.width,
      els.height,
      els.alpha,
      els.dFront,
      els.dSide,
      els.dFloorCeil,
      els.listenDist,
      ...Object.values(els.sbir)
    ].filter(Boolean);

    allInputs.forEach((input) => {
      input.addEventListener('input', recalculateAndRender);
      input.addEventListener('change', recalculateAndRender);
    });

    if (els.clearBtn) {
      els.clearBtn.addEventListener('click', () => {
        const clearedSbir = Object.fromEntries(
          Object.keys(SBIR_FIELD_MAP).map((key) => [key, null])
        );

        bridge.updateSection('room', {
          length: null,
          width: null,
          height: null,
          meanAlpha: null,
          dFront: null,
          dSide: null,
          dFloorCeil: null,
          listenDist: null,
          ...clearedSbir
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

    window.addEventListener('resize', renderRoomPlan);
  }

  document.addEventListener('DOMContentLoaded', () => {
    hydrateFromBridge();
    bindEvents();
    renderResults(engine.evaluateRoomStation());
  });
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    hydrateFromBridge();
    bindEvents();
    renderResults(engine.evaluateRoomStation());
  }
})(window, document);
