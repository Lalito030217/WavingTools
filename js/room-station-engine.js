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

  const METERS_PER_FOOT = core.METERS_PER_FOOT;
  const toMeters = (value, unit) => core.toMeters(value, unit);
  const fromMeters = (meters, unit) => core.fromMeters(meters, unit);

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
  function computeRT60(lengthM, widthM, heightM, { alphaMean = null, surfaces = [] } = {}) {
    if (!lengthM || !widthM || !heightM) return null;

    const volumeM3 = lengthM * widthM * heightM;
    const boxAreaM2 = 2 * (lengthM * widthM + lengthM * heightM + widthM * heightM);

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

    const modes = computeRoomModes(lengthM, widthM, heightM, cMps, 300);

    const rt60 = computeRT60(lengthM, widthM, heightM, {
      alphaMean: roomRaw.meanAlpha
    });

    // Magnitudes modales a partir del RT60 (Eyring si hay, si no Sabine).
    const rt60Used = rt60 ? (rt60.eyringSec || rt60.sabineSec || null) : null;
    const volumeM3 = lengthM && widthM && heightM ? lengthM * widthM * heightM : null;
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
      const expected = physics.modalDensityPerHz(c.centerHz, lengthM, widthM, heightM, cMps) * clusterWindowHz;
      return c.count >= Math.max(3, Math.ceil(2 * expected));
    });

    const ratios = lengthM && widthM && heightM ? physics.roomRatios(lengthM, widthM, heightM) : null;
    const bonello = modes.length ? physics.bonelloCriterion(modes) : null;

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
      const near = core.nearestBoundaries(
        { length: lengthM, width: widthM, height: heightM },
        spk,
        hasLis ? lis : null
      );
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
        title: `Agrupamiento modal cerca de ${c.centerHz} Hz`,
        detail: `${c.count} modos (${c.modes.join(', ')}) caen dentro de una franja estrecha y pueden generar picos de graves irregulares.`
      });
    });

    // Alerta A2: Frecuencia de Schroeder (validez de Sabine/Eyring y zona modal)
    if (schroederHz) {
      alerts.push({
        id: 'schroeder-frequency',
        severity: 'info',
        title: `Frecuencia de Schroeder ≈ ${schroederHz.toFixed(0)} Hz`,
        detail: `Por debajo de ${schroederHz.toFixed(0)} Hz el campo es modal (cada modo se oye por separado; ancho de banda modal ≈ ${modalBandwidthHz.toFixed(1)} Hz) y los valores de RT60 Sabine/Eyring no son representativos: ahí conviene tratar con trampas de graves y ubicar monitor y oyente con la curva modal. Por encima rige el modelo estadístico.`
      });
    }

    // Alerta A3: Proporciones de sala
    if (ratios) {
      if (!ratios.itu.passes) {
        const why = [];
        if (!ratios.itu.lowerOk) why.push('l/h < 1,1·w/h (largo y ancho demasiado parecidos)');
        if (!ratios.itu.upperOk) why.push('l/h > 4,5·w/h − 4');
        if (!ratios.itu.capsOk) why.push('l/h o w/h ≥ 3');
        alerts.push({
          id: 'ratio-itu',
          severity: 'info',
          title: 'Proporciones fuera del criterio ITU-R BS.1116 / EBU',
          detail: `l/h = ${ratios.itu.lh.toFixed(2)} y w/h = ${ratios.itu.wh.toFixed(2)}: ${why.join('; ')}. Es una guía para salas de escucha crítica, no una prohibición.`
        });
      }
      ratios.integerMultiples.forEach((r) => {
        alerts.push({
          id: 'ratio-integer-multiple',
          severity: 'warning',
          title: `Dimensiones en relación ${r.multiple}:1 (${r.pair} ≈ ${r.ratio.toFixed(2)})`,
          detail: 'Los modos axiales de ambas dimensiones coinciden en frecuencia y se refuerzan: genera picos fuertes y huecos marcados en graves. Cambiar una dimensión unos 10–15 % lo evita.'
        });
      });
      ratios.nearEqual.forEach((r) => {
        alerts.push({
          id: 'ratio-near-equal',
          severity: 'warning',
          title: `Dimensiones casi iguales (${r.pair} ≈ ${r.ratio.toFixed(2)})`,
          detail: 'Dos dimensiones casi idénticas hacen coincidir sus modos propios. Es el caso extremo del cubo, el peor reparto modal.'
        });
      });
    }

    // Alerta A4: Criterio de Bonello (orientativo)
    if (bonello && !bonello.passes) {
      const parts = [];
      if (bonello.decreases.length) {
        const d = bonello.decreases[0];
        parts.push(`la cantidad de modos baja entre las bandas de ${d.fromHz} Hz (${d.fromCount}) y ${d.toHz} Hz (${d.toCount})`);
      }
      if (bonello.coincidences.length) {
        const c0 = bonello.coincidences[0];
        parts.push(`hay modos axiales coincidentes en la banda de ${c0.bandHz} Hz (${c0.a.freqHz.toFixed(1)} y ${c0.b.freqHz.toFixed(1)} Hz)`);
      }
      alerts.push({
        id: 'bonello',
        severity: 'info',
        title: 'No cumple el criterio de Bonello',
        detail: `Reparto modal irregular: ${parts.join('; ')}. Indicador orientativo del reparto de modos por tercio de octava.`
      });
    }

    // Alerta B: Cancelación SBIR crítica en zona de graves/medios-graves (< 250 Hz)
    boundaries.forEach((b) => {
      if (b.primaryNullHz && b.primaryNullHz <= 250) {
        alerts.push({
          id: 'sbir-critical-null',
          severity: 'warning',
          title: `Cancelación SBIR principal en ${b.primaryNullHz} Hz (${b.boundary})`,
          detail: `Con distancia de ${fromMeters(b.distanceM, unit)?.toFixed(2)} ${unit} (Δd = ${fromMeters(b.deltaDM, unit)?.toFixed(2)} ${unit}, retardo ${b.delayMs} ms), se produce un valle pronunciado por interferencia de frontera.`
        });
      }
    });

    // Alerta C: Colisión entre modo axial y valle SBIR
    modeSbirCollisions.forEach((col) => {
      alerts.push({
        id: 'mode-sbir-collision',
        severity: 'info',
        title: `Cruce modo ${col.modeLabel} (${col.modeHz} Hz) y valle SBIR (${col.nullHz} Hz)`,
        detail: `La frontera "${col.boundary}" interactúa cerca de un modo axial, haciendo que la respuesta en graves cambie notablemente al mover el monitor o el punto de escucha.`
      });
    });

    // Alerta D: Divergencia Sabine vs. Eyring por absorción alta
    if (rt60 && rt60.sabineSec && rt60.eyringSec) {
      const diffPct = ((rt60.sabineSec - rt60.eyringSec) / rt60.eyringSec) * 100;
      if (diffPct >= 20 || (rt60.meanAlpha && rt60.meanAlpha >= 0.3)) {
        alerts.push({
          id: 'sabine-eyring-spread',
          severity: 'info',
          title: 'Sabine sobreestima el RT60 frente a Eyring',
          detail: `RT60 Sabine: ${rt60.sabineSec} s vs. Eyring: ${rt60.eyringSec} s (${diffPct.toFixed(0)}% de diferencia). Con absorción media ${rt60.meanAlpha}, Eyring resulta más representativo.`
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
      alerts
    };
  }

  window.RoomStationEngine = {
    speedOfSound,
    computeRoomModes,
    computeRT60,
    computeBoundarySBIR,
    detectModalClusters,
    evaluateRoomStation
  };
})(window);
