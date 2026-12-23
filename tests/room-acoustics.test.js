'use strict';
const test = require('node:test');
const assert = require('node:assert');
const R = require('../js/core/room-acoustics.js');

const C = 343;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} esperado ${b} ± ${tol}, obtenido ${a}`);

test('Schroeder: 2000·√(T60/V)', () => {
  near(R.schroederFrequency(0.5, 72), 2000 * Math.sqrt(0.5 / 72), 1e-9);
  near(R.schroederFrequency(0.5, 72), 166.7, 0.1);
  assert.strictEqual(R.schroederFrequency(0, 72), null);
});

test('Ancho de banda modal ≈ 2,2 / T60', () => {
  near(R.modalBandwidthHz(1), 2.20, 0.01);
  near(R.modalBandwidthHz(0.5), 4.40, 0.02);
});

test('Modos: axial 1,0,0 en sala de 6 m = c/(2L)', () => {
  const m = R.roomModes(6, 4, 3, C, 300);
  const f100 = m.find((x) => x.nx === 1 && x.ny === 0 && x.nz === 0);
  near(f100.freqHz, C / 12, 1e-9);
  assert.strictEqual(f100.type, 'axial');
  assert.strictEqual(m.find((x) => x.nx === 1 && x.ny === 1 && x.nz === 0).type, 'tangential');
  assert.strictEqual(m.find((x) => x.nx === 1 && x.ny === 1 && x.nz === 1).type, 'oblique');
});

test('Densidad modal: crece con f² y es positiva', () => {
  const a = R.modalDensityPerHz(100, 6, 4, 3, C);
  const b = R.modalDensityPerHz(200, 6, 4, 3, C);
  assert.ok(a > 0 && b > 3 * a);
});

test('Proporciones: cubo y múltiplos enteros detectados; ITU', () => {
  const cube = R.roomRatios(4, 4, 4);
  assert.strictEqual(cube.itu.passes, false);
  assert.ok(cube.nearEqual.length > 0);
  const l2h = R.roomRatios(6, 4, 3);
  assert.ok(l2h.integerMultiples.length > 0);
  const good = R.roomRatios(6.2, 4.6, 2.8);
  assert.strictEqual(good.itu.passes, true);
  // Sepmeyer 1:1.28:1.54 se reconoce a sí mismo
  const sep = R.roomRatios(1.54 * 2, 1.28 * 2, 2);
  assert.ok(sep.nearest.distance < 0.02);
});

test('Bonello: sala con modos axiales coincidentes no cumple; bandas cuentan', () => {
  const m = R.roomModes(6, 4, 3, C, 300);
  const b = R.bonelloCriterion(m);
  assert.strictEqual(b.passes, false);
  assert.ok(b.coincidences.length > 0);
  const total = b.bands.reduce((s, x) => s + x.count, 0);
  assert.ok(total > 0 && total <= m.length);
});

test('LR4: pasa-bajos + pasa-altos suman 1 y valen 0,5 en fc', () => {
  [20, 60, 80, 120, 400].forEach((f) => near(R.linkwitzRiley4(f, 80, 'low') + R.linkwitzRiley4(f, 80, 'high'), 1, 1e-12));
  near(R.linkwitzRiley4(80, 80, 'low'), 0.5, 1e-12);
});

test('Respuesta modal: sala grande y muy amortiguada converge a ≈0 dB (promedio en potencia)', () => {
  const room = { length: 15, width: 15, height: 15 };
  const freqs = [];
  for (let f = 100; f <= 200; f += 1) freqs.push(f);
  const db = R.modalResponseDb(room, [{ pos: { x: 3, y: 7, z: 5 }, gain: () => 1 }],
    { x: 11, y: 8, z: 6 }, C, 0.15, freqs, {});
  const meanPowerDb = 10 * Math.log10(db.reduce((s, v) => s + Math.pow(10, v / 10), 0) / db.length);
  assert.ok(Math.abs(meanPowerDb) < 2, `promedio ${meanPowerDb} dB`);
});

test('Respuesta modal: pico en el modo axial (1,0,0) con fuente y oyente en extremos', () => {
  const room = { length: 6, width: 4, height: 3 };
  const f1 = C / 12;
  const src = [{ pos: { x: 0.05, y: 0.05, z: 0.05 }, gain: () => 1 }];
  const lis = { x: 5.95, y: 3.95, z: 2.95 };
  const freqs = [f1 * 0.8, f1, f1 * 1.2];
  const db = R.modalResponseDb(room, src, lis, C, 0.6, freqs, {});
  assert.ok(db[1] > db[0] && db[1] > db[2]);
});

test('Respuesta modal: L=2H anula el modo en el punto medio (degeneración 2,0,0 / 0,0,1)', () => {
  const room = { length: 6, width: 4, height: 3 };
  // fuente en el centro de x: ψ(1,0,0) = cos(π/2) = 0 → ese modo no se excita
  const src = [{ pos: { x: 3, y: 2, z: 1.5 }, gain: () => 1 }];
  const lis = { x: 1, y: 1, z: 1 };
  const dbMid = R.modalResponseDb(room, src, lis, C, 0.6, [C / 12], {})[0];
  const dbOff = R.modalResponseDb(room, [{ pos: { x: 1, y: 2, z: 1.5 }, gain: () => 1 }], lis, C, 0.6, [C / 12], {})[0];
  assert.ok(dbOff > dbMid + 3);
});

test('SBIR por imágenes vs forma cerrada (tolerancia 1 dB, cercana a una frontera)', () => {
  // monitor a 0,5 m de la pared x=0, oyente en eje; con R=1 y solo una frontera dominante
  const room = { length: 20, width: 20, height: 20 };
  const spk = { x: 0.5, y: 10, z: 10 };
  const lis = { x: 2.5, y: 10, z: 10 };
  const r0 = 2;
  const ri = 3; // imagen en x=-0,5
  const f = 50;
  const k = 2 * Math.PI * f / C;
  const re = Math.cos(k * r0) / r0 + Math.cos(k * ri) / ri;
  const im = Math.sin(k * r0) / r0 + Math.sin(k * ri) / ri;
  const closed = 20 * Math.log10(Math.hypot(re, im) / (1 / r0));
  const model = R.boundaryResponseDb(room, spk, lis, C, [f], 1)[0];
  near(model, closed, 3, 'las otras 5 imágenes (lejanas) aportan poco');
});

test('SBIR con subwoofer: mover el sub cambia la curva por debajo del cruce', () => {
  const room = { length: 6, width: 4, height: 3 };
  const lis = { x: 3.5, y: 2, z: 1.2 };
  const mon = { pos: { x: 1, y: 1, z: 1.2 }, gain: (f) => R.linkwitzRiley4(f, 80, 'high') };
  const sub = (x) => ({ pos: { x, y: 0.5, z: 0.3 }, gain: (f) => R.linkwitzRiley4(f, 80, 'low') });
  const fs = [40, 50, 60];
  const a = R.boundaryResponseDb(room, [mon, sub(0.5)], lis, C, fs, 0.9);
  const b = R.boundaryResponseDb(room, [mon, sub(2.5)], lis, C, fs, 0.9);
  assert.ok(a.some((v, i) => Math.abs(v - b[i]) > 1));
  // compatibilidad: un solo emisor sigue funcionando
  assert.ok(Number.isFinite(R.boundaryResponseDb(room, mon.pos, lis, C, [60], 0.9)[0]));
});

test('nulos por frontera: f_k = (2k−1)c/(2Δ) y coinciden con el núcleo de SBIR', () => {
  const core = require('../js/core/acoustics-core.js');
  const paths = { front: { deltaM: 1.8 }, side: { deltaM: 2.6 }, floor_ceil: { deltaM: 1.1 } };
  const nulls = R.boundaryNulls(paths, C, 500, 3);
  near(nulls.find((n) => n.boundary === 'front' && n.k === 1).freqHz, C / (2 * 1.8), 1e-9);
  near(nulls.find((n) => n.boundary === 'front' && n.k === 2).freqHz, (3 * C) / (2 * 1.8), 1e-9);
  ['front', 'side', 'floor_ceil'].forEach((b) => {
    const ref = core.sbirFromPathDifference(paths[b].deltaM, C, { maxHz: 500 }).nulls.slice(0, 3);
    const mine = nulls.filter((n) => n.boundary === b).map((n) => n.freqHz);
    ref.forEach((f, i) => near(mine[i], f, 0.01, `${b} k=${i + 1}`));
  });
  for (let i = 1; i < nulls.length; i++) assert.ok(nulls[i].freqHz >= nulls[i - 1].freqHz);
});

test('nulos por frontera: respeta maxHz, límite por frontera y entradas vacías', () => {
  const paths = { front: { deltaM: 0.5 }, side: { deltaM: 0 } };
  const n = R.boundaryNulls(paths, C, 500, 3);
  assert.ok(n.every((x) => x.freqHz <= 500 && x.boundary === 'front'));
  assert.ok(n.length <= 3);
  assert.deepStrictEqual(R.boundaryNulls(null, C), []);
  assert.deepStrictEqual(R.boundaryNulls({ front: { deltaM: 2 } }, 0), []);
});

test('modos axiales críticos: solo axiales bajo Schroeder dentro de 1/6 de octava de un nulo', () => {
  const modes = R.roomModes(6, 4, 3, C, 200);
  const axial100 = modes.find((m) => m.nx === 1 && m.ny === 0 && m.nz === 0); // 28,6 Hz
  const nulls = [{ boundary: 'front', k: 1, freqHz: axial100.freqHz * 1.05 }, { boundary: 'side', k: 1, freqHz: 500 }];
  const crit = R.criticalAxialModes(modes, nulls, { schroederHz: 150 });
  assert.strictEqual(crit.length, 1);
  assert.strictEqual(crit[0].mode.nx, 1);
  assert.strictEqual(crit[0].boundary, 'front');
  near(crit[0].offsetOct, Math.log2(1 / 1.05), 1e-9);
  // fuera de tolerancia
  assert.strictEqual(R.criticalAxialModes(modes, [{ boundary: 'front', k: 1, freqHz: axial100.freqHz * 1.2 }], { schroederHz: 150 }).length, 0);
  // por encima de Schroeder no cuenta
  assert.strictEqual(R.criticalAxialModes(modes, nulls, { schroederHz: 20 }).length, 0);
  // los tangenciales/oblicuos no cuentan aunque coincidan
  const tang = modes.find((m) => m.type === 'tangential');
  assert.strictEqual(R.criticalAxialModes(modes, [{ boundary: 'side', k: 1, freqHz: tang.freqHz }], { schroederHz: 500 }).filter((c) => c.mode.type !== 'axial').length, 0);
});

test('modos axiales críticos: elige el nulo más cercano', () => {
  const modes = [{ nx: 1, ny: 0, nz: 0, type: 'axial', freqHz: 57 }];
  const nulls = [{ boundary: 'side', k: 1, freqHz: 60 }, { boundary: 'front', k: 1, freqHz: 57.5 }];
  const c = R.criticalAxialModes(modes, nulls, { schroederHz: 200 });
  assert.strictEqual(c[0].boundary, 'front');
});
