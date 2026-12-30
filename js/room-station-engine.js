/**
 * WavingTools - Motor de cálculo y alertas: Estación de Acústica de Sala
 * Combina Modos Propios (ondas estacionarias), RT60 (Sabine y Eyring) y SBIR.
 * Depende de window.WavingBridge.
 */
(function (window) {
  'use strict';

  const core = window.WavingCore;
  if (!core) {
    throw new Error('WavingCore no está cargado: incluí js/core/acoustics-core.js antes de room-station-engine.js');
  }

  const physics = window.WavingRoom;
  if (!physics) {
    throw new Error('WavingRoom no está cargado: incluí js/core/room-acoustics.js antes de room-station-engine.js');
  }

  const I18N = window.WavingI18N;
  const tr = (key, vars) => (I18N ? I18N.tr(key, vars) : key);
  const boundaryName = (id) => (I18N && I18N.t('bnd.' + id) !== 'bnd.' + id ? I18N.t('bnd.' + id) : id);
  const pairName = (pair) => tr('pair.' + String(pair).replace('/', '_'));

  const METERS_PER_FOOT = core.METERS_PER_FOOT;
  const toMeters = (value, unit) => core.toMeters(value, unit);
  const fromMeters = (meters, unit) => core.fromMeters(meters, unit);

  /**
   * Planta personalizada vigente (Room Station, Pro) o null si la sala es un rectángulo.
   * Devuelve { polygon (m), geometry: volumen/superficie reales, modes: modos propios de la planta si ya están calculados }.
   */
  function currentPlan(heightM) {
    const PR = window.__polyRoom;
    const WPR = window.WavingPolyReflections;
    if (!PR || !PR.state || !WPR || PR.state.kind === 'rectangle' || !(heightM > 0)) return null;
    const poly = PR.state.invalid ? PR.state.lastValid : PR.state.poly;
    if (!Array.isArray(poly) || poly.length < 3) return null;
    const polygon = poly.map((v) => [v[0], v[1]]);
    const res = PR.state.result;
    const sameResult = res && res._polygon && Math.abs(res.heightM - heightM) < 1e-6 &&
      JSON.stringify(res._polygon) === JSON.stringify(polygon);
    const modes = sameResult
      ? res.modes.map((m, i) => ({
        freqHz: Number(m.freqHz.toFixed(1)), label: '#' + (i + 1), type: m.nz === 0 ? 'tangential' : 'oblique', nz: m.nz
      }))
      : [];
    return { polygon, geometry: WPR.planGeometry(polygon, heightM), modes };
  }

  function speedOfSound(tempC, unit = 'm') {
    const cMps = core.speedOfSound(tempC);
    return unit === 'ft' ? cMps / METERS_PER_FOOT : cMps;
  }

  /**
   * 1. Modos propios (ondas estacionarias) en sala rectangular rígida.
   * Devuelve modos ordenados por frecuencia hasta maxFreqHz (default 300 Hz).
   */
  function computeRoomModes(lengthM, widthM, heightM, cMps, maxFreqHz = 300) {
    return physics.roomModes(lengthM, widthM, heightM, cMps, maxFreqHz).map((m) => ({
      nx: m.nx,
      ny: m.ny,
      nz: m.nz,
      label: `(${m.nx},${m.ny},${m.nz})`,
      type: m.type,
      freqHz: Number(m.freqHz.toFixed(2))
    }));
  }

  /**
   * 2. Tiempo de reverberación RT60 (Sabine y Eyring).
   * Acepta un coeficiente medio alphaMean (0 < alpha < 1) o un arreglo de { areaM2, alpha }.
   */
  function computeRT60(lengthM, widthM, heightM, { alphaMean = null, surfaces = [], geometry = null } = {}) {
    if (!lengthM || !widthM || !heightM) return null;

    // geometry: volumen y superficie reales de una planta no rectangular
    const volumeM3 = geometry ? geometry.volumeM3 : lengthM * widthM * heightM;
    const boxAreaM2 = geometry ? geometry.surfaceAreaM2 : 2 * (lengthM * widthM + lengthM * heightM + widthM * heightM);

    let totalAreaM2 = boxAreaM2;
    let sabineAbsorption = 0;

    if (Array.isArray(surfaces) && surfaces.length > 0) {
      sabineAbsorption = surfaces.reduce((acc, s) => {
        const area = Number(s.areaM2) || 0;
        const alpha = Math.min(0.99, Math.max(0.001, Number(s.alpha) || 0));
        return acc + area * alpha;
      }, 0);
      const sumAreas = surfaces.reduce((acc, s) => acc + (Number(s.areaM2) || 0), 0);
      if (sumAreas > 0) totalAreaM2 = sumAreas;
    } else if (Number.isFinite(Number(alphaMean)) && Number(alphaMean) > 0) {
      const alpha = Math.min(0.99, Math.max(0.001, Number(alphaMean)));
      sabineAbsorption = totalAreaM2 * alpha;
    } else {
      return {
        volumeM3: Number(volumeM3.toFixed(2)),
        surfaceAreaM2: Number(totalAreaM2.toFixed(2)),
        meanAlpha: null,
        sabineSec: null,
        eyringSec: null
      };
    }

    const effectiveAlpha = Math.min(0.99, Math.max(0.001, sabineAbsorption / totalAreaM2));
    const sabineSec = (0.161 * volumeM3) / sabineAbsorption;
    const eyringSec = (0.161 * volumeM3) / (-totalAreaM2 * Math.log(1 - effectiveAlpha));

    return {
      volumeM3: Number(volumeM3.toFixed(2)),
      surfaceAreaM2: Number(totalAreaM2.toFixed(2)),
      meanAlpha: Number(effectiveAlpha.toFixed(3)),
      sabineSec: Number(sabineSec.toFixed(2)),
      eyringSec: Number(eyringSec.toFixed(2))
    };
  }

  /**
   * 3. SBIR (Speaker Boundary Interference) para una frontera.
   * Si se conoce la diferencia de camino exacta (monitor + oyente, método de fuentes imagen)
   * se pasa en opts.deltaM. Si no, se asume incidencia normal: Δ = 2d (aproximación en eje).
   * Cancelaciones: f_null = (2k-1)·c / (2Δ)     Refuerzos: f_peak = k·c / Δ
   */
  function computeBoundarySBIR(boundaryName, dM, cMps, maxFreqHz = 500, opts = {}) {
    if (!dM || dM <= 0) return null;

    const exact = Number.isFinite(opts.deltaM) && opts.deltaM > 0;
    const deltaDM = exact ? opts.deltaM : 2 * dM;
    const r = core.sbirFromPathDifference(deltaDM, cMps, {
      maxHz: maxFreqHz,
      reflection: opts.reflection
    });
    if (!r) return null;

    const nulls = r.nulls.map((f) => Number(f.toFixed(1)));
    const peaks = r.peaks.map((f) => Number(f.toFixed(1)));

    return {
      boundary: boundaryName,
      distanceM: Number(dM.toFixed(3)),
      deltaDM: Number(deltaDM.toFixed(3)),
      deltaExact: exact,
      delayMs: Number(r.delayMs.toFixed(2)),
      primaryNullHz: nulls[0] ?? null,
      primaryPeakHz: peaks[0] ?? null,
      nulls,
      peaks
    };
  }

  /**
   * Detecta agrupamientos modales: varios modos dentro de una ventana estrecha en Hz.
   * `windowHz` debería ser el ancho de banda modal (≈ 2,2 / T60). `maxHz` limita la búsqueda a la
   * zona donde los modos aún son discretos (por debajo de la frecuencia de Schroeder): por encima
   * se solapan siempre y un "agrupamiento" deja de ser un problema puntual.
   */
  function detectModalClusters(modes, windowHz = 6, minCount = 3, maxHz = Infinity) {
    return physics.clusterModes(modes, windowHz, minCount, maxHz).map((c) => ({
      centerHz: Number(c.centerHz.toFixed(1)),
      count: c.count,
      modes: c.modes.map((m) => m.label)
    }));
  }

  /**
   * 4. Evaluación integral y generación de alertas técnicas.
   */
  function evaluateRoomStation(overrideInput = null) {
    const bridge = window.WavingBridge;
    const state = bridge ? bridge.loadState() : { meta: {}, room: {} };
    const unit = overrideInput?.unit || state.meta?.unit || 'm';
    const tempC = Number.isFinite(Number(overrideInput?.tempC))
      ? Number(overrideInput.tempC)
      : (state.meta?.tempC ?? 20);

    const roomRaw = Object.assign({}, state.room || {}, overrideInput?.room || {});
    const cMps = speedOfSound(tempC, 'm');

    const lengthM = toMeters(roomRaw.length, unit);
    const widthM = toMeters(roomRaw.width, unit);
    const heightM = toMeters(roomRaw.height, unit);

    // Planta no rectangular: volumen, superficies, modos y paredes salen de la forma real
    const plan = currentPlan(heightM);
    const modes = plan ? plan.modes.filter((m) => m.freqHz <= 300) : computeRoomModes(lengthM, widthM, heightM, cMps, 300);

    const rt60 = computeRT60(lengthM, widthM, heightM, {
      alphaMean: roomRaw.meanAlpha,
      geometry: plan ? plan.geometry : null
    });

    // Magnitudes modales a partir del RT60 (Eyring si hay, si no Sabine).
    const rt60Used = rt60 ? (rt60.eyringSec || rt60.sabineSec || null) : null;
    const volumeM3 = plan ? plan.geometry.volumeM3 : (lengthM && widthM && heightM ? lengthM * widthM * heightM : null);
    const schroederHz = rt60Used && volumeM3 ? physics.schroederFrequency(rt60Used, volumeM3) : null;
    const modalBandwidthHz = rt60Used ? physics.modalBandwidthHz(rt60Used) : null;

    // Agrupamientos: ventana = ancho de banda modal y solo bajo Schroeder (sin RT60: 0,5 s supuestos)
    const t60ForClusters = rt60Used || 0.5;
    const clusterWindowHz = physics.modalBandwidthHz(t60ForClusters);
    const clusterMaxHz = volumeM3
      ? Math.min(300, physics.schroederFrequency(t60ForClusters, volumeM3))
      : 300;
    // Un grupo solo es anómalo si supera claramente lo esperable por la densidad modal media:
    // cerca de Schroeder hay ~3 modos por ancho de banda por definición, y eso no es un problema puntual.
    const clusters = detectModalClusters(modes, clusterWindowHz, 3, clusterMaxHz).filter((c) => {
      const f = c.centerHz;
      const density = plan
        ? (4 * Math.PI * plan.geometry.volumeM3 * f * f) / (cMps ** 3) + (Math.PI * plan.geometry.surfaceAreaM2 * f) / (2 * cMps * cMps) + plan.geometry.edgeLengthM / (8 * cMps)
        : physics.modalDensityPerHz(f, lengthM, widthM, heightM, cMps);
      const expected = density * clusterWindowHz;
      return c.count >= Math.max(3, Math.ceil(2 * expected));
    });

    // Las proporciones (ITU, múltiplos enteros) y el criterio de Bonello son de salas rectangulares
    const ratios = !plan && lengthM && widthM && heightM ? physics.roomRatios(lengthM, widthM, heightM) : null;
    const bonello = !plan && modes.length ? physics.bonelloCriterion(modes) : null;

    // Fronteras: si hay sala + monitor (+ oyente) se usan las coordenadas actuales y, con oyente,
    // la diferencia de camino exacta. Si no, se cae a las distancias guardadas (aprox. Δ = 2d).
    const spk = {
      x: toMeters(roomRaw.spkX, unit),
      y: toMeters(roomRaw.spkY, unit),
      z: toMeters(roomRaw.spkZ, unit)
    };
    const lis = {
      x: toMeters(roomRaw.lisX, unit),
      y: toMeters(roomRaw.lisY, unit),
      z: toMeters(roomRaw.lisZ, unit)
    };
    const hasSpk = [spk.x, spk.y, spk.z].every(Number.isFinite);
    const hasLis = [lis.x, lis.y, lis.z].every(Number.isFinite);
    const hasRoom = [lengthM, widthM, heightM].every(Number.isFinite);

    let boundaries;
    if (hasRoom && hasSpk) {
      let near;
      if (plan) {
        // los puntos fuera de la forma se llevan al punto más cercano dentro (igual que la curva y el 3D)
        const WPR = window.WavingPolyReflections;
        const fit = (p) => { const q = WPR.nearestInside(plan.polygon, p.x, p.y); return { x: q.x, y: q.y, z: p.z }; };
        near = WPR.nearestBoundariesPoly({ polygon: plan.polygon, heightM, src: fit(spk), lis: hasLis ? fit(lis) : null });
      } else {
        near = core.nearestBoundaries(
          { length: lengthM, width: widthM, height: heightM },
          spk,
          hasLis ? lis : null
        );
      }
      boundaries = ['front', 'side', 'floor_ceil']
        .map((key) => near[key]
          ? computeBoundarySBIR(key, near[key].distanceM, cMps, 500, { deltaM: near[key].exact ? near[key].deltaM : null })
          : null)
        .filter(Boolean);
    } else {
      boundaries = [
        computeBoundarySBIR('front', toMeters(roomRaw.dFront, unit), cMps, 500),
        computeBoundarySBIR('side', toMeters(roomRaw.dSide, unit), cMps, 500),
        computeBoundarySBIR('floor_ceil', toMeters(roomRaw.dFloorCeil, unit), cMps, 500)
      ].filter(Boolean);
    }

    // Cruce: modos axiales cercanos a cancelaciones SBIR (dentro de +-6 Hz)
    const modeSbirCollisions = [];
    const axialModes = modes.filter((m) => m.type === 'axial');
    boundaries.forEach((b) => {
      b.nulls.forEach((nullHz) => {
        axialModes.forEach((m) => {
          if (Math.abs(m.freqHz - nullHz) <= 6) {
            modeSbirCollisions.push({
              boundary: b.boundary,
              nullHz,
              modeLabel: m.label,
              modeHz: m.freqHz
            });
          }
        });
      });
    });

    const alerts = [];

    // Alerta A: Agrupamiento modal en graves
    clusters.forEach((c) => {
      alerts.push({
        id: 'modal-cluster',
        severity: 'warning',
        title: tr('alert.cluster.title', { f: c.centerHz }),
        detail: tr('alert.cluster.detail', { n: c.count, modes: c.modes.join(', ') })
      });
    });

    // Alerta A2: Frecuencia de Schroeder (validez de Sabine/Eyring y zona modal)
    if (schroederHz) {
      alerts.push({
        id: 'schroeder-frequency',
        severity: 'info',
        title: tr('alert.schroeder.title', { f: schroederHz.toFixed(0) }),
        detail: tr('alert.schroeder.detail', { f: schroederHz.toFixed(0), bw: modalBandwidthHz.toFixed(1) })
      });
    }

    // Alerta A3: Proporciones de sala
    if (ratios) {
      if (!ratios.itu.passes) {
        const why = [];
        if (!ratios.itu.lowerOk) why.push(tr('alert.itu.why_lower'));
        if (!ratios.itu.upperOk) why.push(tr('alert.itu.why_upper'));
        if (!ratios.itu.capsOk) why.push(tr('alert.itu.why_caps'));
        alerts.push({
          id: 'ratio-itu',
          severity: 'info',
          title: tr('alert.itu.title'),
          detail: tr('alert.itu.detail', { lh: ratios.itu.lh.toFixed(2), wh: ratios.itu.wh.toFixed(2), why: why.join('; ') })
        });
      }
      ratios.integerMultiples.forEach((r) => {
        alerts.push({
          id: 'ratio-integer-multiple',
          severity: 'warning',
          title: tr('alert.multiple.title', { m: r.multiple, pair: pairName(r.pair), r: r.ratio.toFixed(2) }),
          detail: tr('alert.multiple.detail')
        });
      });
      ratios.nearEqual.forEach((r) => {
        alerts.push({
          id: 'ratio-near-equal',
          severity: 'warning',
          title: tr('alert.near_equal.title', { pair: pairName(r.pair), r: r.ratio.toFixed(2) }),
          detail: tr('alert.near_equal.detail')
        });
      });
    }

    // Alerta A4: Criterio de Bonello (orientativo)
    if (bonello && !bonello.passes) {
      const parts = [];
      if (bonello.decreases.length) {
        const d = bonello.decreases[0];
        parts.push(tr('alert.bonello.decrease', { a: d.fromHz, ac: d.fromCount, b: d.toHz, bc: d.toCount }));
      }
      if (bonello.coincidences.length) {
        const c0 = bonello.coincidences[0];
        parts.push(tr('alert.bonello.coincide', { band: c0.bandHz, a: c0.a.freqHz.toFixed(1), b: c0.b.freqHz.toFixed(1) }));
      }
      alerts.push({
        id: 'bonello',
        severity: 'info',
        title: tr('alert.bonello.title'),
        detail: tr('alert.bonello.detail', { parts: parts.join('; ') })
      });
    }

    // Alerta B: Cancelación SBIR crítica en zona de graves/medios-graves (< 250 Hz)
    boundaries.forEach((b) => {
      if (b.primaryNullHz && b.primaryNullHz <= 250) {
        alerts.push({
          id: 'sbir-critical-null',
          severity: 'warning',
          title: tr('alert.sbir.title', { f: b.primaryNullHz, b: boundaryName(b.boundary) }),
          detail: tr('alert.sbir.detail', { d: fromMeters(b.distanceM, unit)?.toFixed(2), u: unit, dd: fromMeters(b.deltaDM, unit)?.toFixed(2), ms: b.delayMs })
        });
      }
    });

    // Alerta B2: diagnóstico accionable de la pared frontal (mismos criterios que la calculadora SBIR)
    const frontB = boundaries.find((b) => b.boundary === 'front');
    if (frontB && frontB.primaryNullHz) {
      const frontDistM = frontB.distanceM;
      const zone = physics.sbirZone(frontB.primaryNullHz, frontDistM);
      const xo = Number.isFinite(Number(roomRaw.xoFreq)) && Number(roomRaw.xoFreq) > 0 ? Math.round(Number(roomRaw.xoFreq)) : 80;
      const deskF = physics.deskBounceHz(cMps, spk.z, toMeters(roomRaw.deskHeight, unit));
      const distBand = physics.sbirDistanceBand(frontDistM);
      const vars = {
        f: frontB.primaryNullHz,
        close: fromMeters(0.4, unit)?.toFixed(2),
        u: unit,
        xo,
        deskF: deskF == null ? '—' : deskF
      };
      const parts = [tr('sbd.' + zone, vars)];
      if (distBand) parts.push(tr('sbd.advice_' + distBand));
      if (deskF != null && zone !== 'green') parts.push(tr('sbd.desk', { f: deskF }));
      alerts.push({
        id: 'sbir-diagnosis-' + zone,
        severity: zone === 'red' ? 'warning' : zone === 'amber' ? 'info' : 'ok',
        title: tr('sbd.title'),
        detail: parts.join(' ')
      });
    }

    // Consejo por pared (lateral y piso/techo) cuando su primer nulo cae en zona crítica
    boundaries.forEach((b) => {
      if (b.boundary === 'front' || !b.primaryNullHz) return;
      const band = physics.nullBand(b.primaryNullHz);
      const deskF = physics.deskBounceHz(cMps, spk.z, toMeters(roomRaw.deskHeight, unit));
      const vars = { deskF: deskF == null ? '—' : deskF, u: unit, close: '', xo: '' };
      let key = null;
      if (band === 'deep') key = 'adv_deep';
      else if (band === 'amber') key = 'adv_amber';
      else if (band === 'red') key = b.boundary === 'side' ? 'adv_side_red' : 'adv_floor_ceil_red';
      if (!key) return;
      alerts.push({
        id: 'sbir-advice-' + b.boundary,
        severity: 'info',
        title: tr('alert.sbir.title', { f: b.primaryNullHz, b: boundaryName(b.boundary) }),
        detail: tr('sbd.' + key, vars)
      });
    });

    // Alerta C: Colisión entre modo axial y valle SBIR
    modeSbirCollisions.forEach((col) => {
      alerts.push({
        id: 'mode-sbir-collision',
        severity: 'info',
        title: tr('alert.collision.title', { mode: col.modeLabel, mhz: col.modeHz, nhz: col.nullHz }),
        detail: tr('alert.collision.detail', { b: boundaryName(col.boundary) })
      });
    });

    // Alerta D: Divergencia Sabine vs. Eyring por absorción alta
    if (rt60 && rt60.sabineSec && rt60.eyringSec) {
      const diffPct = ((rt60.sabineSec - rt60.eyringSec) / rt60.eyringSec) * 100;
      if (diffPct >= 20 || (rt60.meanAlpha && rt60.meanAlpha >= 0.3)) {
        alerts.push({
          id: 'sabine-eyring-spread',
          severity: 'info',
          title: tr('alert.sabine.title'),
          detail: tr('alert.sabine.detail', { s: rt60.sabineSec, e: rt60.eyringSec, p: diffPct.toFixed(0), a: rt60.meanAlpha })
        });
      }
    }

    return {
      unit,
      tempC,
      speedOfSound: Number(speedOfSound(tempC, unit).toFixed(2)),
      modes,
      rt60,
      rt60Used,
      schroederHz: schroederHz ? Number(schroederHz.toFixed(1)) : null,
      modalBandwidthHz: modalBandwidthHz ? Number(modalBandwidthHz.toFixed(2)) : null,
      ratios,
      bonello,
      boundaries,
      modeSbirCollisions,
      alerts,
      plan: plan ? { areaM2: plan.geometry.areaM2, volumeM3: plan.geometry.volumeM3, surfaceAreaM2: plan.geometry.surfaceAreaM2 } : null
    };
  }

  window.RoomStationEngine = {
    currentPlan,
    speedOfSound,
    computeRoomModes,
    computeRT60,
    computeBoundarySBIR,
    detectModalClusters,
    evaluateRoomStation
  };
})(window);
