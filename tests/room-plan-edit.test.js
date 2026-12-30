'use strict';
const test = require('node:test');
const assert = require('node:assert');
const E = require('../js/core/room-plan-edit.js');
const P = require('../js/core/room-modes-poly.js');

test('presets: todos válidos, con área razonable y esquinas alineadas a 5 cm', () => {
  ['rectangle', 'lshape', 'trapezoid', 'chamfer'].forEach((k) => {
    const p = E.presetPlan(k, 6, 4);
    assert.strictEqual(E.check(p), null, k);
    p.forEach((v) => v.forEach((c) => assert.ok(Math.abs(c / 0.05 - Math.round(c / 0.05)) < 1e-6, `${k} ${c}`)));
  });
  assert.ok(Math.abs(P.polygonArea(E.presetPlan('rectangle', 6, 4)) - 24) < 1e-9);
  assert.ok(Math.abs(P.polygonArea(E.presetPlan('lshape', 6, 4)) - (24 - 2.4 * 2)) < 1e-9);
});

test('snap a 5 cm', () => {
  assert.strictEqual(E.snap(1.234), 1.25);
  assert.strictEqual(E.snap(1.226), 1.25);
  assert.strictEqual(E.snap(1.2), 1.2);
  assert.strictEqual(E.snap(0.02), 0);
});

test('check: códigos de error', () => {
  assert.strictEqual(E.check([[0, 0], [4, 4], [4, 0], [0, 4]]), 'self_intersection');
  assert.strictEqual(E.check([[0, 0], [0.1, 0], [3, 3]]), 'edge_too_short');
  assert.strictEqual(E.check([[0, 0], [40, 0], [40, 3], [0, 3]]), 'too_large');
  assert.strictEqual(E.check([[0, 0], [1, 0], [1, 1], [0, 1]]), 'too_small');
  const many = [];
  for (let i = 0; i < 25; i++) many.push([5 * Math.cos((2 * Math.PI * i) / 25), 5 * Math.sin((2 * Math.PI * i) / 25)]);
  assert.strictEqual(E.check(many), 'too_many_vertices');
  assert.strictEqual(E.check([[0, 0], [1, 1]]), 'too_few_vertices');
});

test('nearestEdge e insertVertex', () => {
  const p = E.presetPlan('rectangle', 6, 4); // (0,0)(6,0)(6,4)(0,4)
  const hit = E.nearestEdge(p, [3, 0.3]);
  assert.strictEqual(hit.index, 0);
  assert.ok(Math.abs(hit.dist - 0.3) < 1e-9);
  assert.deepStrictEqual(hit.point, [3, 0]);
  const ins = E.insertVertex(p, hit.index, [3, 0]);
  assert.strictEqual(ins.poly.length, 5);
  assert.strictEqual(ins.index, 1);
  assert.deepStrictEqual(ins.poly[1], [3, 0]);
  assert.strictEqual(E.check(ins.poly), null); // vértice colineal: sigue siendo válida
  assert.strictEqual(p.length, 4); // no muta el original
  // la última arista cierra con el primer vértice
  const last = E.nearestEdge(p, [-0.2, 2]);
  assert.strictEqual(last.index, 3);
});

test('removeVertex: nunca baja de 3', () => {
  const p = E.presetPlan('chamfer', 6, 4);
  const q = E.removeVertex(p, 3);
  assert.strictEqual(q.length, p.length - 1);
  assert.strictEqual(E.removeVertex([[0, 0], [4, 0], [0, 4]], 0), null);
});

test('interiorPoint cae dentro incluso en una U donde el centroide queda afuera', () => {
  const U = [[0, 0], [6, 0], [6, 6], [4, 6], [4, 1], [2, 1], [2, 6], [0, 6]];
  assert.strictEqual(E.check(U), null);
  const c = E.centroid(U);
  assert.ok(!P.pointInPolygon(c[0], c[1], U), 'el centroide de la U está afuera');
  const ip = E.interiorPoint(U);
  assert.ok(P.pointInPolygon(ip[0], ip[1], U));
  const rc = E.interiorPoint(E.presetPlan('rectangle', 6, 4));
  assert.ok(Math.abs(rc[0] - 3) < 1e-9 && Math.abs(rc[1] - 2) < 1e-9);
});

test('makeView: ida y vuelta metros <-> píxeles, y la planta entra con margen', () => {
  const p = E.presetPlan('lshape', 6, 4);
  const v = E.makeView(p, 600, 340, 30);
  const pt = [2.5, 1.25];
  const back = v.toWorld(v.toCanvas(pt));
  assert.ok(Math.abs(back[0] - pt[0]) < 1e-9 && Math.abs(back[1] - pt[1]) < 1e-9);
  p.forEach((q) => {
    const c = v.toCanvas(q);
    assert.ok(c[0] >= 29.999 && c[0] <= 570.001 && c[1] >= 29.999 && c[1] <= 310.001);
  });
});
