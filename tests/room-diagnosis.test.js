'use strict';
const test = require('node:test');
const assert = require('node:assert');
const D = require('../js/core/room-diagnosis.js');
const R = require('../js/core/room-acoustics.js');

const C = 343.4;
const room = { length: 6, width: 4, height: 3 };
const schroeder = 2000 * Math.sqrt(0.4 / 72);
const base = {
  room, spk: { x: 0.75, y: 1.5, z: 1.2 }, lis: { x: 3.6, y: 2, z: 1.2 }, sub: null,
  xoHz: 80, cMps: C, rt60Sec: 0.4, schroederHz: schroeder
};
const common = (extra) => Object.assign({}, base, extra);

test('banda de análisis: 25 Hz hasta Schroeder acotada a 80–250 Hz', () => {
  assert.deepStrictEqual(D.bandFor(150), { fLo: 25, fHi: 150 });
  assert.strictEqual(D.bandFor(40).fHi, 80);
  assert.strictEqual(D.bandFor(900).fHi, 250);
  assert.strictEqual(D.bandFor(null).fHi, 150);
});

test('evaluateConfig: sigma finita, peor valle por debajo del promedio y críticos coherentes', () => {
  const band = D.bandFor(schroeder);
  const modes = R.roomModes(6, 4, 3, C, band.fHi * 1.6);
  const ev = D.evaluateConfig({ room, spk: base.spk, lis: base.lis, sub: null, xoHz: 80, cMps: C, rt60Sec: 0.4, band, modes, schroederHz: schroeder });
  assert.ok(ev.sigmaDb > 0 && Number.isFinite(ev.sigmaDb));
  assert.ok(ev.worstDipDb < 0);
  assert.ok(ev.worstDipHz >= band.fLo && ev.worstDipHz <= band.fHi);
  assert.strictEqual(ev.criticalCount, ev.critical.length);
});

test('diagnose: es determinista', () => {
  const a = D.diagnose(common({}));
  const b = D.diagnose(common({}));
  assert.deepStrictEqual(a.recommendations.map((r) => r.kind), b.recommendations.map((r) => r.kind));
  assert.strictEqual(a.baseline.sigmaDb, b.baseline.sigmaDb);
});

test('recomendaciones de movimiento: mejoran de verdad y la mejora se reproduce al aplicarla', () => {
  const d = D.diagnose(common({}));
  const moves = d.recommendations.filter((r) => r.kind === 'move-monitor' || r.kind === 'move-listener');
  assert.ok(moves.length >= 1, 'en esta sala mal ubicada debe haber al menos una recomendación');
  const band = d.band;
  const modes = R.roomModes(6, 4, 3, C, band.fHi * 1.6);
  moves.forEach((r) => {
    assert.ok(r.after.sigmaDb <= r.before.sigmaDb + 1e-9, 'no empeora');
    assert.ok(r.before.sigmaDb - r.after.sigmaDb >= D.constants.MIN_IMPROVEMENT_DB - 1e-9 || r.after.criticalCount < r.before.criticalCount);
    assert.ok(r.after.criticalCount <= r.before.criticalCount, 'no crea coincidencias nuevas');
    // reaplicar el movimiento y volver a evaluar da lo mismo
    const spk = Object.assign({}, base.spk), lis = Object.assign({}, base.lis);
    (r.kind === 'move-monitor' ? spk : lis)[r.axis] = r.toM;
    const ev = D.evaluateConfig({ room, spk, lis, sub: null, xoHz: 80, cMps: C, rt60Sec: 0.4, band, modes, schroederHz: schroeder });
    assert.ok(Math.abs(ev.sigmaDb - r.after.sigmaDb) < 1e-9);
    // límites: lejos de paredes y a >= 1 m del otro punto
    const dim = r.axis === 'x' ? room.length : room.width;
    assert.ok(r.toM >= D.constants.WALL_MARGIN_M - 1e-9 && r.toM <= dim - D.constants.WALL_MARGIN_M + 1e-9);
    assert.ok(Math.hypot(spk.x - lis.x, spk.y - lis.y, spk.z - lis.z) >= D.constants.MIN_SPK_LIS_M - 1e-9);
    assert.ok(Math.abs(r.moveM) <= 0.6 + 1e-9);
  });
});

test('nodos: oyente en el centro del ancho cae en un nodo del modo axial (0,1,0)', () => {
  const lis = { x: 3.6, y: 2, z: 1.2 }; // y = W/2 → cos(π/2) = 0
  const modes = R.roomModes(6, 4, 3, C, 200);
  const nodes = D.listenerNodes(room, lis, modes, 150);
  assert.ok(nodes.some((n) => n.mode.nx === 0 && n.mode.ny === 1 && n.mode.nz === 0 && n.axis === 'y'));
  assert.ok(nodes.every((n) => Math.abs(n.cos) < D.constants.NODE_COS_LIMIT));
  // fuera del centro no hay nodo del modo (0,1,0)
  const off = D.listenerNodes(room, { x: 3.6, y: 1.2, z: 1.2 }, modes, 150);
  assert.ok(!off.some((n) => n.mode.ny === 1 && n.mode.nx === 0 && n.mode.nz === 0));
});

test('sub: con sub activo informa el efecto y propone ubicación/cruce que mejoran', () => {
  const d = D.diagnose(common({ sub: { x: 0.4, y: 0.5, z: 0.3 } }));
  const eff = d.recommendations.find((r) => r.kind === 'sub-effect');
  assert.ok(eff && eff.withSub.sigmaDb > 0 && eff.withoutSub.sigmaDb > 0);
  assert.ok(d.recommendations.some((r) => r.kind === 'sub-align'));
  d.recommendations.filter((r) => r.kind === 'move-sub' || r.kind === 'set-xo').forEach((r) => {
    assert.ok(r.after.sigmaDb < r.before.sigmaDb);
    assert.ok(r.after.criticalCount <= r.before.criticalCount);
  });
  const xo = d.recommendations.find((r) => r.kind === 'set-xo');
  if (xo) assert.ok(D.constants.XO_CANDIDATES.includes(xo.toHz) && xo.toHz !== 80);
  const mv = d.recommendations.find((r) => r.kind === 'move-sub');
  if (mv) {
    assert.ok(mv.toX >= 0.2 - 1e-9 && mv.toX <= room.length - 0.2 + 1e-9);
    assert.ok(mv.toY >= 0.2 - 1e-9 && mv.toY <= room.width - 0.2 + 1e-9);
  }
});

test('sub: sin sub solo se sugiere sumar uno si la mejora es de al menos 1 dB', () => {
  const d = D.diagnose(common({}));
  const t = d.recommendations.find((r) => r.kind === 'try-sub');
  if (t) assert.ok(t.before.sigmaDb - t.after.sigmaDb >= 1);
  assert.ok(!d.recommendations.some((r) => ['sub-effect', 'move-sub', 'set-xo', 'sub-align'].includes(r.kind)));
});

test('rendimiento: un diagnóstico completo con sub tarda menos de 1,5 s', () => {
  const t0 = Date.now();
  D.diagnose(common({ sub: { x: 0.4, y: 0.5, z: 0.3 } }));
  assert.ok(Date.now() - t0 < 1500, `tardó ${Date.now() - t0} ms`);
});
