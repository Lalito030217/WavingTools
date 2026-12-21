'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const core = require('../js/core/acoustics-core.js');

const close = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg || ''} esperado ${expected} ± ${tol}, obtenido ${actual}`);

test('speedOfSound: valores de referencia y entradas inválidas', () => {
  close(core.speedOfSound(20), 343.42, 1e-9);
  close(core.speedOfSound(0), 331.3, 1e-9);
  close(core.speedOfSound(null), 343.42, 1e-9, 'null -> 20 °C');
  close(core.speedOfSound(''), 343.42, 1e-9, 'vacío -> 20 °C');
  close(core.speedOfSound('abc'), 343.42, 1e-9, 'texto -> 20 °C');
});

test('speedOfSound: aproximación lineal vs fórmula exacta c = 331.3·√(1+T/273.15)', () => {
  for (let t = 0; t <= 40; t += 5) {
    const exact = 331.3 * Math.sqrt(1 + t / 273.15);
    assert.ok(Math.abs(core.speedOfSound(t) - exact) / exact < 0.0025, `T=${t}`);
  }
});

test('toMeters / fromMeters', () => {
  close(core.toMeters(10, 'ft'), 3.048, 1e-12);
  assert.equal(core.toMeters(2.5, 'm'), 2.5);
  assert.equal(core.toMeters(-1, 'm'), null);
  assert.equal(core.toMeters(0, 'm'), null);
  assert.equal(core.toMeters('', 'm'), null);
  assert.equal(core.toMeters(null, 'm'), null);
  assert.equal(core.toMeters(-1, 'm', { allowNegative: true }), -1, 'conserva el signo');
  close(core.toMeters(-10, 'ft', { allowNegative: true }), -3.048, 1e-12);
  assert.equal(core.toMeters(0, 'm', { allowZero: true }), 0);
  close(core.fromMeters(3.048, 'ft'), 10, 1e-12);
  assert.equal(core.fromMeters(NaN, 'm'), null);
});

const room = { length: 6, width: 4, height: 3 };

test('Δ de camino: en eje contra la pared frontal vale exactamente 2d', () => {
  const spk = { x: 1, y: 2, z: 1.2 };
  const lis = { x: 3, y: 2, z: 1.2 };
  close(core.boundaryPathDifference(room, spk, lis, 'front'), 2, 1e-12);
});

test('Δ de camino: pared lateral con oyente desplazado (valor calculado a mano)', () => {
  // Monitor (1, 1, 1.2), oyente (3, 1.5, 1.2). Imagen en pared izquierda: (1, -1, 1.2).
  // |lis-img| = √(2² + 2.5²) = √10.25 = 3.20156 ; directo = √(2² + 0.5²) = √4.25 = 2.06155
  const spk = { x: 1, y: 1, z: 1.2 };
  const lis = { x: 3, y: 1.5, z: 1.2 };
  close(core.boundaryPathDifference(room, spk, lis, 'left'), 1.14, 1e-3);
  // La suposición vieja Δ = 2d daría 2 m: error de ~75 %.
});

test('Δ de camino: nunca supera 2d (desigualdad triangular) en posiciones aleatorias', () => {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  for (let i = 0; i < 500; i++) {
    const spk = { x: 0.2 + rnd() * 5.6, y: 0.2 + rnd() * 3.6, z: 0.2 + rnd() * 2.6 };
    const lis = { x: 0.2 + rnd() * 5.6, y: 0.2 + rnd() * 3.6, z: 0.2 + rnd() * 2.6 };
    core.BOUNDARIES.forEach((b) => {
      const d = core.distanceToBoundary(room, spk, b);
      const delta = core.boundaryPathDifference(room, spk, lis, b);
      assert.ok(delta >= -1e-9 && delta <= 2 * d + 1e-9, `${b}: Δ=${delta}, 2d=${2 * d}`);
    });
  }
});

test('imageSource: las 6 fronteras', () => {
  const s = { x: 1, y: 1, z: 1 };
  assert.deepEqual(core.imageSource(room, s, 'front'), { x: -1, y: 1, z: 1 });
  assert.deepEqual(core.imageSource(room, s, 'rear'), { x: 11, y: 1, z: 1 });
  assert.deepEqual(core.imageSource(room, s, 'left'), { x: 1, y: -1, z: 1 });
  assert.deepEqual(core.imageSource(room, s, 'right'), { x: 1, y: 7, z: 1 });
  assert.deepEqual(core.imageSource(room, s, 'floor'), { x: 1, y: 1, z: -1 });
  assert.deepEqual(core.imageSource(room, s, 'ceiling'), { x: 1, y: 1, z: 5 });
  assert.equal(core.imageSource(room, s, 'techo'), null);
});

test('SBIR: d = 1 m, c = 343.42 -> primer valle 85.855 Hz, primer pico 171.71 Hz', () => {
  const r = core.sbirFromPathDifference(2, 343.42, { maxHz: 500, reflection: 1 });
  assert.equal(r.nulls.length, 3);
  close(r.nulls[0], 85.855, 1e-3);
  close(r.nulls[1], 257.565, 1e-3);
  close(r.nulls[2], 429.275, 1e-3);
  assert.equal(r.peaks.length, 2);
  close(r.peaks[0], 171.71, 1e-3);
  close(r.peaks[1], 343.42, 1e-3);
  close(r.delayMs, 5.824, 1e-3);
});

test('SBIR: caso clásico λ/4 (Δ = 2d  =>  f_null = c/(4d))', () => {
  const c = core.speedOfSound(20);
  const d = 0.7;
  const r = core.sbirFromPathDifference(2 * d, c);
  close(r.nulls[0], c / (4 * d), 1e-9);
});

test('SBIR: la magnitud se anula en los valles y vale 1+R en los picos', () => {
  const c = 343.42;
  const delta = 1.14;
  const r = core.sbirFromPathDifference(delta, c, { maxHz: 1000, reflection: 1 });
  r.nulls.forEach((f) => assert.ok(core.sbirMagnitude(f, delta, c, 1) < 1e-9, `valle ${f}`));
  r.peaks.forEach((f) => close(core.sbirMagnitude(f, delta, c, 1), 2, 1e-9, `pico ${f}`));
});

test('SBIR: profundidad del valle y ganancia del pico según R', () => {
  const r = core.sbirFromPathDifference(2, 343.42, { reflection: 0.5 });
  close(r.nullDepthDb, -6.0206, 1e-3);
  close(r.peakGainDb, 3.5218, 1e-3);
  close(core.sbirMagnitude(r.nulls[0], 2, 343.42, 0.5), 0.5, 1e-9);
  assert.equal(core.sbirFromPathDifference(2, 343.42, { reflection: 1 }).nullDepthDb, -Infinity);
});

test('SBIR: entradas inválidas devuelven null', () => {
  assert.equal(core.sbirFromPathDifference(0, 343), null);
  assert.equal(core.sbirFromPathDifference(-1, 343), null);
  assert.equal(core.sbirFromPathDifference(NaN, 343), null);
  assert.equal(core.sbirFromPathDifference(1, 0), null);
});

test('nearestBoundaries: elige la pared lateral más cercana y usa Δ exacto con oyente', () => {
  const spk = { x: 1, y: 3, z: 1.2 };            // más cerca de la pared derecha (1 m) que de la izquierda (3 m)
  const lis = { x: 3, y: 2, z: 1.2 };
  const nb = core.nearestBoundaries(room, spk, lis);
  assert.equal(nb.side.boundary, 'right');
  close(nb.side.distanceM, 1, 1e-12);
  assert.equal(nb.side.exact, true);
  assert.ok(nb.side.deltaM < 2 * nb.side.distanceM);
  assert.equal(nb.front.boundary, 'front');
  assert.equal(nb.floor_ceil.boundary, 'floor');
});

test('nearestBoundaries: sin oyente cae a la aproximación Δ = 2d', () => {
  const nb = core.nearestBoundaries(room, { x: 1, y: 3, z: 1.2 }, null);
  close(nb.side.deltaM, 2, 1e-12);
  assert.equal(nb.side.exact, false);
});

test('Carga en navegador: expone window.WavingCore y no usa module', () => {
  const code = fs.readFileSync(path.join(__dirname, '..', 'js', 'core', 'acoustics-core.js'), 'utf8');
  const sandbox = { self: {} };
  vm.createContext(sandbox);
  vm.runInContext(code, sandbox);
  assert.equal(typeof sandbox.self.WavingCore.speedOfSound, 'function');
  close(sandbox.self.WavingCore.speedOfSound(20), 343.42, 1e-9);
});
