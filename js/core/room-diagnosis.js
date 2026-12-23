/**
 * WavingTools - Diagnóstico cruzado de baja frecuencia (sin DOM, sin estado).
 *
 * Cruza geometría + modos + SBIR + posición de escucha + subwoofer y propone movimientos concretos,
 * cada uno comprobado volviendo a calcular la respuesta modal de la sala con el cambio aplicado.
 *
 * Métrica principal: desviación estándar (dB) de la respuesta modal en la banda grave
 * [25 Hz, f_top], con f_top = Schroeder acotada a 80–250 Hz. Menos desviación = respuesta más pareja.
 * Es una estimación (paredes rígidas, amortiguamiento uniforme): orienta, no reemplaza una medición.
 *
 * Disponible como window.WavingDiagnosis (navegador) y por module.exports (Node).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./acoustics-core.js'), require('./room-acoustics.js'));
  } else {
    root.WavingDiagnosis = factory(root.WavingCore, root.WavingRoom);
  }
})(typeof self !== 'undefined' ? self : this, function (core, physics) {
  'use strict';

  const F_LO = 25;
  const MIN_IMPROVEMENT_DB = 0.4;   // mejora mínima para recomendar un cambio
  const MOVE_PENALTY_DB_PER_M = 0.8; // preferimos mover poco a igualdad de resultado
  const WALL_MARGIN_M = 0.15;
  const MIN_SPK_LIS_M = 1.0;
  const NODE_COS_LIMIT = 0.2;       // |cos| bajo el cual el oyente está "en un nodo" del modo axial
  const XO_CANDIDATES = [50, 60, 70, 80, 90, 100, 110, 120];
  const SUB_Z = 0.3;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

  function bandFor(schroederHz) {
    const top = Number.isFinite(schroederHz) && schroederHz > 0 ? clamp(schroederHz, 80, 250) : 150;
    return { fLo: F_LO, fHi: top };
  }

  function logFreqs(fLo, fHi, n = 40) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(fLo * Math.pow(fHi / fLo, i / (n - 1)));
    return out;
  }

  /** Fuentes del modelo: monitor solo, o monitor (pasa-altos) + sub (pasa-bajos) con cruce LR4. */
  function buildSources(spk, sub, xoHz) {
    if (!sub) return [{ pos: spk, gain: () => 1 }];
    return [
      { pos: spk, gain: (f) => physics.linkwitzRiley4(f, xoHz, 'high') },
      { pos: { x: sub.x, y: sub.y, z: sub.z != null ? sub.z : SUB_Z }, gain: (f) => physics.linkwitzRiley4(f, xoHz, 'low') }
    ];
  }

  /**
   * Evalúa una configuración. cfg = { room, spk, lis, sub|null, xoHz, cMps, rt60Sec, band, modes }
   * Devuelve { sigmaDb, worstDipDb, worstDipHz, critical: [...], criticalCount }.
   */
  function evaluateConfig(cfg) {
    const { room, spk, lis, sub, xoHz, cMps, rt60Sec, band, modes, schroederHz } = cfg;
    const freqs = cfg.freqs || logFreqs(band.fLo, band.fHi);
    // Solo se incluyen modos hasta ~1,8× la frecuencia superior de la banda: los más lejanos casi no aportan y cuestan mucho
    const db = physics.modalResponseDb(room, buildSources(spk, sub, xoHz), lis, cMps, rt60Sec, freqs, { maxModeHz: Math.round(band.fHi * 1.8) });
    const mean = db.reduce((a, b) => a + b, 0) / db.length;
    const variance = db.reduce((a, b) => a + (b - mean) * (b - mean), 0) / db.length;
    let worst = Infinity;
    let worstHz = null;
    db.forEach((v, i) => { if (v - mean < worst) { worst = v - mean; worstHz = freqs[i]; } });

    const paths = core.nearestBoundaries(room, spk, lis);
    const nulls = physics.boundaryNulls(paths, cMps, 500, 3);
    const critical = physics.criticalAxialModes(modes, nulls, { schroederHz: Number.isFinite(schroederHz) ? schroederHz : band.fHi });
    return {
      sigmaDb: Math.sqrt(variance),
      worstDipDb: worst,
      worstDipHz: worstHz,
      critical,
      criticalCount: critical.length
    };
  }

  /** Posición del oyente respecto de los nodos de presión de los modos axiales bajos. */
  function listenerNodes(room, lis, modes, fTopHz) {
    const dims = { x: room.length, y: room.width, z: room.height };
    const out = [];
    modes.forEach((m) => {
      if (m.type !== 'axial' || m.freqHz > fTopHz) return;
      const axis = m.nx > 0 ? 'x' : m.ny > 0 ? 'y' : 'z';
      const n = m[`n${axis}`];
      const c = Math.cos((n * Math.PI * lis[axis]) / dims[axis]);
      if (Math.abs(c) < NODE_COS_LIMIT) out.push({ mode: m, axis, cos: c });
    });
    return out.slice(0, 3);
  }

  function pickBest(cands, base) {
    // cands: [{ ev, moveM, ... }]; criterio: sigma + penalización por distancia; no empeorar críticos
    let best = null;
    cands.forEach((c) => {
      if (c.ev.criticalCount > base.criticalCount) return;
      const better = base.sigmaDb - c.ev.sigmaDb >= MIN_IMPROVEMENT_DB || c.ev.criticalCount < base.criticalCount;
      if (!better || c.ev.sigmaDb > base.sigmaDb + 1e-9) return;
      const cost = c.ev.sigmaDb + MOVE_PENALTY_DB_PER_M * Math.abs(c.moveM || 0);
      if (!best || cost < best.cost) best = Object.assign({ cost }, c);
    });
    return best;
  }

  /**
   * input: { room:{length,width,height}, spk, lis, sub|null, xoHz, cMps, rt60Sec, schroederHz } (todo en metros)
   */
  function diagnose(input) {
    const { room, spk, lis } = input;
    const sub = input.sub || null;
    const xoHz = Number.isFinite(input.xoHz) && input.xoHz > 0 ? input.xoHz : 80;
    const cMps = input.cMps;
    const rt60Sec = input.rt60Sec > 0 ? input.rt60Sec : 0.5;
    const band = bandFor(input.schroederHz);
    const modes = physics.roomModes(room.length, room.width, room.height, cMps, band.fHi * 1.6);
    const common = { room, cMps, rt60Sec, band, modes, schroederHz: input.schroederHz, freqs: logFreqs(band.fLo, band.fHi) };
    const base = evaluateConfig(Object.assign({}, common, { spk, lis, sub, xoHz }));
    const recs = [];

    // 1) Monitor: mover sobre X (distancia al frente) o Y
    const axes = [['x', room.length], ['y', room.width]];
    const moveCands = (target, dims, build) => {
      const out = [];
      axes.forEach(([axis, dim]) => {
        for (let step = -12; step <= 12; step++) {
          if (!step) continue;
          const moveM = step * 0.05;
          const v = target[axis] + moveM;
          if (v < WALL_MARGIN_M || v > dim - WALL_MARGIN_M) continue;
          const moved = Object.assign({}, target, { [axis]: v });
          const cfg = build(moved);
          if (!cfg) continue;
          out.push({ axis, moveM, toM: v, fromM: target[axis], ev: evaluateConfig(Object.assign({}, common, cfg)) });
        }
      });
      return out;
    };
    const bestSpk = pickBest(moveCands(spk, axes, (m) => (dist3(m, lis) >= MIN_SPK_LIS_M ? { spk: m, lis, sub, xoHz } : null)), base);
    if (bestSpk) recs.push({ kind: 'move-monitor', axis: bestSpk.axis, fromM: bestSpk.fromM, toM: bestSpk.toM, moveM: bestSpk.moveM, before: base, after: bestSpk.ev });

    // 2) Oyente: mover sobre X o Y (la altura de oreja no se toca)
    const bestLis = pickBest(moveCands(lis, axes, (m) => (dist3(spk, m) >= MIN_SPK_LIS_M ? { spk, lis: m, sub, xoHz } : null)), base);
    if (bestLis) recs.push({ kind: 'move-listener', axis: bestLis.axis, fromM: bestLis.fromM, toM: bestLis.toM, moveM: bestLis.moveM, before: base, after: bestLis.ev });

    // 3) Nodos modales en la posición de escucha
    listenerNodes(room, lis, modes, band.fHi).forEach((n) => {
      recs.push({ kind: 'listener-node', mode: n.mode, axis: n.axis, cos: n.cos });
    });

    // 4) Subwoofer
    const gridPositions = () => {
      const out = [];
      const nx = 8, ny = 6;
      for (let i = 0; i <= nx; i++) {
        for (let j = 0; j <= ny; j++) {
          out.push({
            x: clamp(0.2 + (i / nx) * (room.length - 0.4), 0.2, room.length - 0.2),
            y: clamp(0.2 + (j / ny) * (room.width - 0.4), 0.2, room.width - 0.2),
            z: SUB_Z
          });
        }
      }
      return out;
    };
    if (sub) {
      const noSub = evaluateConfig(Object.assign({}, common, { spk, lis, sub: null, xoHz }));
      recs.push({ kind: 'sub-effect', withSub: base, withoutSub: noSub });
      const posC = gridPositions().map((p) => ({
        toX: p.x, toY: p.y,
        moveM: Math.hypot(p.x - sub.x, p.y - sub.y) * 0.25, // castigo suave: mover el sub es más fácil que el monitor
        ev: evaluateConfig(Object.assign({}, common, { spk, lis, sub: p, xoHz }))
      }));
      const bestPos = pickBest(posC, base);
      if (bestPos) recs.push({ kind: 'move-sub', fromX: sub.x, fromY: sub.y, toX: bestPos.toX, toY: bestPos.toY, before: base, after: bestPos.ev, xoHz });
      const xoC = XO_CANDIDATES.filter((f) => Math.abs(f - xoHz) > 0.5).map((f) => ({
        xo: f, moveM: 0, ev: evaluateConfig(Object.assign({}, common, { spk, lis, sub, xoHz: f }))
      }));
      const bestXo = pickBest(xoC, base);
      if (bestXo) recs.push({ kind: 'set-xo', fromHz: xoHz, toHz: bestXo.xo, before: base, after: bestXo.ev });
      recs.push({ kind: 'sub-align' });
    } else {
      const posC = gridPositions().map((p) => ({
        toX: p.x, toY: p.y, moveM: 0,
        ev: evaluateConfig(Object.assign({}, common, { spk, lis, sub: p, xoHz: 80 }))
      }));
      // Solo se sugiere sumar un sub si la mejora es clara (≥ 1 dB)
      let best = null;
      posC.forEach((c) => { if (!best || c.ev.sigmaDb < best.ev.sigmaDb) best = c; });
      if (best && base.sigmaDb - best.ev.sigmaDb >= 1) {
        recs.push({ kind: 'try-sub', toX: best.toX, toY: best.toY, xoHz: 80, before: base, after: best.ev });
      }
    }

    return { band, baseline: base, critical: base.critical, recommendations: recs };
  }

  return { diagnose, evaluateConfig, listenerNodes, bandFor, constants: { MIN_IMPROVEMENT_DB, WALL_MARGIN_M, MIN_SPK_LIS_M, NODE_COS_LIMIT, XO_CANDIDATES } };
});
