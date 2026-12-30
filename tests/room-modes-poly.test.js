'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../js/core/room-modes-poly.js');
const R = require('../js/core/room-acoustics.js');

const C = 343;
const RECT = [[0, 0], [6, 0], [6, 4], [0, 4]];
const L_SHAPE = [[0, 0], [6, 0], [6, 2], [2, 2], [2, 5], [0, 5]];
const rel = (a, b) => Math.abs(a / b - 1);

test('QL tridiagonal: laplaciano 1D con autovalores 2−2cos(kπ/(n+1))', () => {
  const n = 30, d = new Float64Array(n).fill(2), e = new Float64Array(n).fill(-1);
  e[n - 1] = 0;
  P._internals.tridiagonalEigen(d, e);
  const got = Array.from(d).sort((a, b) => a - b);
  for (let k = 1; k <= n; k++) assert.ok(Math.abs(got[k - 1] - (2 - 2 * Math.cos((k * Math.PI) / (n + 1)))) < 1e-12);
});

test('validatePolygon: acepta L y rechaza moño, degenerados y pocos vértices', () => {
  assert.strictEqual(P.validatePolygon(RECT), null);
  assert.strictEqual(P.validatePolygon(L_SHAPE), null);
  assert.strictEqual(P.validatePolygon([[0, 0], [4, 4], [4, 0], [0, 4]]), 'self_intersection');
  assert.strictEqual(P.validatePolygon([[0, 0], [1, 1]]), 'too_few_vertices');
  assert.strictEqual(P.validatePolygon([[0, 0], [1, 1], [2, 2]]), 'zero_area');
  assert.strictEqual(P.validatePolygon([[0, 0], [0, 0], [3, 0], [3, 3]]), 'repeated_vertex');
  assert.strictEqual(P.validatePolygon([[0, 0], [NaN, 1], [3, 3]]), 'bad_vertex');
});

test('área y perímetro de la L', () => {
  assert.ok(Math.abs(P.polygonArea(L_SHAPE) - 18) < 1e-12);
  assert.ok(Math.abs(P.polygonPerimeter(L_SHAPE) - 22) < 1e-12);
});

test('solveModes rechaza entradas inválidas', () => {
  assert.throws(() => P.solveModes({ polygon: [[0, 0], [4, 4], [4, 0], [0, 4]], heightM: 3 }), /self_intersection/);
  assert.throws(() => P.solveModes({ polygon: RECT, heightM: 0 }), /bad_height/);
  assert.throws(() => P.solveModes({ polygon: RECT, heightM: 3, cMps: -1 }), /bad_parameters/);
});

test('rectángulo 6×4×3: coincide con la fórmula exacta (≤0,35 % hasta 150 Hz con celda 10 cm)', () => {
  const r = P.solveModes({ polygon: RECT, heightM: 3, cMps: C, maxHz: 150, cellM: 0.1 });
  const ex = R.roomModes(6, 4, 3, C, 150);
  assert.strictEqual(r.modes.length, ex.length);
  assert.strictEqual(r.extrapolated, false); // paredes alineadas: no hace falta extrapolar
  for (let i = 0; i < ex.length; i++) assert.ok(rel(r.modes[i].freqHz, ex[i].freqHz) < 0.0035, `modo ${i}`);
});

test('rectángulo: el error baja al achicar la celda (orden 2)', () => {
  const err = (cell) => {
    const r = P.solveModes({ polygon: RECT, heightM: 3, cMps: C, maxHz: 120, cellM: cell });
    const ex = R.roomModes(6, 4, 3, C, 120);
    let w = 0;
    for (let i = 0; i < ex.length; i++) w = Math.max(w, rel(r.modes[i].freqHz, ex[i].freqHz));
    return w;
  };
  const e1 = err(0.1), e2 = err(0.05);
  assert.ok(e2 < e1 / 3, `${e1} → ${e2}`);
});

test('modo constante: el menor autovalor 2D es 0 y los autovectores son ortogonales', () => {
  const g = P._internals.buildGrid(L_SHAPE, 0.2);
  const eig = P._internals.smallestEigenpairs(g, 6);
  assert.ok(eig.values[0] < 1e-9);
  for (let a = 0; a < 6; a++) {
    let nrm = 0; for (const v of eig.vectors[a]) nrm += v * v;
    assert.ok(Math.abs(nrm - 1) < 1e-6);
    for (let b = a + 1; b < 6; b++) {
      let d = 0; for (let i = 0; i < g.n; i++) d += eig.vectors[a][i] * eig.vectors[b][i];
      assert.ok(Math.abs(d) < 1e-6, `ortogonalidad ${a}-${b}`);
    }
  }
});

test('sala en L (paredes alineadas): converge con la celda y cumple la ley de Weyl', () => {
  const a = P.solveModes({ polygon: L_SHAPE, heightM: 2.5, cMps: C, maxHz: 200, cellM: 0.1 });
  const b = P.solveModes({ polygon: L_SHAPE, heightM: 2.5, cMps: C, maxHz: 200, cellM: 0.05 });
  for (let i = 0; i < 8; i++) assert.ok(rel(a.modes[i].freqHz, b.modes[i].freqHz) < 0.003, `modo ${i}`);
  const k = (2 * Math.PI * 100) / C;
  const weyl = (18 * k * k) / (4 * Math.PI) + (22 * k) / (4 * Math.PI); // paredes rígidas: + perímetro
  const count = b.modes.filter((m) => m.nz === 0 && m.freqHz <= 100).length + 1; // + modo constante
  assert.ok(Math.abs(count - weyl) <= 2.5, `contados ${count}, Weyl ${weyl.toFixed(1)}`);
});

test('triángulo rectángulo isósceles: autovalores exactos (π/a)²(m²+n²); la extrapolación corrige la escalera', () => {
  const a = 5, tri = [[0, 0], [a, 0], [a, a]];
  const ex = [];
  for (let m = 0; m <= 8; m++) for (let n = 0; n <= m; n++) if (m || n) ex.push(Math.pow(Math.PI / a, 2) * (m * m + n * n));
  ex.sort((x, y) => x - y);
  const worst = (r) => {
    const l2 = r.modes.filter((x) => x.nz === 0);
    let w = 0;
    for (let i = 0; i < 16; i++) w = Math.max(w, Math.abs(Math.sqrt(l2[i].lambdaXY / ex[i]) - 1));
    return w;
  };
  const plain = P.solveModes({ polygon: tri, heightM: 3, cMps: C, maxHz: 200, cellM: 0.1, refine: false });
  const fixed = P.solveModes({ polygon: tri, heightM: 3, cMps: C, maxHz: 200, cellM: 0.1 });
  assert.strictEqual(fixed.extrapolated, true);
  assert.ok(worst(plain) > 0.015, `sin extrapolar: ${worst(plain)}`);
  assert.ok(worst(fixed) < 0.01, `extrapolado: ${worst(fixed)}`);
});

test('rectángulo girado 30° (pared a ángulo cualquiera): ≤1 % contra la fórmula exacta', () => {
  const th = Math.PI / 6;
  const rot = ([x, y]) => [x * Math.cos(th) - y * Math.sin(th) + 3, x * Math.sin(th) + y * Math.cos(th)];
  const poly = RECT.map(rot);
  assert.ok(P.hasObliqueEdges(poly));
  assert.ok(!P.hasObliqueEdges(RECT));
  const r = P.solveModes({ polygon: poly, heightM: 3, cMps: C, maxHz: 150, cellM: 0.08 });
  const ex = R.roomModes(6, 4, 3, C, 140);
  const got = r.modes.filter((m) => m.freqHz <= 140);
  assert.strictEqual(got.length, ex.length);
  for (let i = 0; i < ex.length; i++) assert.ok(rel(got[i].freqHz, ex[i].freqHz) < 0.01, `modo ${i}`);
});

test('presión del modo (1,0,0) y (0,0,1) en el rectángulo', () => {
  const r = P.solveModes({ polygon: RECT, heightM: 3, cMps: C, maxHz: 80, cellM: 0.05 });
  const m100 = r.modes[0]; // C/(2·6) = 28,6 Hz
  assert.ok(rel(m100.freqHz, C / 12) < 0.002);
  assert.strictEqual(m100.nz, 0);
  const at = (x, y, z) => Math.abs(P.modePressure(r, m100, x, y, z));
  assert.ok(at(3, 2, 1) < 0.02, 'nodo en el centro del largo');
  assert.ok(Math.abs(at(1.5, 1, 1) - Math.cos((Math.PI * 1.5) / 6)) < 0.02);
  assert.ok(at(0.05, 2, 1) > 0.98, 'antinodo en la pared');
  assert.strictEqual(P.modePressure(r, m100, 7, 2, 1), 0, 'fuera de la sala');
  const m001 = r.modes.find((m) => m.nz === 1 && m.lambdaXY < 1e-9);
  assert.ok(rel(m001.freqHz, C / 6) < 0.002);
  assert.ok(Math.abs(Math.abs(P.modePressure(r, m001, 2, 2, 0.75)) - Math.cos(Math.PI / 4)) < 0.02);
});

test('rendimiento: sala 6×4 con 300 Hz se resuelve en tiempo razonable', () => {
  const r = P.solveModes({ polygon: RECT, heightM: 3, cMps: C, maxHz: 300 });
  assert.ok(r.modes.length > 100);
  assert.ok(r.ms < 8000, `${r.ms} ms`);
});

test('modalResponseDb: rectángulo coincide con la suma modal analítica de la sala rectangular', () => {
  const room = { length: 6, width: 4, height: 3 };
  const res = P.solveModes({ polygon: RECT, heightM: 3, cMps: C, maxHz: 400, cellM: 0.05 });
  const src = [{ pos: { x: 0.8, y: 1.3, z: 1.2 }, gain: () => 1 }];
  const lis = { x: 3.2, y: 2.1, z: 1.2 };
  const delta = R.dampingConstant(0.5);
  const freqs = []; for (let f = 25; f <= 220; f += 3) freqs.push(f);
  const a = P.modalResponseDb(res, src, lis, C, delta, freqs);
  const b = R.modalResponseDb(room, src, lis, C, 0.5, freqs, { maxModeHz: 400 });
  let worst = 0;
  a.forEach((v, i) => { worst = Math.max(worst, Math.abs(v - b[i])); });
  assert.ok(worst < 1.5, 'diferencia máxima ' + worst.toFixed(2) + ' dB');
});
